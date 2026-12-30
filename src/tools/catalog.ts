/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {zod} from '../third_party/index.js';

import type {ToolDefinition} from './ToolDefinition.js';

interface Group {
  name: string;
  field: 'action' | 'phase';
  description: string;
  routes: Record<string, string>;
}

// Keep the runtime independent of docs/ (not included in the npm package).
// The stdio tests check these routes against the frozen mapping and schemas.
const groups: Group[] = [
  {
    name: 'debug_control',
    field: 'action',
    description:
      'Pause JavaScript, resume or single-step while paused. Inspect the result with get_paused_info.',
    routes: {
      pause: 'pause',
      resume: 'resume',
      step_over: 'step_over',
      step_into: 'step_into',
      step_out: 'step_out',
    },
  },
  {
    name: 'console_messages',
    field: 'action',
    description:
      'list retained page logs (up to 5000 per navigation) with filters and pagination, or get details by msgid. Only get accepts and requires msgid.',
    routes: {list: 'list_console_messages', get: 'get_console_message'},
  },
  {
    name: 'network_conditions',
    field: 'action',
    description:
      'set network emulation with a preset or overrides. clear takes no options and resets throttling, offline mode, User-Agent and extra headers.',
    routes: {set: 'set_network_conditions', clear: 'clear_network_conditions'},
  },
  {
    name: 'global_snapshot',
    field: 'action',
    description:
      'create saves or replaces a page globals snapshot. diff reads changes since that snapshot and accepts showUnchanged.',
    routes: {create: 'snapshot_globals', diff: 'diff_globals'},
  },
  {
    name: 'js_coverage',
    field: 'action',
    description:
      'start JavaScript coverage with collection options. stop returns a report and accepts only minCoverage and sortBy.',
    routes: {start: 'start_js_coverage', stop: 'stop_js_coverage'},
  },
];

export interface CatalogEntry
  extends Pick<
    ToolDefinition,
    'name' | 'description' | 'annotations' | 'schema'
  > {
  grouped?: boolean;
  meta?: Record<string, unknown>;
  resolve(params: Record<string, unknown>): {
    tool: ToolDefinition;
    params: Record<string, unknown>;
  };
}

export function createCatalog(tools: ToolDefinition[], merged: boolean) {
  const remaining = new Map(tools.map(tool => [tool.name, tool]));
  if (remaining.size !== tools.length) {
    throw new Error('Duplicate tool name in catalog');
  }
  const references = new Map<string, string>();
  const reference = (name: string) => references.get(name) ?? name;
  const entries: CatalogEntry[] = [];

  for (const group of merged ? groups : []) {
    const {name, field, routes, description} = group;
    const actions = Object.keys(routes) as [string, ...string[]];
    const schema: zod.ZodRawShape = {[field]: zod.enum(actions)};
    const branches = new Map<
      string,
      {tool: ToolDefinition; input: zod.AnyZodObject}
    >();
    const hints: Record<string, boolean> = {};
    for (const [action, original] of Object.entries(routes)) {
      const tool = remaining.get(original);
      if (!tool || field in tool.schema) {
        throw new Error(`Invalid or duplicate route ${name} -> ${original}`);
      }
      remaining.delete(original);
      references.set(original, `${name}(${field}="${action}")`);
      hints[action] = tool.annotations.readOnlyHint;
      branches.set(action, {tool, input: zod.object(tool.schema).strict()});
    }

    const members = [...branches.values()].map(branch => branch.tool);
    const category = members[0].annotations.category;
    for (const tool of members) {
      if (tool.annotations.category !== category) {
        throw new Error(`Cannot merge different tool categories in ${name}`);
      }
      for (const [key, validator] of Object.entries(tool.schema)) {
        if (key in schema) continue;
        // The SDK parses the public object before dispatch. An outer optional
        // keeps another branch's defaults from being injected into this call.
        const required = members.every(
          member => member.schema[key] && !member.schema[key].isOptional(),
        );
        schema[key] = required ? validator : validator.optional();
      }
    }

    const readOnlyHint = Object.values(hints).every(Boolean);
    const mixed = !readOnlyHint && Object.values(hints).some(Boolean);
    entries.push({
      name,
      description,
      schema,
      grouped: true,
      annotations: {category, readOnlyHint},
      meta: mixed ? {'js-reverse-mcp/readOnlyHints': hints} : undefined,
      resolve(params) {
        const {[field]: action, ...args} = params;
        const branch = typeof action === 'string' && branches.get(action);
        if (!branch) throw new Error(`Invalid ${field} for ${name}`);
        const result = branch.input.safeParse(args);
        if (!result.success) {
          throw new Error(
            `Invalid arguments for ${reference(branch.tool.name)}: ${result.error.message}`,
          );
        }
        return {tool: branch.tool, params: result.data};
      },
    });
  }

  for (const tool of remaining.values()) {
    entries.push({...tool, resolve: params => ({tool, params})});
  }
  entries.sort((a, b) => a.name.localeCompare(b.name));
  return {entries, reference};
}
