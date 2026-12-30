/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {setTimeout as delay} from 'node:timers/promises';

import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import puppeteer from 'puppeteer-core';
import {z} from 'zod';

import baseline from '../docs/tool-consolidation/baseline.json' with {type: 'json'};
import mapping from '../docs/tool-consolidation/mapping.json' with {type: 'json'};

export {baseline};
export const groups = mapping.groups.filter(group => group.phase === 2);
export const routes = new Map(
  groups.flatMap(({name, field, routes}) =>
    Object.entries(routes).map(([action, old]) => [old, {name, field, action}]),
  ),
);

export async function connect(args) {
  const client = new Client({name: 'catalog-test', version: '1.0'});
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ['build/src/index.js', ...args],
      stderr: 'ignore',
    }),
  );
  return client;
}

export async function list(client) {
  // Read the wire format. Client.listTools() strips nonstandard annotation keys.
  const {tools} = await client.request(
    {method: 'tools/list'},
    z.object({tools: z.array(z.unknown())}),
  );
  const secret = tools.find(tool => tool.name === 'firebase_login');
  if (secret) {
    const key = secret.inputSchema.properties.apiKey;
    assert.ok(typeof key.default === 'string' && key.default.length > 0);
    key.default = '[REDACTED]';
  }
  return tools;
}

export async function until(read, predicate, timeout = 3000) {
  const start = performance.now();
  let result;
  do {
    result = await read();
    if (predicate(result)) return result;
    await delay(20);
  } while (performance.now() - start < timeout);
  assert.fail(
    'Timed out waiting for state. Last value: ' + JSON.stringify(result),
  );
}

export async function launch() {
  assert.ok(
    process.env.TEST_BROWSER_PATH,
    'Set TEST_BROWSER_PATH to an isolated Chromium executable',
  );
  return await puppeteer.launch({
    headless: true,
    executablePath: process.env.TEST_BROWSER_PATH,
    timeout: 15000,
  });
}

export async function localSite(handler) {
  const server = createServer((req, res) => {
    if (handler?.(req, res)) return;
    res.setHeader('Content-Type', 'text/html');
    res.end('<!doctype html><title>local</title><div id="fixture"></div>');
  });
  await new Promise((resolve, reject) =>
    server.once('error', reject).listen(0, '127.0.0.1', resolve),
  );
  const url = 'http://127.0.0.1:' + server.address().port;
  return {server, url};
}

// Compare full results from independent sessions. Normalize only the known
// references in server-authored text, never the browser data in production.
export async function compare(run, handler, configure) {
  const {server, url} = await localSite(handler);
  const results = [];
  try {
    configure?.(server);
    for (const merged of [false, true]) {
      const browser = await launch();
      let client;
      try {
        const [page] = await browser.pages();
        await page.goto(url);
        client = await connect([
          '--ws-endpoint=' + browser.wsEndpoint(),
          '--tool-catalog=' + (merged ? 'merged' : 'legacy'),
        ]);
        const raw = (name, args = {}) =>
          client.callTool({name, arguments: args});
        assert.ok(!(await raw('list_pages')).isError);
        const transcript = [];
        const call = async (
          original,
          args = {},
          error = false,
          normalize = text => text,
        ) => {
          const route = merged && routes.get(original);
          const result = route
            ? await raw(route.name, {[route.field]: route.action, ...args})
            : await raw(original, args);
          assert.equal(Boolean(result.isError), error, JSON.stringify(result));
          assert.equal(result.content.length, 1);
          assert.equal(result.content[0].type, 'text');
          let text = result.content[0].text;
          if (merged) {
            for (const [old, {name, field, action}] of routes) {
              text = text.replaceAll(
                name + '(' + field + '="' + action + '")',
                old,
              );
            }
          }
          if (!error)
            assert.ok(
              text.startsWith('# ' + original + ' response\n') ||
                text === '# ' + original + ' response',
              text,
            );
          transcript.push({
            ...result,
            content: [{...result.content[0], text: normalize(text)}],
          });
          return text;
        };
        await run({browser, page, client, merged, call, raw, url});
        results.push(transcript);
      } finally {
        await client?.close();
        await browser.close();
      }
    }
  } finally {
    server.close();
    server.closeAllConnections();
  }
  assert.deepEqual(results[1], results[0]);
}
