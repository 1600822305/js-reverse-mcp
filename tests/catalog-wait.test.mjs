/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {compareDefaults, waitForPage} from './catalog-helpers.mjs';

function respond(req, res) {
  if (req.url === '/failure') {
    req.socket.destroy();
    return true;
  }
  if (!req.url.startsWith('/trigger/')) return false;
  res.setHeader('Content-Type', 'text/plain');
  setTimeout(() => res.end('fixed-response'), 25);
  return true;
}

test(
  'five pairs of concurrent waits register before their trigger, with history, body limits, failures and timeout',
  {timeout: 45000},
  async () => {
    await compareDefaults(async ({call, page, raw}) => {
      let previous = 0;
      for (let i = 0; i < 5; i++) {
        const urlPattern = '/trigger/' + i;
        const opts = {
          urlPattern,
          timeout: 2000,
          newOnly: true,
          method: 'get',
          resourceType: 'Fetch',
        };
        const [req, res, action] = await Promise.all([
          call('wait_for_network', {phase: 'request', ...opts}),
          call('wait_for_network', {phase: 'response', ...opts}),
          call('evaluate_script', {
            function: "async () => (await fetch('" + urlPattern + "')).status",
          }),
        ]);
        assert.match(req, /Matched request:/);
        assert.match(res, /Matched response:/);
        assert.match(action, /200/);
        const id = Number(req.match(/#(\d+) GET - /)[1]);
        assert.ok(id > previous);
        previous = id;
        assert.ok(res.includes('#' + id + ' GET 200 text/plain '));
        assert.ok(req.includes(urlPattern) && res.includes(urlPattern));
        assert.doesNotMatch(res, /body:/);
        const history = await call('wait_for_network', {
          phase: 'response',
          urlPattern: urlPattern + '$',
          isRegex: true,
          includeBody: true,
          maxBodyLength: 5,
          timeout: 500,
        });
        assert.ok(history.includes('#' + id + ' GET 200 text/plain '));
        assert.match(history, /body: fixed$/);
      }
      const historical = await call('wait_for_network', {
        phase: 'request',
        urlPattern: '/trigger/*',
        timeout: 500,
      });
      assert.ok(historical.includes('#' + previous + ' GET 200 text/plain '));
      assert.match(
        (
          await raw('wait_for_network', {
            phase: 'request',
            urlPattern: '/trigger/4',
          })
        ).content[0].text,
        /wait_for_network\(phase="response"\)/,
      );
      for (const phase of ['request', 'response']) {
        const result = await call('wait_for_network', {
          phase,
          urlPattern: '/trigger/4',
          timeout: 25,
          newOnly: true,
        });
        assert.match(result, /Timed out after 25ms waiting/);
      }
      await page.evaluate(() =>
        fetch('/failure', {method: 'POST'}).catch(() => false),
      );
      const failure = await call('wait_for_network', {
        phase: 'response',
        urlPattern: '/failure',
        method: 'POST',
        timeout: 2000,
        includeBody: true,
      });
      assert.match(failure, /POST FAILED\(net::ERR_/);
      assert.doesNotMatch(failure, /body:/);
    }, respond);
  },
);

test('canceling one stdio request does not cancel a concurrent wait or block its trigger', async () => {
  await compareDefaults(async ({client, call, raw}) => {
    const controller = new AbortController();
    const opts = {urlPattern: '/trigger/shared', newOnly: true, timeout: 2000};
    const canceled = client.callTool(
      {name: 'wait_for_network', arguments: {phase: 'response', ...opts}},
      undefined,
      {signal: controller.signal},
    );
    const second = call('wait_for_network', {phase: 'response', ...opts});
    assert.ok(!(await raw('list_pages')).isError);
    controller.abort(new Error('cancel only one'));
    await assert.rejects(canceled, /cancel only one/);
    const action = await call('evaluate_script', {
      function: "async () => (await fetch('/trigger/shared')).status",
    });
    assert.match(action, /200/);
    assert.match(await second, /Matched response/);
  }, respond);
});

test(
  'switching pages cancels both wait phases and rebinds capture to the selected page',
  {timeout: 30000},
  async () => {
    await compareDefaults(async ({browser, call, raw, page, url}) => {
      const next = await browser.newPage();
      await next.goto(url + '/other');
      const pageIdx = await waitForPage(raw, url + '/other');
      const opts = {urlPattern: '/only-next', newOnly: true, timeout: 5000};
      const [request, response, selection] = await Promise.all([
        call('wait_for_network', {phase: 'request', ...opts}, true),
        call('wait_for_network', {phase: 'response', ...opts}, true),
        raw('select_page', {pageIdx}),
      ]);
      assert.match(selection.content[0].text, /other \[selected\]/);
      assert.match(request, /Network wait canceled/);
      assert.match(response, /Network wait canceled/);
      const pending = call('wait_for_network', {phase: 'response', ...opts});
      // list_pages is a barrier behind the waiter in the FIFO mutex.
      assert.ok(!(await raw('list_pages')).isError);
      await page.evaluate(() => fetch('/only-next?old').then(r => r.status));
      await next.evaluate(() => fetch('/only-next?new').then(r => r.status));
      assert.match(await pending, /only-next\?new/);
      const closing = call(
        'wait_for_network',
        {phase: 'request', ...opts},
        true,
      );
      await raw('list_pages');
      await next.close();
      assert.match(await closing, /Network wait canceled/);
    });
  },
);

test(
  'browser shutdown settles pending waits with the expected connection error',
  {timeout: 30000},
  async () => {
    await compareDefaults(async ({browser, probe, raw}) => {
      const pending = probe('wait_for_network', {
        phase: 'response',
        timeout: 5000,
        newOnly: true,
        urlPattern: '/not-sent',
      });
      await raw('list_pages');
      await browser.close();
      const result = await pending;
      assert.equal(result.isError, true);
      assert.match(result.content[0].text, /Network wait canceled/);
    });
  },
);
