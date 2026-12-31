/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {mkdtemp, readFile, rm, rmdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';

import {launch, localSite, until} from './catalog-helpers.mjs';

const html = [
  '<!doctype html><body>',
  ...Array(18).fill(''),
  '<script>function firstLine(n) { return n+1; }</script>',
  '<script>',
  'function addThree(n) {',
  '  const sum = n + 3;',
  '  return sum;',
  '}',
  'function pageCaller() { return addThree(4); }',
  '',
  '</script>',
  '<script src="/fixture.js"></script>',
].join('\n');

async function fixture(t) {
  const cwd = await mkdtemp(path.join(tmpdir(), 'mcp-local-'));
  const log = path.join(cwd, 'test.log');
  const har = path.join(cwd, 'capture.har');
  const {server, url} = await localSite((req, res) => {
    if (req.url === '/fixture.js') {
      res.setHeader('Content-Type', 'text/javascript');
      res.end('function external(n) { return n*2; }');
    } else {
      res.setHeader('Content-Type', 'text/html');
      res.end(html);
    }
    return true;
  });
  const client = new Client({name: 'regression', version: '1'});
  let browser;
  t.after(async () => {
    await client.close();
    await browser?.close();
    server.close();
    server.closeAllConnections();
    await rm(har, {force: true});
    await rm(log, {force: true});
    await rmdir(cwd);
  });
  browser = await launch();
  const [page] = await browser.pages();
  await page.goto(url);
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      cwd,
      args: [
        path.resolve('build/src/index.js'),
        '--ws-endpoint=' + browser.wsEndpoint(),
        '--log-file=' + log,
      ],
      stderr: 'ignore',
    }),
  );
  const raw = (name, args = {}) =>
    client.callTool({name, arguments: args}, undefined, {timeout: 5000});
  const call = async (name, args) => {
    const result = await raw(name, args);
    assert.ok(!result.isError, result.content[0].text);
    return result.content[0].text;
  };
  const evaluate = fn => call('evaluate_script', {function: fn});
  await call('list_pages');
  return {call, raw, page, evaluate, url, log, har};
}

test('inline and external breakpoints resolve and evaluation releases the mutex on pause', async t => {
  const {call, evaluate, url} = await fixture(t);
  for (const [text, fn, line, column, answer] of [
    ['const sum', 'addThree', 23, 2, 8],
    ['return n+1', 'firstLine', 20, 32, 6],
    ['return n*2', 'external', 1, 23, 10],
  ]) {
    const set = await call('set_breakpoint_on_text', {text, urlFilter: url});
    assert.ok(set.includes('Line: ' + line + ', Column: ' + column), set);
    const id = set.match(/- ID: (.+)/)[1];
    assert.match(await call('list_breakpoints'), /Locations: 1/);
    const paused = await evaluate('()=>' + fn + '(5)');
    assert.match(paused, /Page is paused.*debug_control\(action="resume"\)/);
    assert.ok(paused.includes(id));
    const info = await call('get_paused_info', {includeScopes: false});
    assert.ok(info.includes('0. ' + fn + ' @ '), info);
    assert.match(await evaluate('()=>window.unwanted=true'), /Page is paused/);
    await call('remove_breakpoint', {breakpointId: id});
    assert.match(await call('debug_control', {action: 'resume'}), /resumed/);
    assert.ok(
      (await evaluate('()=>[window.unwanted,' + fn + '(5)]')).includes(
        '[null,' + answer + ']',
      ),
    );
  }
  assert.match(await call('list_breakpoints'), /No active breakpoints/);
});

test('a missing or mismatched CDP location is removed, never reported as a hit', async () => {
  const {DebuggerContext} = await import('../build/src/DebuggerContext.js');
  const debug = new DebuggerContext();
  const removed = [];
  let locations = [];
  const client = Object.assign(new EventEmitter(), {
    async send(method, params) {
      if (method === 'Debugger.setBreakpointByUrl') {
        return {breakpointId: 'pending', locations};
      }
      if (method === 'Debugger.removeBreakpoint')
        removed.push(params.breakpointId);
    },
  });
  await debug.enable(client);
  const match = {scriptId: '42', url: 'http://localhost/', lineNumber: 1};
  client.emit('Debugger.scriptParsed', {
    ...match,
    startLine: 20,
    startColumn: 8,
  });
  for (const result of [[], [{scriptId: '43', lineNumber: 21}]]) {
    locations = result;
    await assert.rejects(
      debug.setBreakpointForMatch(match, 2),
      /No executable location/,
    );
    assert.deepEqual(debug.getBreakpoints(), []);
  }
  assert.deepEqual(removed, ['pending', 'pending']);
  await debug.disable();
});

test('trace hits the inline function; hook stack keeps the real caller without automation paths', async t => {
  const {call, evaluate, url} = await fixture(t);
  const trace = await call('trace_function', {
    functionName: 'addThree',
    urlFilter: url,
  });
  assert.ok(trace.includes(url + '/:22:'), trace);
  assert.match(await call('list_breakpoints'), /Locations: 1/);
  await call('hook_function', {target: 'addThree', logStack: true});
  assert.match(await evaluate('()=>pageCaller()'), /\n7\n/);
  const logs = await until(
    () => call('console_messages', {action: 'list'}),
    text => text.includes('[Trace trace_addThree]'),
  );
  const id = Number(logs.match(/msgid=(\d+) \[log\] \[MCP Hook\]/)[1]);
  const detail = await call('console_messages', {action: 'get', msgid: id});
  assert.match(detail, /pageCaller/);
  assert.doesNotMatch(detail, /pptr:|file:|puppeteer:\/\//i);
  await call('unhook_function', {hookId: 'addThree'});
  await call('remove_breakpoint', {
    breakpointId: trace.match(/- Breakpoint ID: (.+)/)[1],
  });
});

test('short and long token previews are masked in replies and request logs', async t => {
  const {call, log} = await fixture(t);
  for (const [name, token, preview] of [
    ['short', 'abc123', '********'],
    ['medium', 'ABCmiddleXYZ', 'ABC…XYZ'],
    ['long', 'XYZlong-placeholder-value123', 'XYZ…123'],
  ]) {
    const saved = await call('save_token', {name, token});
    const listed = await call('list_tokens');
    for (const text of [saved, listed]) {
      assert.ok(text.includes('Preview: ' + preview));
      assert.ok(!text.includes(token));
    }
    assert.ok(!(await readFile(log, 'utf8')).includes(token));
  }
});

test('for separators stay inline and ordinary statements still break', async t => {
  const {call} = await fixture(t);
  const text = await call('beautify_script', {
    code: 'for(var i=0;i<t.length;i++){a();b();}for(;;){break;}',
  });
  assert.match(text, /for\(var i = 0; i < t.length; i\+\+\)/);
  assert.match(text, /a\(\);\n\s+b\(\);/);
  assert.match(text, /for\(;;\)/);
});

test('internal URLs are filtered from script lists and coverage unless requested', async t => {
  const {call, evaluate, page} = await fixture(t);
  const internal = /pptr:|chrome-extension:\/\/|devtools:\/\//i;
  for (const includeInternal of [undefined, true]) {
    await call('js_coverage', {action: 'start'});
    await evaluate('()=>external(2)');
    for (const prefix of ['chrome-extension://local', 'devtools://local']) {
      await page.evaluate(
        'window.sample=1;\n//# sourceURL=' + prefix + '/internal.js',
      );
    }
    const scripts = await call('list_scripts', {includeInternal});
    const report = await call('js_coverage', {action: 'stop', includeInternal});
    for (const text of [scripts, report]) {
      assert.match(text, /fixture\.js/);
      if (includeInternal) {
        assert.match(text, /pptr:/);
        assert.match(text, /chrome-extension:\/\/local/);
        assert.match(text, /devtools:\/\/local/);
      } else assert.doesNotMatch(text, internal);
    }
  }
});

test('export_har refuses unknown keys before writing and reports its absolute default path', async t => {
  const {call, raw, page, har} = await fixture(t);
  await page.evaluate(() => fetch('/test').then(r => r.text()));
  const invalid = await raw('export_har', {path: har});
  assert.equal(invalid.isError, true);
  assert.match(invalid.content[0].text, /Invalid arguments.*export_har/);
  await assert.rejects(readFile(har), {code: 'ENOENT'});
  const result = await call('export_har', {includeBodies: false});
  assert.ok(result.includes(har), result);
  assert.ok(JSON.parse(await readFile(har, 'utf8')).log.entries.length);
});
