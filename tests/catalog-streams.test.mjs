/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import test from 'node:test';

import {WebSocketServer} from 'ws';

import {catalogFixture, compareDefaults, until} from './catalog-helpers.mjs';

test(
  'each DOM change pauses, removal targets one type, missing nodes are business errors',
  {timeout: 45000},
  async () => {
    await compareDefaults(async ({call, raw, page, url}) => {
      const selector = '#fixture';
      const changes = [
        ['subtree-modified', 'Subtree Modified', 'element.append("item")'],
        ['attribute-modified', 'Attribute Modified', 'element.title="changed"'],
        ['node-removed', 'Node Removed', 'element.remove()'],
      ];
      const trigger = async expression => {
        const pending = page.evaluate(
          '(()=>{const element=document.querySelector("#fixture");' +
            expression +
            ';return true})()',
        );
        const info = await until(
          async () =>
            (await raw('get_paused_info', {includeScopes: false})).content[0]
              .text,
          text => text.includes('Execution Paused'),
        );
        assert.match(info, /Reason: DOM/);
        assert.match(
          await call('debug_control', {action: 'resume'}),
          /Execution resumed/,
        );
        assert.equal(await pending, true);
      };
      for (const [type, label, expression] of changes) {
        await page.goto(url + '/' + type);
        assert.match(
          await call('dom_breakpoint', {action: type, selector: '#absent'}),
          /Element not found/,
        );
        const result = await call('dom_breakpoint', {action: type, selector});
        assert.ok(result.includes('Type: ' + label));
        assert.match(result, /Node ID: [1-9]\d*/);
        const bad = await raw('dom_breakpoint', {action: 'remove', selector});
        assert.equal(bad.isError, true);
        await trigger(expression);
        const removed = await call('dom_breakpoint', {
          action: 'remove',
          selector,
          type,
        });
        if (type === 'node-removed') assert.match(removed, /Element not found/);
        else {
          assert.ok(
            removed.includes('removed: ' + selector + ' [' + type + ']'),
          );
          await call('dom_breakpoint', {action: 'remove', selector, type});
        }
      }
      await page.goto(url + '/both');
      await call('dom_breakpoint', {action: 'subtree-modified', selector});
      await call('dom_breakpoint', {action: 'attribute-modified', selector});
      await call('dom_breakpoint', {
        action: 'remove',
        selector,
        type: 'subtree-modified',
      });
      await page.evaluate(() =>
        document.querySelector('#fixture').append('safe'),
      );
      await trigger('element.title="still-active"');
    });
  },
);

function attachEcho(server) {
  const sockets = new WebSocketServer({server});
  sockets.on('connection', socket => {
    socket.on('message', (data, isBinary) =>
      socket.send(data, {binary: isBinary}),
    );
  });
  server.once('close', () => sockets.close());
}

// A page callback may finish before its frame or SSE event reaches the
// server. Observe a later event on its CDP connection while capture is still
// disabled. Never poll for the absence of a message or clear it to pass.
async function waitForDelivery(page, probe, marker) {
  await page.evaluate(value => console.debug(value), marker);
  await until(
    async () =>
      (await probe('console_messages', {action: 'list', types: ['debug']}))
        .content[0].text,
    text => text.includes(marker),
  );
}

test(
  'WebSocket existing connection, text/binary frames, stop, filters, clear and reconnect',
  {timeout: 45000},
  async () => {
    await compareDefaults(
      async ({page, call, url, raw, probe}) => {
        const open = () =>
          page.evaluate(
            () =>
              new Promise((resolve, reject) => {
                const socket = new WebSocket('ws://' + location.host + '/echo');
                socket.onopen = () => {
                  window.socket = socket;
                  resolve(true);
                };
                socket.onerror = () => reject(new Error('local socket failed'));
              }),
          );
        const echo = value =>
          page.evaluate(
            value =>
              new Promise(resolve => {
                window.socket.onmessage = () => resolve(true);
                window.socket.send(
                  typeof value === 'string' ? value : new Uint8Array(value),
                );
              }),
            value,
          );
        const messages = args =>
          call('websocket', {action: 'messages', ...args});
        const connections = () => call('websocket', {action: 'connections'});
        assert.match(await connections(), /No WebSocket connections/);
        await open();
        await echo('ignored-before-start');
        await waitForDelivery(page, probe, 'before-start-received');
        await call('websocket', {action: 'start'});
        await call('websocket', {action: 'start', clear: false});
        await echo('list_websocket_messages');
        await echo([0, 1, 2, 3]);
        const waitConnections = pattern =>
          until(
            async () =>
              (await probe('websocket', {action: 'connections'})).content[0]
                .text,
            text => pattern.test(text),
          );
        await waitConnections(/sent: 2, received: 2/);
        const table = await connections();
        assert.match(table, /sent: 2, received: 2/);
        const connectionId = Number(table.match(/#(\d+) \[open\]/)[1]);
        const all = await messages();
        assert.match(all, /Captured 4 frame/);
        assert.match(all, /binary\/base64\)\s+AAECAw==/);
        assert.match(all, /list_websocket_messages/);
        assert.ok(all.includes('conn#' + connectionId));
        const one = await messages({
          connectionId,
          direction: 'received',
          urlPattern: '/echo$',
          isRegex: true,
          contains: 'messages',
          maxPayloadLength: 4,
          limit: 1,
        });
        assert.match(
          one,
          /Captured 1 frame[\s\S]*<< \(text\)\s+list\.\.\. \[truncated\]/,
        );
        assert.match(
          await messages({
            direction: 'sent',
            urlPattern: '*/echo',
            maxPayloadLength: 0,
          }),
          /Captured 2 frame/,
        );
        await call('websocket', {action: 'stop'});
        await echo('ignored-after-stop');
        await waitForDelivery(page, probe, 'after-stop-received');
        assert.equal(await messages(), all);
        const rejected = await raw('websocket', {
          action: 'messages',
          clear: true,
        });
        assert.equal(rejected.isError, true);
        assert.equal(
          (await raw('websocket', {action: 'messages'})).content[0].text
            .split('\n')
            .slice(1)
            .join('\n'),
          all.split('\n').slice(1).join('\n'),
        );
        await call('websocket', {action: 'start', clear: true});
        assert.match(await messages(), /No matching/);
        assert.match(await connections(), /No WebSocket connections/);
        await page.goto(url + '/reconnect');
        await open();
        await echo('reconnected');
        await waitConnections(/sent: 1, received: 1/);
        const next = await connections();
        assert.doesNotMatch(next, new RegExp('#' + connectionId + ' '));
        assert.match(next, /sent: 1, received: 1/);
        assert.match(await messages({connectionId}), /No matching/);
        await page.evaluate(
          () =>
            new Promise(resolve => {
              window.socket.onclose = () => resolve(true);
              window.socket.close();
            }),
        );
        await waitConnections(/\[closed\]/);
        assert.match(await connections(), /\[closed\]/);
      },
      undefined,
      attachEcho,
    );
  },
);

function events(req, res) {
  if (!req.url.startsWith('/stream/')) return false;
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-store',
  });
  res.end(
    'event: sample\nid: ' + req.url.slice(8) + '\ndata: local-event-data\n\n',
  );
  return true;
}

test('EventSource event name, id, URL, data, filters, restart and independent history', async () => {
  await compareDefaults(async ({call, page, url, probe}) => {
    const receive = id =>
      page.evaluate(
        id =>
          new Promise((resolve, reject) => {
            const source = new EventSource('/stream/' + id);
            source.addEventListener('sample', event => {
              source.close();
              resolve(event.lastEventId);
            });
            source.onerror = () => {
              source.close();
              reject(new Error('local stream failed'));
            };
          }),
        id,
      );
    const messages = args => call('eventsource', {action: 'messages', ...args});
    // A page-side onmessage can precede the CDP event on the MCP connection.
    const observed = id =>
      until(
        async () =>
          (await probe('eventsource', {action: 'messages'})).content[0].text,
        text => text.includes('id=' + id + ' '),
      );
    await call('eventsource', {action: 'start', clear: true});
    await call('eventsource', {action: 'start'});
    assert.equal(await receive('one'), 'one');
    await observed('one');
    await call('websocket', {action: 'start', clear: true});
    assert.equal(await receive('two'), 'two');
    await observed('two');
    const all = await messages();
    assert.match(all, /Captured 2 message/);
    assert.ok(all.includes('event=sample id=one ' + url + '/stream/one'));
    const filtered = await messages({
      urlPattern: '/stream/two$',
      isRegex: true,
      contains: 'event',
      maxDataLength: 5,
      limit: 1,
    });
    assert.match(
      filtered,
      /Captured 1 message[\s\S]*id=two[\s\S]*local\.\.\. \[truncated\]/,
    );
    assert.match(await messages({contains: 'absent'}), /No matching/);
    await call('eventsource', {action: 'stop'});
    assert.equal(await receive('ignored'), 'ignored');
    await waitForDelivery(page, probe, 'ignored-event-received');
    assert.equal(await messages(), all);
    await call('eventsource', {action: 'start', clear: false});
    await page.goto(url + '/new');
    await receive('three');
    await observed('three');
    assert.match(
      await messages({urlPattern: '*/stream/*', maxDataLength: 0}),
      /Captured 3 message[\s\S]*id=three[\s\S]*local-event-data/,
    );
    await call('eventsource', {action: 'start', clear: true});
    assert.match(await messages(), /No matching/);
  }, events);
});

test('switching sessions preserves history, ignores detached streams and scopes reused CDP ids', async () => {
  const {NetworkManager} = await import(
    '../build/src/network/NetworkManager.js'
  );
  const {entries, toolReference} = await catalogFixture();
  const networkManager = new NetworkManager(() => undefined);
  async function invoke(name, action) {
    const {tool, params} = entries
      .find(entry => entry.name === name)
      .resolve({action});
    const lines = [];
    await tool.handler(
      {params},
      {appendResponseLine: line => lines.push(line), toolReference},
      {networkManager},
    );
    return lines.join('\n');
  }
  const session = () =>
    Object.assign(new EventEmitter(), {send: async () => ({})});
  const publish = (client, label) => {
    const requestId = 'shared';
    const url = 'http://localhost/' + label;
    client.emit('Network.requestWillBeSent', {
      requestId,
      request: {url, method: 'GET', headers: {}},
    });
    client.emit('Network.eventSourceMessageReceived', {
      requestId,
      eventId: label,
      data: label,
    });
    client.emit('Network.webSocketCreated', {
      requestId,
      url: 'ws://localhost/' + label,
    });
    client.emit('Network.webSocketFrameReceived', {
      requestId,
      response: {opcode: 1, payloadData: label},
    });
  };
  const first = session(),
    second = session();
  await networkManager.bind(first);
  await invoke('websocket', 'start');
  await invoke('eventsource', 'start');
  publish(first, 'first');
  await networkManager.bind(second);
  assert.deepEqual(first.eventNames(), []);
  publish(first, 'stale');
  publish(second, 'second');
  const connections = await invoke('websocket', 'connections');
  assert.match(connections, /#1 \[closed\].*first[\s\S]+#2 \[open\].*second/);
  const frames = await invoke('websocket', 'messages');
  const messages = await invoke('eventsource', 'messages');
  assert.match(
    frames,
    /Captured 2 frame[\s\S]+conn#1[\s\S]+first[\s\S]+conn#2[\s\S]+second/,
  );
  assert.match(
    messages,
    /id=first http:\/\/localhost\/first[\s\S]+id=second http:\/\/localhost\/second/,
  );
  assert.doesNotMatch(frames + messages + connections, /stale/);
  networkManager.unbind();
});

test('repeated bind and unbind remove stream listeners from root and child sessions', async () => {
  const {NetworkManager} = await import(
    '../build/src/network/NetworkManager.js'
  );
  const {CDPSessionEvent} = await import('../build/src/third_party/index.js');
  const manager = new NetworkManager(() => undefined);
  const mock = () =>
    Object.assign(new EventEmitter(), {send: async () => ({})});
  const root = mock(),
    child = mock();
  for (let i = 0; i < 4; i++) {
    await manager.bind(root);
    await manager.bind(root);
    root.emit(CDPSessionEvent.SessionAttached, child);
    root.emit(CDPSessionEvent.SessionAttached, child);
    assert.equal(manager.sessionCount(), 2);
    for (const session of [root, child]) {
      for (const event of [
        'webSocketCreated',
        'webSocketFrameReceived',
        'webSocketFrameSent',
        'webSocketClosed',
        'eventSourceMessageReceived',
      ]) {
        assert.equal(session.listenerCount('Network.' + event), 1);
      }
    }
    root.emit(CDPSessionEvent.SessionDetached, child);
    assert.deepEqual(child.eventNames(), []);
    manager.unbind();
    assert.deepEqual(root.eventNames(), []);
    assert.equal(manager.sessionCount(), 0);
  }
});
