import '../build/src/polyfill.js';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import test from 'node:test';
import {
  NetworkCollector,
  ConsoleCollector,
} from '../build/src/PageCollector.js';
import {McpContext} from '../build/src/McpContext.js';
import {McpResponse} from '../build/src/McpResponse.js';
import {WebSocketTracker} from '../build/src/network/WebSocketTracker.js';

function fixture() {
  const client = Object.assign(new EventEmitter(), {send: async () => ({})});
  const frame = {};
  const page = Object.assign(new EventEmitter(), {
    _client: () => client,
    mainFrame: () => frame,
    isClosed: () => false,
    url: () => 'about:blank',
    setDefaultTimeout() {},
    setDefaultNavigationTimeout() {},
  });
  const browser = Object.assign(new EventEmitter(), {
    pages: async () => [page],
  });
  return {client, frame, page, browser};
}

test('retain only the three newest navigations including the new document', async () => {
  const {browser, frame, page} = fixture();
  const net = new NetworkCollector(browser);
  await net.init();
  for (let i = 1; i <= 100; i++) {
    page.emit('request', {
      id: i,
      frame: () => frame,
      isNavigationRequest: () => true,
    });
    page.emit('framenavigated', frame);
  }
  assert.deepEqual(
    net.getData(page, true).map(r => r.id),
    [98, 99, 100],
  );
  assert.throws(() => net.getById(page, 1));
  net.dispose();
});

test('long-lived tabs bound history, release handles and preserve stable IDs', async () => {
  const {browser, page} = fixture();
  let disposed = 0;
  const c = new ConsoleCollector(browser, collect => ({console: collect}));
  await c.init();
  for (let i = 1; i <= 160000; i++)
    page.emit('console', {
      args: () => [
        {
          dispose: async () => {
            disposed++;
          },
        },
      ],
    });
  const data = c.getData(page, true);
  assert.ok(data.length <= 5000);
  assert.equal(c.getIdForResource(data.at(-1)), 160000);
  assert.equal(disposed, 160000 - data.length);
  c.dispose();
  assert.equal(disposed, 160000);
});

test('initialize once, reset scripts on navigation and remove all listeners', async () => {
  const {browser, page, client} = fixture();
  let enables = 0;
  client.send = async method => {
    if (method === 'Debugger.enable') enables++;
    await new Promise(r => setImmediate(r));
    return {};
  };
  for (let i = 0; i < 4; i++) {
    const ctx = await McpContext.from(browser, () => {}, {
      experimentalDevToolsDebugging: false,
    });
    await ctx.selectPage(page);
    assert.equal(enables, i + 1);
    client.emit('Debugger.scriptParsed', {scriptId: '1', url: 'x'});
    assert.equal(ctx.debuggerContext.getScriptsByUrl('x').length, 1);
    client.emit('Runtime.executionContextsCleared');
    assert.equal(ctx.debuggerContext.getScripts().length, 0);
    assert.equal(ctx.debuggerContext.getScriptsByUrl('x').length, 0);
    await ctx.dispose();
    for (const emitter of [browser, page, client])
      assert.deepEqual(emitter.eventNames(), []);
  }
});

test('console list reads only requested rows, resolving handles only in detail', async () => {
  let reads = 0,
    calls = 0;
  const messages = Array.from({length: 1000}, (_, id) => ({
    id,
    type: () => 'log',
    text: () => {
      reads++;
      return 'row' + id;
    },
    args: () => [
      {
        jsonValue: async () => {
          calls++;
          return 1;
        },
      },
    ],
  }));
  const ctx = {
    getConsoleData: () => messages,
    getConsoleMessageStableId: m => m.id,
    getNetworkConditions: () => null,
    getCpuThrottlingRate: () => 1,
    getConsoleMessageById: id => messages[id],
  };
  const list = new McpResponse();
  list.setIncludeConsoleData(true, {pageSize: 20, pageIdx: 1});
  const result = await list.handle('list_console_messages', ctx);
  assert.match(result[0].text, /Showing 21-40 of 1000/);
  assert.ok(result[0].text.includes('row20 (1 args)'));
  assert.equal(reads, 20);
  assert.equal(calls, 0);
  const detail = new McpResponse();
  detail.attachConsoleMessage(23);
  await detail.handle('get_console_message', ctx);
  assert.equal(calls, 1);
});

test('bound closed connections without losing active ones', () => {
  const {client} = fixture();
  const tracker = new WebSocketTracker();
  tracker.bindSession(client, 's0');
  client.emit('Network.webSocketCreated', {
    requestId: 'active',
    url: 'ws://test',
  });
  for (let i = 0; i < 20000; i++) {
    const event = {requestId: String(i), url: 'ws://test'};
    client.emit('Network.webSocketCreated', event);
    client.emit('Network.webSocketClosed', event);
  }
  assert.ok(tracker.listConnections().length <= 1001);
  tracker.setEnabled(true);
  client.emit('Network.webSocketFrameReceived', {
    requestId: 'active',
    response: {opcode: 1, payloadData: 'hello'},
  });
  assert.equal(tracker.queryFrames({})[0].payload, 'hello');
  tracker.unbindAll();
  assert.ok(tracker.listConnections().every(c => c.closed));
});

test('cancel pending waits on page close, without leaking the timer', async () => {
  const {browser, page} = fixture();
  const ctx = await McpContext.from(browser, () => {}, {
    experimentalDevToolsDebugging: false,
  });
  const pending = ctx.networkManager.store.waitFor({
    phase: 'request',
    timeoutMs: 30000,
    newOnly: true,
  });
  page.emit('close');
  await assert.rejects(pending, /canceled/);
  await ctx.dispose();
});

test('failed debugger initialization cleans up listeners', async () => {
  const {browser, client} = fixture();
  client.send = async method => {
    if (method === 'Debugger.enable') throw new Error('closed');
  };
  const ctx = await McpContext.from(browser, () => {}, {
    experimentalDevToolsDebugging: false,
  });
  assert.equal(client.listenerCount('Debugger.scriptParsed'), 0);
  await ctx.dispose();
  assert.deepEqual(client.eventNames(), []);
});

test('late page creation cannot reattach after disposal', async () => {
  const {browser} = fixture();
  const other = fixture();
  const net = new NetworkCollector(browser);
  await net.init();
  browser.emit('targetcreated', {page: async () => other.page});
  net.dispose();
  await new Promise(r => setImmediate(r));
  assert.deepEqual(other.page.eventNames(), []);
  assert.deepEqual(other.client.eventNames(), []);
});

test('bound script index also evicts URL entries', async () => {
  const {browser, client} = fixture();
  const ctx = await McpContext.from(browser, () => {}, {
    experimentalDevToolsDebugging: false,
  });
  for (let i = 0; i < 11000; i++)
    client.emit('Debugger.scriptParsed', {scriptId: String(i), url: 's' + i});
  const dbg = ctx.debuggerContext;
  assert.ok(dbg.getScripts().length <= 10000);
  assert.equal(dbg.getScriptsByUrl('s0').length, 0);
  assert.equal(dbg.getScriptsByUrl('s10999').length, 1);
  await ctx.dispose();
});

test(
  'stdio waits allow an action to run on the same server',
  {
    skip:
      !process.env.TEST_BROWSER_PATH &&
      'Set TEST_BROWSER_PATH to a Chromium executable',
    timeout: 30000,
  },
  async () => {
    const {puppeteer} = await import('../build/src/third_party/index.js');
    const {Client} = await import('@modelcontextprotocol/sdk/client/index.js');
    const {StdioClientTransport} = await import(
      '@modelcontextprotocol/sdk/client/stdio.js'
    );
    const {createServer} = await import('node:http');
    const server = createServer((_req, res) => {
      res.setHeader('Content-Type', 'text/html');
      res.end('<title>test</title>');
    });
    const client = new Client({name: 'local-regression', version: '1.0'});
    const browser = await puppeteer.launch({
      headless: true,
      executablePath: process.env.TEST_BROWSER_PATH,
      timeout: 10000,
    });
    try {
      await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
      const [page] = await browser.pages();
      await page.goto('http://127.0.0.1:' + server.address().port);
      await client.connect(
        new StdioClientTransport({
          command: process.execPath,
          args: ['build/src/index.js', '--ws-endpoint=' + browser.wsEndpoint()],
          stderr: 'ignore',
        }),
      );
      const call = (name, args = {}) =>
        client.callTool({name, arguments: args});
      assert.ok(!(await call('list_pages')).isError);
      for (let i = 0; i < 5; i++) {
        const options = {urlPattern: '/trigger', timeout: 2000, newOnly: true};
        const [req, res, action] = await Promise.all([
          call('wait_for_network', {phase: 'request', ...options}),
          call('wait_for_network', {phase: 'response', ...options}),
          call('evaluate_script', {
            function: "async()=> (await fetch('/trigger')).status",
          }),
        ]);
        assert.match(req.content[0].text, /Matched request/);
        assert.match(res.content[0].text, /Matched response/);
        assert.match(action.content[0].text, /200/);
      }
    } finally {
      await client.close();
      server.close();
      await browser.close();
    }
  },
);
