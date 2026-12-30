/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  baseline,
  connect,
  groups,
  launch,
  list,
  localSite,
  routes,
  validators,
} from './catalog-helpers.mjs';

test(
  'restart and rediscover the same tools without stale aliases or accidental writes',
  {timeout: 45000},
  async () => {
    const browser = await launch();
    const {server, url} = await localSite();
    try {
      const [page] = await browser.pages();
      await page.goto(url);
      await page.evaluate(() => {
        window.phase4 = 1;
      });
      let first;
      for (let pass = 0; pass < 2; pass++) {
        const client = await connect(['--ws-endpoint=' + browser.wsEndpoint()]);
        try {
          const tools = await list(client);
          // Discovery must be repeatable, including conditional schemas.
          assert.deepEqual(await list(client), tools);
          assert.equal(
            tools.length,
            baseline.tools.length - routes.size + groups.length,
          );
          const sdk = (await client.listTools()).tools;
          assert.deepEqual(
            sdk.map(t => t.name),
            tools.map(t => t.name),
          );
          for (const {name} of groups) {
            assert.deepEqual(
              sdk.find(t => t.name === name).inputSchema,
              tools.find(t => t.name === name).inputSchema,
              name,
            );
          }
          const call = (name, args) => client.callTool({name, arguments: args});
          const stale = await call('snapshot_globals', {snapshotId: 'stale'});
          assert.equal(stale.isError, true);
          assert.match(stale.content[0].text, /not found/);
          assert.equal(
            await page.evaluate(() => window.__mcp_snapshots__?.stale),
            undefined,
          );
          if (!first) {
            const saved = await call('global_snapshot', {
              action: 'create',
              snapshotId: 'release',
            });
            assert.match(saved.content[0].text, /created!/);
            first = await page.evaluate(
              () => window.__mcp_snapshots__.release.timestamp,
            );
            assert.ok(first);
            await page.evaluate(() => {
              window.phase4 = 2;
            });
          } else {
            const args = {action: 'diff', snapshotId: 'release'};
            const validate = validators(sdk, true).get('global_snapshot');
            assert.ok(validate(args));
            assert.equal(args.showUnchanged, false);
            const result = await call('global_snapshot', args);
            assert.ok(!result.isError);
            assert.ok(result.content[0].text.includes(first));
            assert.match(
              result.content[0].text,
              /phase4:\s+Before: 1\s+After: {2}2/,
            );
            assert.equal(
              await page.evaluate(
                () => window.__mcp_snapshots__.release.timestamp,
              ),
              first,
            );
          }
        } finally {
          await client.close();
        }
      }
    } finally {
      await browser.close();
      server.close();
      server.closeAllConnections();
    }
  },
);
