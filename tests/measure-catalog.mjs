/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {pathToFileURL} from 'node:url';

// Use IPC only for the post-GC memory sample, never for MCP calls. No probe
// or process management endpoint is registered in the production server.
if (process.send) {
  process.argv.splice(1, 1);
  process.once('message', () => {
    global.gc();
    process.send(process.memoryUsage());
  });
  await import(pathToFileURL(process.argv[1]).href);
} else {
  const {launch, localSite} = await import('./catalog-helpers.mjs');
  const {server, url} = await localSite();
  const configs = [
    ...process.argv.slice(2).map(entry => ({entry, mode: undefined})),
    {entry: 'build/src/index.js', mode: 'legacy'},
    {entry: 'build/src/index.js', mode: 'merged'},
  ];
  const results = new Map(configs.map(c => [c, []]));
  try {
    for (let round = 0; round < 9; round++) {
      for (const config of configs) {
        const browser = await launch();
        try {
          const [page] = await browser.pages();
          await page.goto(url);
          results.get(config).push(await measure(config, browser, page));
        } finally {
          await browser.close();
        }
      }
      configs.push(configs.shift());
    }
  } finally {
    server.close();
  }
  for (const [config, samples] of results) {
    const {count, characters, bytes, parameters, required, defaults} =
      samples[0];
    const stats = key => {
      const sorted = samples.flatMap(row => row[key]).sort((a, b) => a - b);
      const p = q =>
        Number(sorted[Math.ceil(q * sorted.length) - 1].toFixed(3));
      return {n: sorted.length, p50: p(0.5), p95: p(0.95)};
    };
    console.log(
      JSON.stringify({
        config,
        count,
        characters,
        bytes,
        parameters,
        required,
        defaults,
        conditionalDefaults: samples[0].conditionalDefaults,
        measuredRequests: samples.reduce((n, s) => n + s.measuredRequests, 0),
        startupMs: stats('startup'),
        callMs: stats('calls'),
        rssMiB: stats('rss'),
        heapMiB: stats('heap'),
      }),
    );
  }
}

// Count only the conditional properties published by grouped tools.
function countDefaults(branch) {
  if (!branch) return 0;
  return (
    Object.values(branch.properties ?? {}).filter(def =>
      Object.hasOwn(def, 'default'),
    ).length +
    countDefaults(branch.then) +
    countDefaults(branch.else)
  );
}

async function measure({entry, mode}, browser, page) {
  const args = [entry, '--ws-endpoint=' + browser.wsEndpoint()];
  if (mode) args.push('--tool-catalog=' + mode);
  const start = performance.now();
  const child = fork(new URL(import.meta.url), args, {
    silent: true,
    execArgv: ['--expose-gc'],
    timeout: 30000,
  });
  const exit = once(child, 'exit');
  child.stderr.resume();
  const lines = createInterface({input: child.stdout})[Symbol.asyncIterator]();
  let id = 0;
  function write(message) {
    child.stdin.write(JSON.stringify({jsonrpc: '2.0', ...message}) + '\n');
  }
  async function request(method, params = {}) {
    write({id: ++id, method, params});
    const {value, done} = await lines.next();
    assert.ok(!done, 'MCP server exited early');
    const message = JSON.parse(value);
    assert.equal(message.id, id);
    assert.ok(!message.error && !message.result.isError, method);
    return message.result;
  }
  try {
    await request('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: {name: 'catalog-measure', version: '1'},
    });
    write({method: 'notifications/initialized'});
    const {tools} = await request('tools/list');
    const startup = performance.now() - start;
    const json = JSON.stringify(tools);
    const fields = tools.flatMap(t => Object.values(t.inputSchema.properties));
    const merged = tools.some(t => t.name === 'console_messages');
    assert.equal(merged, mode === 'merged');
    await request('tools/call', {name: 'list_pages', arguments: {}});
    await page.evaluate(() => {
      for (let i = 0; i < 1000; i++) console.log('item' + i, {i});
    });
    const params = {
      name: merged ? 'console_messages' : 'list_console_messages',
      arguments: {
        ...(merged ? {action: 'list'} : {}),
        pageIdx: 1,
        pageSize: 20,
        types: ['log'],
      },
    };
    // The page and the MCP server use separate CDP connections. Returning
    // from page.evaluate does not guarantee the collector received every log.
    // Verify the full workload before warmup, outside the timed requests.
    const {until} = await import('./catalog-helpers.mjs');
    await until(
      async () => (await request('tools/call', params)).content[0].text,
      text => /Showing 21-40 of 1000\b/.test(text),
    );
    const calls = [];
    let warmupEnd = 0;
    for (let i = 0; i < 60; i++) {
      const begin = performance.now();
      const result = await request('tools/call', params);
      const elapsed = performance.now() - begin;
      assert.match(result.content[0].text, /Showing 21-40 of 1000\b/);
      if (i === 9) warmupEnd = id;
      if (i >= 10) calls.push(elapsed);
    }
    const memory = once(child, 'message');
    child.send('sample');
    const [{heapUsed, rss}] = await Promise.race([
      memory,
      exit.then(() => {
        throw Error('No memory sample');
      }),
    ]);
    return {
      count: tools.length,
      characters: json.length,
      bytes: Buffer.byteLength(json),
      parameters: fields.length,
      required: tools.reduce(
        (n, t) => n + (t.inputSchema.required?.length ?? 0),
        0,
      ),
      defaults: fields.filter(f => 'default' in f).length,
      conditionalDefaults: tools.reduce(
        (n, {inputSchema}) =>
          n + countDefaults(inputSchema.then) + countDefaults(inputSchema.else),
        0,
      ),
      measuredRequests: id - warmupEnd,
      startup,
      calls,
      heap: heapUsed / 2 ** 20,
      rss: rss / 2 ** 20,
    };
  } finally {
    child.kill();
    await exit;
  }
}
