/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {baseline, connect, groups, list, routes} from './catalog-helpers.mjs';

test('each action selects its original handler and exactly its parsed defaults', async () => {
  await import('../build/src/polyfill.js');
  const {createCatalog} = await import('../build/src/tools/catalog.js');
  const {z} = await import('zod');
  const modules = [
    'console',
    'coverage',
    'debugger',
    'globals',
    'network/conditions',
  ];
  const tools = (
    await Promise.all(
      modules.map(m => import('../build/src/tools/' + m + '.js')),
    )
  ).flatMap(m => Object.values(m));
  const {entries} = createCatalog(tools, true);
  for (const [old, {name, action, field}] of routes) {
    const original = tools.find(t => t.name === old);
    const entry = entries.find(t => t.name === name);
    const examples = Object.entries(byName.get(old).inputSchema.properties).map(
      ([key, def]) => [
        key,
        def.enum?.at(-1) ??
          {array: [], boolean: false, integer: 1, number: 0, string: ''}[
            def.type
          ],
      ],
    );
    const required = byName.get(old).inputSchema.required ?? [];
    for (const args of [
      Object.fromEntries(examples),
      Object.fromEntries(examples.filter(([k]) => required.includes(k))),
    ]) {
      const input = z
        .object(entry.schema)
        .strict()
        .parse({[field]: action, ...args});
      const selected = entry.resolve(input);
      assert.equal(selected.tool, original);
      assert.equal(selected.tool.handler, original.handler);
      assert.deepEqual(
        selected.params,
        z.object(original.schema).parse(args),
        old,
      );
    }
  }
});

const byName = new Map(baseline.tools.map(tool => [tool.name, tool]));
const expectedCount = 89;
const originalCount = 13;

function checkMerged(tools, originals) {
  const actual = new Map(tools.map(t => [t.name, t]));
  assert.equal(actual.size, tools.length);
  assert.equal(routes.size, originalCount);
  assert.equal(
    groups.reduce((n, g) => n + Object.keys(g.routes).length, 0),
    routes.size,
  );
  assert.equal(tools.length, expectedCount - (97 - originals.length));
  for (const original of originals) {
    if (routes.has(original.name)) {
      assert.equal(actual.has(original.name), false);
    } else {
      assert.deepEqual(actual.get(original.name), original);
    }
  }
  for (const {name, field, routes: operations} of groups) {
    const group = actual.get(name);
    const {properties, required, additionalProperties} = group.inputSchema;
    assert.equal(group.inputSchema.type, 'object');
    assert.equal(additionalProperties, false);
    assert.deepEqual(properties[field].enum, Object.keys(operations));
    const keys = new Set([field]);
    const hints = {};
    const members = Object.values(operations).map(old => byName.get(old));
    for (const [action, old] of Object.entries(operations)) {
      const tool = byName.get(old);
      hints[action] = tool.annotations.readOnlyHint;
      assert.equal(group.annotations.category, tool.annotations.category);
      for (const [key, definition] of Object.entries(
        tool.inputSchema.properties,
      )) {
        keys.add(key);
        const {description, ...constraint} = definition;
        const {description: help, ...mergedConstraint} = properties[key];
        assert.deepEqual(mergedConstraint, constraint, old + '.' + key);
        if (description) assert.ok(help);
      }
    }
    assert.deepEqual(new Set(Object.keys(properties)), keys);
    assert.deepEqual(required, [
      field,
      ...(members[0].inputSchema.required ?? []).filter(k =>
        members.every(m => m.inputSchema.required?.includes(k)),
      ),
    ]);
    assert.equal(
      group.annotations.readOnlyHint,
      Object.values(hints).every(Boolean),
    );
    if (new Set(Object.values(hints)).size > 1) {
      assert.deepEqual(group._meta['js-reverse-mcp/readOnlyHints'], hints);
    }
    for (const old of routes.keys()) {
      if (old.includes('_') && !old.startsWith('step_')) {
        assert.ok(!JSON.stringify(group).includes(old), old);
      }
    }
  }
}

for (const filtered of [false, true]) {
  for (const mode of ['legacy', 'merged']) {
    test(
      'stdio tools/list ' + mode + (filtered ? ' --no-category-network' : ''),
      async t => {
        const args = filtered ? ['--no-category-network'] : [];
        if (mode === 'merged' || filtered) args.push('--tool-catalog=' + mode);
        args.push('--browser-url=http://127.0.0.1:1');
        const client = await connect(args);
        t.after(() => client.close());
        const tools = await list(client);
        const originals = filtered
          ? baseline.noCategoryNetwork.map(n => byName.get(n))
          : baseline.tools;
        if (mode === 'legacy') assert.deepEqual(tools, originals);
        else checkMerged(tools, originals);
        const hidden =
          mode === 'legacy' ? groups.map(g => g.name) : [...routes.keys()];
        if (filtered) hidden.push('list_network_requests');
        for (const name of hidden) {
          const result = await client.callTool({name, arguments: {}});
          assert.equal(result.isError, true);
          assert.match(result.content[0].text, /not found/);
        }
      },
    );
  }
}

test('stdio rejects unknown, illegal, missing and cross-action inputs before browser access', async t => {
  const client = await connect([
    '--tool-catalog=merged',
    '--browser-url=http://127.0.0.1:1',
  ]);
  t.after(() => client.close());
  async function invalid(name, args) {
    const result = await client.callTool({name, arguments: args});
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /Invalid arguments/);
  }
  for (const {name, field, routes: operations} of groups) {
    for (const value of [undefined, '', 'unknown', 'constructor', null, 1])
      await invalid(name, {[field]: value});
    const fields = Object.values(operations).flatMap(n =>
      Object.entries(byName.get(n).inputSchema.properties),
    );
    for (const [action, old] of Object.entries(operations)) {
      const {properties, required = []} = byName.get(old).inputSchema;
      const valid = {[field]: action};
      for (const key of required) {
        const def = properties[key];
        valid[key] = def.enum?.[0] ?? (def.type === 'number' ? 1 : '#fixture');
      }
      await invalid(name, {...valid, unexpected: true});
      for (const key of required)
        await invalid(name, {...valid, [key]: undefined});
      for (const [key, def] of fields) {
        if (!(key in properties)) {
          const value =
            def.default ??
            def.enum?.[0] ??
            {
              string: 'example',
              number: 0,
              integer: 1,
              array: [],
              boolean: false,
            }[def.type];
          await invalid(name, {...valid, [key]: value});
        } else {
          await invalid(name, {...valid, [key]: null});
          if (def.enum) await invalid(name, {...valid, [key]: 'invalid'});
          if (def.type === 'integer')
            await invalid(name, {...valid, [key]: 1.5});
        }
      }
    }
  }
  for (const input of [{pageSize: 0}, {pageIdx: -1}, {types: ['unknown']}])
    await invalid('console_messages', {action: 'list', ...input});
  for (const minCoverage of [-1, 101])
    await invalid('js_coverage', {action: 'stop', minCoverage});
});
