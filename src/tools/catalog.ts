/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {type McpTool, zod} from '../third_party/index.js';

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
      'start JavaScript coverage with collection options. stop returns a report and accepts minCoverage, sortBy and includeInternal.',
    routes: {start: 'start_js_coverage', stop: 'stop_js_coverage'},
  },
  {
    name: 'dom_breakpoint',
    field: 'action',
    description:
      'Set a DOM breakpoint on a CSS selector. To remove one, pass action=remove and type equal to the original breakpoint action. Omit type when setting.',
    routes: {
      'subtree-modified': 'break_on_subtree_modified',
      'attribute-modified': 'break_on_attribute_modified',
      'node-removed': 'break_on_node_removed',
      remove: 'remove_dom_breakpoint',
    },
  },
  {
    name: 'websocket',
    field: 'action',
    description:
      'Start or stop CDP frame capture. Only start accepts clear (resets connections and frames). Read connections or filter messages (binary as base64, up to 5000 frames or 32 MiB). Stop keeps history.',
    routes: {
      start: 'monitor_websocket',
      stop: 'stop_websocket_monitor',
      connections: 'list_websocket_connections',
      messages: 'list_websocket_messages',
    },
  },
  {
    name: 'eventsource',
    field: 'action',
    description:
      'Start or stop Server-Sent Events capture. Only start accepts clear. Stop keeps history. Use messages to read and filter events.',
    routes: {
      start: 'monitor_eventsource',
      stop: 'stop_eventsource_monitor',
      messages: 'list_eventsource_messages',
    },
  },
  {
    name: 'wait_for_network',
    field: 'phase',
    description:
      'Wait for a matching request or its response (including failures) across attached targets. Only response accepts includeBody and maxBodyLength. Set newOnly before triggering the event.',
    routes: {request: 'wait_for_request', response: 'wait_for_response'},
  },
];

type InputSchema = McpTool['inputSchema'];

interface Branch {
  tool: ToolDefinition;
  input: zod.AnyZodObject;
}

// The SDK exposes a flat Zod shape. A client applying all its defaults would
// inject e.g. clear=false into a read-only messages call. Keep shared defaults
// at the root, and publish branch-only defaults and requirements in draft-07
// conditionals. Clients ignoring conditionals still see all types and enums.
function describeBranches(
  input: InputSchema,
  field: string,
  branches: Map<string, Branch>,
): InputSchema {
  const properties = {...input.properties};
  const defaults = new Map<string, unknown>();
  for (const [key, definition] of Object.entries(properties)) {
    if (
      key === field ||
      !definition ||
      typeof definition !== 'object' ||
      !('default' in definition)
    )
      continue;
    if ([...branches.values()].every(({tool}) => key in tool.schema)) continue;
    const {default: value, ...rest} = definition;
    defaults.set(key, value);
    properties[key] = rest;
  }

  const cases = new Map<
    string,
    {actions: string[]; rules: Record<string, unknown>}
  >();
  for (const [action, {tool}] of branches) {
    const selected: Record<string, unknown> = {};
    const required: string[] = [];
    for (const key of Object.keys(properties)) {
      if (key === field) continue;
      const validator = tool.schema[key];
      if (!validator) selected[key] = false;
      else if (defaults.has(key)) selected[key] = {default: defaults.get(key)};
      else if (!validator.isOptional() && !input.required?.includes(key)) {
        // Also declare the key beside required for strict draft-07 clients.
        // Its type and enum stay on the shared parent schema.
        selected[key] = true;
        required.push(key);
      }
    }
    const branch: Record<string, unknown> = {};
    if (Object.keys(selected).length) branch.properties = selected;
    if (required.length) branch.required = required;
    const signature = JSON.stringify(branch);
    const existing = cases.get(signature);
    if (existing) existing.actions.push(action);
    else cases.set(signature, {actions: [action], rules: branch});
  }
  // The discriminator enum is closed, so the most common rules can be
  // shared by the final else (for example WebSocket stop and connections).
  const alternatives = [...cases.values()].sort(
    (a, b) => a.actions.length - b.actions.length,
  );
  const fallback = alternatives.pop();
  let conditions = fallback?.rules ?? {};
  for (const {actions, rules} of alternatives.reverse()) {
    conditions = {
      if: {properties: {[field]: {enum: actions}}},
      then: rules,
      else: conditions,
    };
  }
  return {...input, properties, ...conditions};
}

export interface CatalogEntry
  extends Pick<
    ToolDefinition,
    'name' | 'description' | 'annotations' | 'schema'
  > {
  describeInput?: (input: InputSchema) => InputSchema;
  meta?: Record<string, unknown>;
  resolve(params: Record<string, unknown>): {
    tool: ToolDefinition;
    params: Record<string, unknown>;
  };
}

// Resolve authored references from the same routes used for dispatch.
// Build the full map before processing descriptions that refer to other groups.
const references = new Map<string, {name: string; selector: string}>();
for (const {name, field, routes} of groups) {
  for (const [action, original] of Object.entries(routes)) {
    references.set(original, {name, selector: `${field}="${action}"`});
  }
}

export function toolReference(name: string, args?: string): string {
  const route = references.get(name);
  if (!route) return args ? `${name}(${args})` : name;
  return `${route.name}(${route.selector}${args ? ', ' + args : ''})`;
}

export function createCatalog(tools: ToolDefinition[]) {
  const remaining = new Map(tools.map(tool => [tool.name, tool]));
  if (remaining.size !== tools.length) {
    throw new Error('Duplicate tool name in catalog');
  }
  const entries: CatalogEntry[] = [];

  for (const group of groups) {
    const {name, field, routes, description} = group;
    const actions = Object.keys(routes) as [string, ...string[]];
    const schema: zod.ZodRawShape = {[field]: zod.enum(actions)};
    const branches = new Map<string, Branch>();
    const hints: Record<string, boolean> = {};
    for (const [action, original] of Object.entries(routes)) {
      const tool = remaining.get(original);
      if (!tool || field in tool.schema) {
        throw new Error(`Invalid or duplicate route ${name} -> ${original}`);
      }
      remaining.delete(original);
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
        const input = required ? validator : validator.optional();
        // Rewrite tool references in authored help only, never in captured data.
        const help = validator.description?.replace(/\b\w+_\w+\b/g, old =>
          toolReference(old),
        );
        schema[key] =
          help && help !== validator.description ? input.describe(help) : input;
      }
    }

    const readOnlyHint = Object.values(hints).every(Boolean);
    const mixed = !readOnlyHint && Object.values(hints).some(Boolean);
    entries.push({
      name,
      description,
      schema,
      describeInput: input => describeBranches(input, field, branches),
      annotations: {category, readOnlyHint},
      meta: mixed ? {'js-reverse-mcp/readOnlyHints': hints} : undefined,
      resolve(params) {
        const {[field]: action, ...args} = params;
        const branch = typeof action === 'string' && branches.get(action);
        if (!branch) throw new Error(`Invalid ${field} for ${name}`);
        const result = branch.input.safeParse(args);
        if (!result.success) {
          throw new Error(
            `Invalid arguments for ${toolReference(branch.tool.name)}: ${result.error.message}`,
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
  const byName = new Map(entries.map(entry => [entry.name, entry]));
  const describe = (tool: McpTool): McpTool => {
    const describeInput = byName.get(tool.name)?.describeInput;
    return describeInput
      ? {...tool, inputSchema: describeInput(tool.inputSchema)}
      : tool;
  };
  return {entries, describe};
}
