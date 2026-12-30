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

export {baseline, mapping};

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
        const probe = (original, args = {}) => {
          const route = merged && routes.get(original);
          return route
            ? raw(route.name, {[route.field]: route.action, ...args})
            : raw(original, args);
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
