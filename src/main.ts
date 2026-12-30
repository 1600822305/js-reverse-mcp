/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import './polyfill.js';

import {execFile, spawn} from 'node:child_process';

import type {Channel} from './browser.js';
import {
  ensureBrowserConnected,
  ensureBrowserLaunched,
  isBrowserConnected,
  hasEverConnected,
  onBrowserDisconnected,
  reconnectBrowser,
  retargetBrowser,
} from './browser.js';
import {parseArguments} from './cli.js';
import {features} from './features.js';
import {loadIssueDescriptions} from './issue-descriptions.js';
import {logger, saveLogsToFile} from './logger.js';
import {McpContext} from './McpContext.js';
import {McpResponse} from './McpResponse.js';
import {Mutex} from './Mutex.js';
import {
  McpServer,
  StdioServerTransport,
  type CallToolResult,
  type JSONRPCMessage,
  SetLevelRequestSchema,
  zod,
} from './third_party/index.js';
import * as advancedTools from './tools/advanced.js';
import * as apiTools from './tools/api.js';
import {createCatalog, type CatalogEntry} from './tools/catalog.js';
import {ToolCategory} from './tools/categories.js';
import * as consoleTools from './tools/console.js';
import * as coverageTools from './tools/coverage.js';
import * as cryptoTools from './tools/crypto.js';
import * as debuggerTools from './tools/debugger.js';
import * as deobfuscationTools from './tools/deobfuscation.js';
import * as domTools from './tools/dom.js';
import * as globalsTools from './tools/globals.js';
import * as networkBatchReplayTools from './tools/network/batch-replay.js';
import * as networkCaptureTools from './tools/network/capture.js';
import * as networkConditionsTools from './tools/network/conditions.js';
import * as networkCookieTools from './tools/network/cookies.js';
import * as networkDecodeTools from './tools/network/decode.js';
import * as networkEventSourceTools from './tools/network/eventsource.js';
import * as networkReplayTools from './tools/network/replay.js';
import * as networkRuleTools from './tools/network/rules.js';
import * as networkWaitTools from './tools/network/wait.js';
import * as networkWebsocketTools from './tools/network/websocket.js';
import * as networkTools from './tools/network.js';
import * as pagesTools from './tools/pages.js';
import * as protobufTools from './tools/protobuf.js';
import * as scrapingTools from './tools/scraping.js';
import * as screenshotTools from './tools/screenshot.js';
import * as scriptTools from './tools/script.js';
import * as snapshotTools from './tools/snapshot.js';
import type {ToolDefinition} from './tools/ToolDefinition.js';

// If moved update release-please config
// x-release-please-start-version
const VERSION = '0.10.2';
// x-release-please-end

export const args = parseArguments(VERSION);

const logFile = args.logFile ? saveLogsToFile(args.logFile) : undefined;

// Prevent process crashes from unhandled errors
process.on('unhandledRejection', reason => {
  logger(`Unhandled rejection: ${reason}`);
});
process.on('uncaughtException', err => {
  logger(`Uncaught exception: ${err.message}`);
});

logger(`Starting Chrome DevTools MCP Server v${VERSION}`);
const server = new McpServer(
  {
    name: 'chrome_devtools',
    title: 'Chrome DevTools MCP server',
    version: VERSION,
  },
  {capabilities: {logging: {}}},
);
server.server.setRequestHandler(SetLevelRequestSchema, () => {
  return {};
});

let context: McpContext;
let browserDisconnected = false;

onBrowserDisconnected(() => {
  logger('Browser disconnected callback triggered');
  browserDisconnected = true;
  if (context) {
    void context.dispose();
  }
});

async function getContext(): Promise<McpContext> {
  const extraArgs: string[] = (args.chromeArg ?? []).map(String);
  if (args.proxyServer) {
    extraArgs.push(`--proxy-server=${args.proxyServer}`);
  }
  const devtools = args.experimentalDevtools ?? false;

  // If browser was previously connected but now disconnected, try to reconnect
  if (hasEverConnected() && (browserDisconnected || !isBrowserConnected())) {
    logger('Browser not connected, attempting reconnect...');
    const reconnected = await reconnectBrowser();
    if (!reconnected) {
      throw new Error(
        'Browser is disconnected and reconnection failed. Please ensure the browser is running with --remote-debugging-port=9222 and try again.',
      );
    }
    browserDisconnected = false;
    await context?.dispose();
    // Force new context creation
    context = await McpContext.from(reconnected, logger, {
      experimentalDevToolsDebugging: devtools,
      experimentalIncludeAllPages: args.experimentalIncludeAllPages,
    });
    return context;
  }

  const browser =
    args.browserUrl || args.wsEndpoint
      ? await ensureBrowserConnected({
          browserURL: args.browserUrl,
          wsEndpoint: args.wsEndpoint,
          wsHeaders: args.wsHeaders,
          devtools,
        })
      : await ensureBrowserLaunched({
          headless: args.headless,
          executablePath: args.executablePath,
          channel: args.channel as Channel,
          isolated: args.isolated,
          logFile,
          viewport: args.viewport,
          args: extraArgs,
          acceptInsecureCerts: args.acceptInsecureCerts,
          devtools,
        });

  if (context?.browser !== browser) {
    await context?.dispose();
    context = await McpContext.from(browser, logger, {
      experimentalDevToolsDebugging: devtools,
      experimentalIncludeAllPages: args.experimentalIncludeAllPages,
    });
  }
  return context;
}

const logDisclaimers = () => {
  console.error(
    `chrome-devtools-mcp exposes content of the browser instance to the MCP clients allowing them to inspect,
debug, and modify any data in the browser or DevTools.
Avoid sharing sensitive or personal information that you do not want to share with MCP clients.`,
  );
};

const toolMutex = new Mutex();

function registerTool(entry: CatalogEntry): void {
  if (
    entry.annotations.category === ToolCategory.NETWORK &&
    args.categoryNetwork === false
  ) {
    return;
  }
  const registered = server.registerTool(
    entry.name,
    {
      description: entry.description,
      inputSchema: entry.schema,
      annotations: entry.annotations,
      _meta: entry.meta,
    },
    async (input): Promise<CallToolResult> => {
      const {tool, params} = entry.resolve(input);
      const guard = await toolMutex.acquire();
      let released = false;
      try {
        logger(`${tool.name} request: ${JSON.stringify(params, null, '  ')}`);
        const context = await getContext();
        logger(`${tool.name} context: resolved`);
        await context.detectOpenDevToolsWindows();
        const response = new McpResponse(catalog.reference);
        const pending = tool.handler(
          {
            params,
          },
          response,
          context,
        );
        // Both wait handlers register their waiter synchronously before yielding.
        // Let a subsequent action trigger it while keeping all mutations serialized.
        if (
          tool.name === networkWaitTools.waitForRequest.name ||
          tool.name === networkWaitTools.waitForResponse.name
        ) {
          guard.dispose();
          released = true;
        }
        await pending;
        try {
          const content = await response.handle(
            catalog.reference(tool.name),
            context,
          );
          return {
            content,
          };
        } catch (error) {
          const errorText =
            error instanceof Error ? error.message : String(error);

          return {
            content: [
              {
                type: 'text',
                text: errorText,
              },
            ],
            isError: true,
          };
        }
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        logger(`${tool.name} error: ${errMsg}`);
        // Check if this is a connection error - don't crash, return error
        if (!isBrowserConnected() && hasEverConnected()) {
          browserDisconnected = true;
          return {
            content: [
              {
                type: 'text' as const,
                text: `Browser connection lost: ${errMsg}. The connection will auto-reconnect on next tool call.`,
              },
            ],
            isError: true,
          };
        }
        throw err;
      } finally {
        if (!released) guard.dispose();
      }
    },
  );
  // registerTool normally strips unknown fields. Reject them on grouped
  // calls before dispatch, leaving the original SDK behavior intact elsewhere.
  if (entry.describeInput && registered.inputSchema) {
    registered.inputSchema = registered.inputSchema.strict();
  }
}

const tools = [
  ...Object.values(advancedTools),
  ...Object.values(apiTools),
  ...Object.values(consoleTools),
  ...Object.values(coverageTools),
  ...Object.values(cryptoTools),
  ...Object.values(debuggerTools),
  ...Object.values(deobfuscationTools),
  ...Object.values(domTools),
  ...Object.values(globalsTools),
  ...Object.values(networkTools),
  ...Object.values(networkBatchReplayTools),
  ...Object.values(networkCaptureTools),
  ...Object.values(networkConditionsTools),
  ...Object.values(networkCookieTools),
  ...Object.values(networkDecodeTools),
  ...Object.values(networkEventSourceTools),
  ...Object.values(networkReplayTools),
  ...Object.values(networkRuleTools),
  ...Object.values(networkWaitTools),
  ...Object.values(networkWebsocketTools),
  ...Object.values(pagesTools),
  ...Object.values(screenshotTools),
  ...Object.values(scriptTools),
  ...Object.values(snapshotTools),
  ...Object.values(scrapingTools),
  ...Object.values(protobufTools),
] as ToolDefinition[];

const catalog = createCatalog(tools, args.toolCatalog === 'merged');
for (const tool of catalog.entries) {
  registerTool(tool);
}

async function switchToBrowser(url: string): Promise<string> {
  const guard = await toolMutex.acquire();
  try {
    return await switchBrowserLocked(url);
  } finally {
    guard.dispose();
  }
}

async function switchBrowserLocked(url: string): Promise<string> {
  (args as {browserUrl?: string}).browserUrl = url;
  await retargetBrowser({
    browserURL: url,
    devtools: args.experimentalDevtools ?? false,
  });
  if (context) {
    try {
      await context.dispose();
    } catch {
      // stale context is best-effort cleanup
    }
  }
  const fresh = await getContext();
  const pages = await fresh.createPagesSnapshot();
  const listing = pages.map((p, i) => `${i}: ${p.url()}`).join('\n');
  return `Switched browser target to ${url}.\n\nPages:\n${listing || '(no pages open)'}`;
}

server.registerTool(
  'switch_browser',
  {
    description:
      'Switch the MCP server to a different browser debug endpoint at runtime (no session restart needed). Disconnects from the current browser and connects to the given CDP URL, e.g. "http://127.0.0.1:9223".',
    inputSchema: {
      browser_url: zod
        .string()
        .describe(
          'CDP http endpoint of the target browser, e.g. "http://127.0.0.1:9223" or "http://[::1]:9222".',
        ),
    },
  },
  async (params): Promise<CallToolResult> => {
    try {
      return {
        content: [
          {
            type: 'text',
            text: await switchToBrowser(String(params.browser_url)),
          },
        ],
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        content: [{type: 'text' as const, text: `Switch failed: ${msg}`}],
        isError: true,
      };
    }
  },
);

server.registerTool(
  'launch_debug_browser',
  {
    description:
      'Launch a browser executable with a remote debugging port enabled and switch the MCP server to it. Optionally kills a running browser process first (taskkill /T /F on the given PID), which turns that running instance into a debug-enabled one (its profile/cookies are preserved). Use this to make any new browser debuggable without touching session config.',
    inputSchema: {
      exe_path: zod
        .string()
        .describe(
          'Full path to the browser executable, e.g. "C:\\...\\Tabbit Browser.exe".',
        ),
      port: zod
        .number()
        .describe(
          'Remote debugging port to open, e.g. 9223. Must not be in use.',
        ),
      kill_pid: zod
        .number()
        .optional()
        .describe(
          'PID of a running browser process to kill first (taskkill /PID n /T /F kills the whole tree). Omit if the browser is not running.',
        ),
      extra_args: zod
        .array(zod.string())
        .optional()
        .describe('Extra command-line arguments to pass to the browser.'),
    },
  },
  async (params): Promise<CallToolResult> => {
    try {
      const exe = String(params.exe_path);
      const port = Number(params.port);
      if (params.kill_pid !== undefined && params.kill_pid !== null) {
        await new Promise<void>((resolve, reject) => {
          execFile(
            'taskkill.exe',
            ['/PID', String(params.kill_pid), '/T', '/F'],
            err => (err ? reject(err) : resolve()),
          );
        });
      }
      const child = spawn(
        exe,
        [`--remote-debugging-port=${port}`, ...(params.extra_args ?? [])].map(
          String,
        ),
        {detached: true, stdio: 'ignore'},
      );
      child.unref();
      const url = `http://127.0.0.1:${port}`;
      let lastErr: unknown;
      for (let i = 0; i < 30; i++) {
        await new Promise(r => setTimeout(r, 1000));
        try {
          const res = await fetch(`${url}/json/version`);
          if (res.ok) {
            lastErr = undefined;
            break;
          }
        } catch (err) {
          lastErr = err;
        }
      }
      if (lastErr) {
        throw lastErr;
      }
      const text = await switchToBrowser(url);
      return {
        content: [
          {
            type: 'text',
            text: `Launched ${exe} with debug port ${port}.\n\n${text}`,
          },
        ],
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        content: [
          {
            type: 'text' as const,
            text: `launch_debug_browser failed: ${msg}`,
          },
        ],
        isError: true,
      };
    }
  },
);

if (features.issues) {
  await loadIssueDescriptions();
}
// The SDK validates tool arguments asynchronously. Give each incoming
// message its own turn so validation microtasks can enqueue the tool on
// the FIFO mutex in wire order, even when stdin delivers several at once.
// Do not await tool completion here: a later call may satisfy a pending wait.
class OrderedStdioTransport extends StdioServerTransport {
  override send(message: JSONRPCMessage): Promise<void> {
    // Only tools/list has a top-level tools array. Keep the SDK's registry,
    // category filtering, call validation and response payloads untouched.
    if (
      args.toolCatalog === 'merged' &&
      'result' in message &&
      Array.isArray(message.result.tools)
    ) {
      const tools = message.result.tools.map(catalog.describe);
      return super.send({...message, result: {...message.result, tools}});
    }
    return super.send(message);
  }

  override async start(): Promise<void> {
    const dispatch = this.onmessage;
    if (dispatch) {
      this.onmessage = message => {
        setImmediate(dispatch, message);
      };
    }
    await super.start();
  }
}
const transport = new OrderedStdioTransport();
await server.connect(transport);
logger('Chrome DevTools MCP Server connected');
logDisclaimers();
