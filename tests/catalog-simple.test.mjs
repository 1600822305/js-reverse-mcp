/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  compareDefaults,
  mainBaseline,
  until,
  waitForPage,
} from './catalog-helpers.mjs';

test(
  'debugger runs each step once, handles paused and running states',
  {timeout: 45000},
  async () => {
    await compareDefaults(async ({call, raw, page}) => {
      for (const name of ['step_into', 'step_over', 'step_out', 'resume']) {
        assert.match(await call('debug_control', {action: name}), /not paused/);
      }
      const paused = async pattern => {
        const text = await until(
          async () =>
            (await raw('get_paused_info', {includeScopes: false})).content[0]
              .text,
          text => pattern.test(text),
        );
        assert.match(text, /Execution Paused[\s\S]*Reason:/);
        assert.ok(text.includes('debug_control(action="resume")'));
      };
      assert.match(
        await call('debug_control', {action: 'pause'}),
        /Pause requested/,
      );
      // An idle renderer may only pause at its next JavaScript statement.
      const tick = page.evaluate(() => 1);
      await paused(/Execution Paused/);
      assert.match(
        await call('debug_control', {action: 'pause'}),
        /already paused/,
      );
      assert.match(
        await call('debug_control', {action: 'resume'}),
        /Execution resumed/,
      );
      assert.equal(await tick, 1);

      const pending = page.evaluate(`(function outer() {
      function inner() {
        let i = 2;
        i++;
        return i;
      }
      debugger;
      const result = inner();
      window.answer = result + 1;
      return window.answer;
    })()
    //# sourceURL=steps.js`);
      await paused(/0\. outer @ .*steps.js:7:/);
      assert.match(
        await call('debug_control', {action: 'step_over'}),
        /Stepped over/,
      );
      await paused(/0\. outer @ .*steps.js:8:/);
      assert.match(
        await call('debug_control', {action: 'step_into'}),
        /Stepped into/,
      );
      await paused(/0\. inner @ .*steps.js:3:/);
      assert.match(
        await call('debug_control', {action: 'step_out'}),
        /Stepped out/,
      );
      await paused(/0\. outer @ .*steps.js:9:/);
      assert.match(
        await call('debug_control', {action: 'resume'}),
        /Execution resumed/,
      );
      assert.equal(await pending, 4);
      assert.match(await call('get_paused_info'), /not paused/);
      const stale = await raw('resume', {action: 'pause'});
      assert.equal(stale.isError, true);
      assert.match(stale.content[0].text, /not found/);
    });
  },
);

test('console pagination, preserved history, stable IDs and detail errors', async () => {
  await compareDefaults(async ({call, probe, raw, page, url}) => {
    await page.evaluate(() => {
      for (let i = 0; i < 1000; i++) console.log('row' + i, {i});
      console.warn('list_console_messages', {kept: true});
    });
    // The server observes a different CDP connection. Wait for the final
    // warning before checking the exact number and order of preceding logs.
    await until(
      async () =>
        (await probe('console_messages', {action: 'list', types: ['warn']}))
          .content[0].text,
      text => /\[warn\] list_console_messages/.test(text),
    );
    const params = {pageIdx: 1, pageSize: 20, types: ['log']};
    const rows = await call('console_messages', {action: 'list', ...params});
    assert.match(rows, /Showing 21-40 of 1000/);
    assert.equal(rows.match(/msgid=/g).length, 20);
    const msgid = Number(rows.match(/msgid=(\d+) \[log\] row20 /)[1]);
    assert.equal(
      await call('console_messages', {action: 'list', ...params}),
      rows,
    );
    assert.match(
      await call('console_messages', {action: 'list', ...params, pageIdx: 500}),
      /Invalid page number provided/,
    );
    const detail = await call('console_messages', {action: 'get', msgid});
    assert.ok(detail.includes('ID: ' + msgid));
    assert.match(detail, /Arg #1: {"i":20}/);
    const warnings = await call('console_messages', {
      action: 'list',
      types: ['warn'],
    });
    assert.match(warnings, /\[warn\] list_console_messages/);
    const navigate = async path => {
      await page.goto(url + path);
      await waitForPage(raw, url + path, true);
    };
    await navigate('/next');
    assert.doesNotMatch(
      await call('console_messages', {action: 'list', types: ['warn']}),
      /msgid=/,
    );
    assert.equal(
      await call('console_messages', {
        action: 'list',
        types: ['warn'],
        includePreservedMessages: true,
      }),
      warnings,
    );
    for (const i of [2, 3]) await navigate('/' + i);
    assert.match(
      await call('console_messages', {action: 'get', msgid}, true),
      /not found/,
    );
  });
});

test('all network profiles, explicit false and zero, reset headers and User-Agent', async () => {
  await compareDefaults(
    async ({call, page}) => {
      const read = () =>
        page.evaluate(async () => (await fetch('/echo')).json());
      const before = await read();
      for (const preset of [
        'No throttling',
        'Slow 3G',
        'Fast 3G',
        'Slow 4G',
        'Fast 4G',
        'Offline',
      ]) {
        assert.match(
          await call('network_conditions', {action: 'set', preset}),
          /Network conditions set/,
        );
      }
      assert.equal(await page.evaluate(() => navigator.onLine), false);
      await call('set_extra_headers', {headers: {'X-Local': 'present'}});
      const set = await call('network_conditions', {
        action: 'set',
        preset: 'Offline',
        offline: false,
        latency: 0,
        downloadThroughput: -1,
        uploadThroughput: -1,
        userAgent: 'fixture',
      });
      assert.match(set, /offline=false, latency=0ms, down=-1B\/s, up=-1B\/s/);
      assert.deepEqual(await read(), {ua: 'fixture', extra: 'present'});
      const cleared = await call('network_conditions', {action: 'clear'});
      assert.match(cleared, /reset to defaults/);
      if (mainBaseline) {
        assert.match(
          set,
          /Emulating: Offline[\s\S]*Default navigation timeout set to \d+ ms/,
        );
        assert.doesNotMatch(cleared, /Default navigation timeout/);
      } else {
        assert.doesNotMatch(set + cleared, /Default navigation timeout/);
      }
      assert.deepEqual(await read(), before);
    },
    (req, res) => {
      if (req.url !== '/echo') return false;
      res.end(
        JSON.stringify({
          ua: req.headers['user-agent'],
          extra: req.headers['x-local'],
        }),
      );
      return true;
    },
  );
});

function timestamp(value) {
  assert.equal(new Date(value).toISOString(), value);
  return text => {
    assert.ok(text.includes(value), text);
    return text.replace(value, '<timestamp>');
  };
}

test('global snapshots retain names, compare without overwriting and expire with the document', async () => {
  await compareDefaults(async ({call, page, url}) => {
    await page.evaluate(() => {
      window.sample = 1;
      window.gone = true;
    });
    const snapshotId = 'snapshot_globals';
    for (const args of [{}, {snapshotId}]) {
      assert.match(
        await call('global_snapshot', {action: 'create', ...args}),
        /created!/,
      );
    }
    const state = () =>
      page.evaluate(() => window.__mcp_snapshots__.snapshot_globals);
    const before = await state();
    await page.evaluate(() => {
      window.sample = 2;
      delete window.gone;
      window.added = 'test';
    });
    const diff = await call(
      'global_snapshot',
      {action: 'diff', snapshotId, showUnchanged: true},
      false,
      timestamp(before.timestamp),
    );
    assert.match(diff, /added = "test"/);
    assert.match(diff, /- gone/);
    assert.match(diff, /sample:\s+Before: 1\s+After: {2}2/);
    assert.deepEqual(await state(), before);
    await call('global_snapshot', {action: 'create', snapshotId});
    assert.equal((await state()).data.sample, 2);
    // The snapshot handler reports unserializable Window aliases as changes.
    // Compare those lines verbatim and check that our stored value is unchanged.
    const current = await call(
      'global_snapshot',
      {action: 'diff', snapshotId},
      false,
      timestamp((await state()).timestamp),
    );
    assert.match(current, /Summary: \+0 added, -0 removed/);
    assert.doesNotMatch(current, /- sample:/);
    await page.goto(url + '/other');
    assert.match(
      await call('global_snapshot', {action: 'diff'}),
      /Snapshot not found: default/,
    );
  });
});

test('coverage restart, anonymous scripts, report, thresholds, sorting and navigation', async () => {
  await compareDefaults(async ({call, page, url}) => {
    await call('js_coverage', {action: 'start'});
    const first = await page.evaluate(() => window.__mcp_coverage__.js);
    assert.deepEqual(
      [
        first.resetOnNavigation,
        first.reportAnonymousScripts,
        first.includeRawScriptCoverage,
      ],
      [false, true, false],
    );
    const started = await call(
      'js_coverage',
      {
        action: 'start',
        reportAnonymousScripts: false,
        includeRawScriptCoverage: true,
      },
      false,
      timestamp(first.startTime),
    );
    assert.match(started, /already active/);
    for (const sortBy of ['url', 'size', 'coverage']) {
      if (sortBy !== 'url') await call('js_coverage', {action: 'start'});
      await page.evaluate(
        'function unused(){return 42;} window.sample = 42;\n//# sourceURL=fixture.js',
      );
      const report = await call('js_coverage', {
        action: 'stop',
        sortBy,
        minCoverage: sortBy === 'size' ? 0 : 100,
      });
      assert.match(report, /JavaScript Coverage Report/);
      if (sortBy === 'size') assert.match(report, /Total scripts analyzed: 0/);
      else assert.match(report, /fixture.js[\s\S]*Used:[\s\S]*Functions:/);
      assert.equal(
        await page.evaluate(() => window.__mcp_coverage__.js),
        undefined,
      );
    }
    await call('js_coverage', {action: 'start', resetOnNavigation: true});
    await page.goto(url + '/next');
    assert.match(
      await call('js_coverage', {action: 'stop'}),
      /Coverage was not started/,
    );
  });
});
