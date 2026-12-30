/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {setTimeout as delay} from 'node:timers/promises';

import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import Ajv6 from 'ajv';
import Ajv8 from 'ajv8';
import puppeteer from 'puppeteer-core';
import {z} from 'zod';

import snapshot from '../docs/tool-consolidation/baseline.json' with {type: 'json'};
import mapping from '../docs/tool-consolidation/mapping.json' with {type: 'json'};

export {mapping};

// Opt in explicitly when running the suite in an isolated port on main.
// Never infer the expected baseline from the server under test.
const branch = process.env.TEST_CATALOG_BASELINE ?? 'retained';
assert.ok(['retained', 'main'].includes(branch));
export const mainBaseline = branch === 'main';
const replacements = new Map(snapshot.main.replace.map(t => [t.name, t]));
export const baseline = {
  ...snapshot,
  tools: mainBaseline
    ? snapshot.tools
        .filter(t => !snapshot.main.omit.includes(t.name))
        .map(t => replacements.get(t.name) ?? t)
    : snapshot.tools,
};

export function validators(tools, useDefaults) {
  const legacy = new Ajv6({useDefaults});
  const strict = new Ajv8({useDefaults, strict: true});
  const checks = new Map();
  for (const {name, inputSchema} of tools) {
    if (!groups.some(group => group.name === name)) continue;
    const validate6 = legacy.compile(inputSchema);
    const validate8 = strict.compile(inputSchema);
    checks.set(name, input => {
      // Both versions mutate their input when applying defaults. Start each
      // with the same omitted fields, including explicit false and zero.
      const other = structuredClone(input);
      const valid = validate8(input);
      assert.equal(validate6(other), valid, name);
      if (valid) assert.deepEqual(other, input, name);
      return valid;
    });
  }
  return checks;
}

export async function catalogFixture() {
  await import('../build/src/polyfill.js');
  const {createCatalog} = await import('../build/src/tools/catalog.js');
  const modules = [
    'console',
    'coverage',
    'debugger',
    'globals',
    'network/conditions',
    'dom',
    'network/websocket',
    'network/eventsource',
    'network/wait',
  ];
  const tools = (
    await Promise.all(
      modules.map(m => import('../build/src/tools/' + m + '.js')),
    )
  ).flatMap(m => Object.values(m));
  return {tools, ...createCatalog(tools, true)};
}
export const groups = mapping.groups;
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

// page.goto resolves on the test connection. Wait until the separate MCP
// connection also sees the destination before making page-specific assertions.
export async function waitForPage(raw, url, selected = false) {
  const suffix = ': ' + url + (selected ? ' [selected]' : '');
  const find = text => text.split('\n').find(line => line.endsWith(suffix));
  const pages = await until(
    async () => (await raw('list_pages')).content[0].text,
    find,
  );
  const index = Number.parseInt(find(pages), 10);
  assert.ok(Number.isInteger(index), pages);
  return index;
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
        const auto =
          merged && process.env.TEST_CATALOG_DEFAULTS === '1'
            ? validators((await client.listTools()).tools, true)
            : undefined;
        const probe = (original, args = {}) => {
          const route = merged && routes.get(original);
          if (!route) return raw(original, args);
          const input = {[route.field]: route.action, ...args};
          if (auto) assert.ok(auto.get(route.name)(input), original);
          return raw(route.name, input);
        };
        const transcript = [];
        const call = async (
          original,
          args = {},
          error = false,
          normalize = text => text,
        ) => {
          // Compare in request order even if concurrent responses arrive out of order.
          const index = transcript.length;
          transcript.push(undefined);
          const result = await probe(original, args);
          assert.equal(Boolean(result.isError), error, JSON.stringify(result));
          assert.equal(result.content.length, 1);
          assert.equal(result.content[0].type, 'text');
          let text = result.content[0].text;
          if (merged) {
            if (!error && routes.has(original)) {
              const {name, field, action} = routes.get(original);
              assert.ok(
                text.startsWith(
                  '# ' + name + '(' + field + '="' + action + '") response',
                ),
                text,
              );
            }
            assert.doesNotMatch(
              text,
              /(?:Use |Call |then use | or )(?:list_console_messages|(?:start|stop)_js_coverage|snapshot_globals|diff_globals|remove_dom_breakpoint|list_websocket_connections|monitor_websocket|list_eventsource_messages|wait_for_response)\b/,
            );
            text = text.replaceAll(
              'dom_breakpoint(action="remove", selector:',
              'remove_dom_breakpoint(selector:',
            );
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
          transcript[index] = {
            ...result,
            content: [{...result.content[0], text: normalize(text)}],
          };
          return text;
        };
        await run({browser, page, client, merged, call, raw, probe, url});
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
