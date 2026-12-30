# 97 个入口逐项核对表

[返回方案](README.md) · [原始接口快照（已脱敏）](baseline.json) · [拟议映射](mapping.json)

表格以保留分支的 97 个入口为准。编号沿用当时的 `tools/list` 顺序，按源码文件分组。点击名称可打开固定提交中的定义。标记“原名”的 71 项继续独立登记，主线缺少的两项在依赖栏单独注明。

参数栏中 `!` 为必填，`=` 后是接口声明的默认值，其余为可选。`—` 表示无参数。对象子字段、枚举、取值范围和类型见接口快照的 `inputSchema`。同名字段按动作分开统计。依赖栏列出影响替代判断的关键状态，通用上下文、工具互斥锁及响应格式化见主方案。

## `src/main.ts`

| 编号 | 入口 | 功能或输出 | 参数 | 关键依赖与限制 | 拟议去向 |
|---:|---|---|---|---|---|
| 96 | [`switch_browser`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/main.ts#L319) | 切换浏览器并返回页面清单 | `browser_url!` | 直接注册，替换浏览器上下文 | 原名 |
| 97 | [`launch_debug_browser`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/main.ts#L352) | 启动并切换调试浏览器 | `exe_path!` `port!` `kill_pid` `extra_args` | 直接注册，涉及系统进程及浏览器上下文 | 原名 |

## `src/tools/advanced.ts`

| 编号 | 入口 | 功能或输出 | 参数 | 关键依赖与限制 | 拟议去向 |
|---:|---|---|---|---|---|
| 5 | [`beautify_script`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/advanced.ts#L25) | 格式化脚本文本 | `scriptId` `code` `indentSize=2` `maxLineLength=80` | 脚本索引或内联代码，至少一项 | 原名 |

## `src/tools/api.ts`

| 编号 | 入口 | 功能或输出 | 参数 | 关键依赖与限制 | 拟议去向 |
|---:|---|---|---|---|---|
| 66 | [`save_token`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/api.ts#L39) | 保存凭据登记 | `name!` `token!` `type="bearer"` `metadata` `setActive=false` | 进程级状态 | 原名 |
| 48 | [`list_tokens`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/api.ts#L106) | 列出凭据登记摘要 | — | 进程级状态 | 原名 |
| 70 | [`set_active_token`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/api.ts#L155) | 切换凭据登记 | `name!` | 进程级状态 | 原名 |
| 16 | [`delete_token`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/api.ts#L187) | 删除凭据登记 | `name!` | 进程级状态 | 原名 |
| 3 | [`api_request`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/api.ts#L219) | 执行页面请求并返回摘要 | `url!` `method="POST"` `headers` `body` `jsonBody` `tokenName` `tokenHeader="x-auth-token"` `includeTokenInBody=false` `maxResponseLength=2000` `connectProtocol=false` | 当前页、进程级凭据状态 | 原名 |
| 27 | [`extract_page_token`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/api.ts#L479) | 页面凭据相关操作 | `saveName` `setActive=false` | 当前页、进程级状态，主线未注册 | 原名 |
| 29 | [`firebase_login`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/api.ts#L630) | 特定平台登录 | `email!` `password!` `apiKey="[REDACTED]"` `saveName!` `setActive=true` | 进程级状态，主线未注册 | 原名 |

## `src/tools/console.ts`

| 编号 | 入口 | 功能或输出 | 参数 | 关键依赖与限制 | 拟议去向 |
|---:|---|---|---|---|---|
| 40 | [`list_console_messages`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/console.ts#L45) | 分页读取日志摘要 | `pageSize` `pageIdx` `types` `includePreservedMessages=false` | 所选页日志缓存，输出 msgid | `console_messages` · `action=list` |
| 30 | [`get_console_message`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/console.ts#L94) | 读取单条日志详情 | `msgid!` | 所选页日志缓存 msgid | `console_messages` · `action=get` |

## `src/tools/coverage.ts`

| 编号 | 入口 | 功能或输出 | 参数 | 关键依赖与限制 | 拟议去向 |
|---:|---|---|---|---|---|
| 78 | [`start_js_coverage`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/coverage.ts#L26) | 启动脚本覆盖率 | `resetOnNavigation=false` `reportAnonymousScripts=true` `includeRawScriptCoverage=false` | 分析器会话和文档内状态 | `js_coverage` · `action=start` |
| 85 | [`stop_js_coverage`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/coverage.ts#L144) | 停止并生成覆盖率报告 | `minCoverage` `sortBy="coverage"` | 分析器、文档内状态、脚本索引 | `js_coverage` · `action=stop` |

## `src/tools/crypto.ts`

| 编号 | 入口 | 功能或输出 | 参数 | 关键依赖与限制 | 拟议去向 |
|---:|---|---|---|---|---|
| 18 | [`detect_encryption`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/crypto.ts#L24) | 识别页面组件特征 | `scope="page"` `deep=false` `keywords` `maxResults=30` | 当前页或脚本索引 | 原名 |
| 2 | [`analyze_encoded_string`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/crypto.ts#L513) | 识别字符串编码 | `input!` `tryDecode=true` | 当前页 | 原名 |
| 36 | [`hook_crypto_functions`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/crypto.ts#L723) | 页面函数观测 | `libraries=["all"]` | 文档内状态 | 原名 |

## `src/tools/debugger.ts`

| 编号 | 入口 | 功能或输出 | 参数 | 关键依赖与限制 | 拟议去向 |
|---:|---|---|---|---|---|
| 47 | [`list_scripts`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/debugger.ts#L26) | 列出已登记脚本 | `filter` | 脚本索引，输出 scriptId | 原名 |
| 34 | [`get_script_source`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/debugger.ts#L86) | 读取源码区间 | `scriptId!` `startLine` `endLine` `offset` `length=1000` | 脚本索引 scriptId | 原名 |
| 28 | [`find_in_script`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/debugger.ts#L210) | 定位单份脚本文本 | `scriptId!` `query!` `contextChars=100` `occurrence=1` `caseSensitive=true` | 脚本索引 scriptId | 原名 |
| 67 | [`search_in_sources`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/debugger.ts#L347) | 跨脚本查找文本 | `query!` `caseSensitive=false` `isRegex=false` `maxResults=30` `maxLineLength=150` `excludeMinified=true` `urlFilter` | 调试会话、脚本索引 | 原名 |
| 71 | [`set_breakpoint`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/debugger.ts#L528) | 设置源码位置断点 | `url!` `lineNumber!` `columnNumber=0` `condition` `isRegex=false` | 调试会话，返回 breakpointId | 原名 |
| 60 | [`remove_breakpoint`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/debugger.ts#L621) | 删除脚本断点 | `breakpointId!` | 调试会话 breakpointId | 原名 |
| 39 | [`list_breakpoints`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/debugger.ts#L665) | 列出脚本断点 | — | 调试会话 | 原名 |
| 32 | [`get_paused_info`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/debugger.ts#L715) | 读取暂停原因和栈帧 | `includeScopes=true` `maxScopeDepth=2` | 暂停状态、脚本索引 | 原名 |
| 65 | [`resume`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/debugger.ts#L839) | 继续执行 | — | 已暂停的调试会话 | `debug_control` · `action=resume` |
| 59 | [`pause`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/debugger.ts#L878) | 暂停执行 | — | 调试会话 | `debug_control` · `action=pause` |
| 81 | [`step_over`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/debugger.ts#L919) | 单步跳过 | — | 已暂停的调试会话 | `debug_control` · `action=step_over` |
| 79 | [`step_into`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/debugger.ts#L960) | 单步进入 | — | 已暂停的调试会话 | `debug_control` · `action=step_into` |
| 80 | [`step_out`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/debugger.ts#L1001) | 单步跳出 | — | 已暂停的调试会话 | `debug_control` · `action=step_out` |
| 21 | [`evaluate_on_callframe`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/debugger.ts#L1042) | 在暂停帧求值 | `expression!` `frameIndex=0` | 暂停状态、调用帧索引 | 原名 |
| 72 | [`set_breakpoint_on_text`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/debugger.ts#L1135) | 按文本定位断点 | `text!` `urlFilter` `occurrence=1` `condition` | 脚本索引、调试会话 | 原名 |
| 37 | [`hook_function`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/debugger.ts#L1290) | 登记函数观测 | `target!` `logArgs=true` `logResult=true` `logStack=false` `hookId` | 文档内状态 | 原名 |
| 91 | [`unhook_function`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/debugger.ts#L1474) | 移除函数观测项 | `hookId!` | 文档内状态 | 原名 |
| 43 | [`list_hooks`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/debugger.ts#L1531) | 列出函数观测项 | — | 文档内状态 | 原名 |
| 38 | [`inspect_object`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/debugger.ts#L1578) | 查看对象摘要 | `expression!` `depth=2` `showMethods=true` `showPrototype=true` | 当前页 | 原名 |
| 35 | [`get_storage`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/debugger.ts#L1721) | 查看页面存储 | `type="all"` `filter` | 当前页及浏览器会话 | 原名 |
| 9 | [`break_on_xhr`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/debugger.ts#L1857) | 设置请求断点 | `url!` | 调试会话 | 原名 |
| 63 | [`remove_xhr_breakpoint`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/debugger.ts#L1906) | 移除请求断点 | `url!` | 调试会话 | 原名 |
| 52 | [`monitor_events`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/debugger.ts#L1949) | 登记 DOM 事件监听 | `selector="window"` `events` `monitorId` | 文档内状态 | 原名 |
| 86 | [`stop_monitor`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/debugger.ts#L2084) | 停止 DOM 事件监听 | `monitorId!` | 文档内事件监听表 | 原名 |
| 90 | [`trace_function`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/debugger.ts#L2140) | 函数跟踪状态管理 | `functionName!` `urlFilter` `logArgs=true` `logThis=false` `pause=false` `traceId` | 调试会话、脚本索引 | 原名 |

## `src/tools/deobfuscation.ts`

| 编号 | 入口 | 功能或输出 | 参数 | 关键依赖与限制 | 拟议去向 |
|---:|---|---|---|---|---|
| 17 | [`deobfuscate`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/deobfuscation.ts#L51) | 转换 JavaScript 源文本 | `scriptId` `code` `renameVariables=true` `foldConstants=true` `removeDeadCode=true` `simplifyStrings=true` `aggressive=false` `preserveShortNames=true` `maxOutputLength=20000` | 脚本索引或内联代码、Babel | 原名 |

## `src/tools/dom.ts`

| 编号 | 入口 | 功能或输出 | 参数 | 关键依赖与限制 | 拟议去向 |
|---:|---|---|---|---|---|
| 8 | [`break_on_subtree_modified`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/dom.ts#L25) | 设置子树变化断点 | `selector!` | 调试会话、DOM 节点 | `dom_breakpoint` · `action=subtree-modified` |
| 6 | [`break_on_attribute_modified`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/dom.ts#L105) | 设置属性变化断点 | `selector!` | 调试会话、DOM 节点 | `dom_breakpoint` · `action=attribute-modified` |
| 7 | [`break_on_node_removed`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/dom.ts#L179) | 设置节点删除断点 | `selector!` | 调试会话、DOM 节点 | `dom_breakpoint` · `action=node-removed` |
| 61 | [`remove_dom_breakpoint`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/dom.ts#L246) | 移除 DOM 断点 | `selector!` `type!` | 节点选择器和断点类型 | `dom_breakpoint` · `action=remove` |
| 54 | [`monitor_form_submit`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/dom.ts#L310) | 表单监控状态管理 | `selector="form"` `preventDefault=false` `monitorId="form_monitor"` | 文档内表单监听表 | 原名 |
| 83 | [`stop_form_monitor`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/dom.ts#L467) | 停止表单监听 | `monitorId="form_monitor"` | 文档内表单监听表 | 原名 |
| 55 | [`monitor_input_changes`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/dom.ts#L536) | 输入监控状态管理 | `selector="input, textarea"` `monitorId="input_monitor"` `logKeystrokes=false` | 文档内输入监听表 | 原名 |
| 84 | [`stop_input_monitor`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/dom.ts#L719) | 停止输入监听 | `monitorId="input_monitor"` | 文档内输入监听表 | 原名 |

## `src/tools/globals.ts`

| 编号 | 入口 | 功能或输出 | 参数 | 关键依赖与限制 | 拟议去向 |
|---:|---|---|---|---|---|
| 42 | [`list_globals`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/globals.ts#L24) | 列出全局变量摘要 | `filter` `includeBuiltins=false` `maxDepth=1` `showFunctions=true` | 当前页 | 原名 |
| 95 | [`watch_global`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/globals.ts#L286) | 登记全局变量观察项 | `variableName!` `watchId` `logStack=true` | 文档内状态 | 原名 |
| 92 | [`unwatch_global`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/globals.ts#L441) | 移除全局变量观察项 | `watchId!` | 文档内状态 | 原名 |
| 49 | [`list_watchers`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/globals.ts#L510) | 列出全局变量观察项 | — | 文档内状态 | 原名 |
| 77 | [`snapshot_globals`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/globals.ts#L565) | 记录全局变量快照 | `snapshotId="default"` | 当前文档 snapshotId | `global_snapshot` · `action=create` |
| 19 | [`diff_globals`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/globals.ts#L671) | 比较全局变量变化 | `snapshotId="default"` `showUnchanged=false` | 当前文档 snapshotId | `global_snapshot` · `action=diff` |

## `src/tools/network.ts`

| 编号 | 入口 | 功能或输出 | 参数 | 关键依赖与限制 | 拟议去向 |
|---:|---|---|---|---|---|
| 44 | [`list_network_requests`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/network.ts#L35) | 列出页面网络请求 | `pageSize` `pageIdx` `resourceTypes` `includePreservedRequests=false` | 页面采集器，输出 reqid | 原名 |

## `src/tools/network/batch-replay.ts`

| 编号 | 入口 | 功能或输出 | 参数 | 关键依赖与限制 | 拟议去向 |
|---:|---|---|---|---|---|
| 4 | [`batch_replay`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/network/batch-replay.ts#L55) | 批量请求报告 | `requestIds` `harFile` `urlPattern` `isRegex=false` `methods` `setHeaders` `limit=20` `delayMs=0` `maxResponseLength=500` | 请求库或 HAR 文件，来源互斥 | 原名 |

## `src/tools/network/capture.ts`

| 编号 | 入口 | 功能或输出 | 参数 | 关键依赖与限制 | 拟议去向 |
|---:|---|---|---|---|---|
| 68 | [`search_network`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/network/capture.ts#L45) | 查询已采集请求 | `urlPattern` `isRegex=false` `method` `status` `resourceType` `bodyContains` `includeBodies=false` `maxBodyLength=2000` `includeInitiator=false` `maxFrames=5` `limit=50` | 请求库，输出 requestId | 原名 |
| 33 | [`get_response_body`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/network/capture.ts#L182) | 读取响应正文 | `requestId!` `maxLength=20000` | 请求库 requestId、原会话 | 原名 |
| 23 | [`export_har`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/network/capture.ts#L234) | 导出 HAR | `urlPattern` `isRegex=false` `includeBodies=true` `filePath` `limit=1000` | 请求库，可选文件输出 | 原名 |

## `src/tools/network/conditions.ts`

| 编号 | 入口 | 功能或输出 | 参数 | 关键依赖与限制 | 拟议去向 |
|---:|---|---|---|---|---|
| 76 | [`set_network_conditions`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/network/conditions.ts#L57) | 设置网络模拟条件 | `preset` `offline` `latency` `downloadThroughput` `uploadThroughput` `userAgent` | 网络会话，显式字段覆盖预设 | `network_conditions` · `action=set` |
| 75 | [`set_extra_headers`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/network/conditions.ts#L137) | 设置额外请求头 | `headers!` | 当前网络会话 | 原名 |
| 12 | [`clear_network_conditions`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/network/conditions.ts#L174) | 复原网络条件 | — | 网络会话，连带清除额外头与 UA 覆盖 | `network_conditions` · `action=clear` |
| 73 | [`set_cache_disabled`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/network/conditions.ts#L209) | 设置缓存开关 | `disabled!` | 当前网络会话 | 原名 |
| 10 | [`clear_browser_cache`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/network/conditions.ts#L242) | 清空浏览器缓存 | — | 浏览器网络会话 | 原名 |

## `src/tools/network/cookies.ts`

| 编号 | 入口 | 功能或输出 | 参数 | 关键依赖与限制 | 拟议去向 |
|---:|---|---|---|---|---|
| 31 | [`get_cookies`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/network/cookies.ts#L12) | 读取 Cookie 列表 | `urls` `nameContains` | 浏览器网络会话 | 原名 |
| 74 | [`set_cookie`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/network/cookies.ts#L67) | 写入 Cookie | `name!` `value!` `url` `domain` `path` `secure` `httpOnly` `sameSite` `expires` | 网络会话，URL 或域名至少一项 | 原名 |
| 15 | [`delete_cookie`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/network/cookies.ts#L129) | 按范围删除 Cookie | `name!` `url` `domain` `path` | 网络会话 | 原名 |
| 11 | [`clear_cookies`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/network/cookies.ts#L164) | 清空 Cookie | — | 浏览器网络会话 | 原名 |

## `src/tools/network/decode.ts`

| 编号 | 入口 | 功能或输出 | 参数 | 关键依赖与限制 | 拟议去向 |
|---:|---|---|---|---|---|
| 14 | [`decode_response`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/network/decode.ts#L37) | 解析已采集响应 | `requestId!` `as="auto"` `maxDepth=3` | 请求库 requestId | 原名 |

## `src/tools/network/eventsource.ts`

| 编号 | 入口 | 功能或输出 | 参数 | 关键依赖与限制 | 拟议去向 |
|---:|---|---|---|---|---|
| 53 | [`monitor_eventsource`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/network/eventsource.ts#L11) | 启动事件流记录 | `clear=false` | SSE 记录开关，可清缓存 | `eventsource` · `action=start` |
| 82 | [`stop_eventsource_monitor`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/network/eventsource.ts#L41) | 停止事件流记录 | — | 保留 SSE 消息缓存 | `eventsource` · `action=stop` |
| 41 | [`list_eventsource_messages`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/network/eventsource.ts#L57) | 读取事件流消息 | `urlPattern` `isRegex=false` `contains` `maxDataLength=2000` `limit=100` | SSE 消息缓存 | `eventsource` · `action=messages` |

## `src/tools/network/replay.ts`

| 编号 | 入口 | 功能或输出 | 参数 | 关键依赖与限制 | 拟议去向 |
|---:|---|---|---|---|---|
| 64 | [`replay_request`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/network/replay.ts#L12) | 单条请求报告 | `requestId!` `overrideUrl` `overrideMethod` `setHeaders` `overrideBody` `maxResponseLength=5000` | 请求库 requestId、当前页 | 原名 |

## `src/tools/network/rules.ts`

| 编号 | 入口 | 功能或输出 | 参数 | 关键依赖与限制 | 拟议去向 |
|---:|---|---|---|---|---|
| 1 | [`add_network_rule`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/network/rules.ts#L17) | 登记网络规则并返回标识 | `urlPattern!` `isRegex=false` `action!` `stage` `methods` `resourceTypes` `requestHeaderContains` `requestBodyContains` `responseHeaderContains` `setUrl` `setMethod` `setHeaders` `removeHeaders` `setRequestBody` `responseStatus` `responseHeaders` `responseBody` `responseBodyBase64` `responseBodyFile` `delayMs=0` `failReason` `ruleId` | 规则表，可选文件输入 | 原名 |
| 45 | [`list_network_rules`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/network/rules.ts#L231) | 列出网络规则及统计 | — | 规则表 | 原名 |
| 62 | [`remove_network_rule`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/network/rules.ts#L265) | 删除网络规则 | `ruleId` `all=false` | 规则表，单项或全部 | 原名 |

## `src/tools/network/wait.ts`

| 编号 | 入口 | 功能或输出 | 参数 | 关键依赖与限制 | 拟议去向 |
|---:|---|---|---|---|---|
| 93 | [`wait_for_request`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/network/wait.ts#L46) | 等待匹配请求 | `urlPattern` `isRegex=false` `method` `resourceType` `timeout=30000` `newOnly=false` | 请求库、异步等待器 | `wait_for_network` · `phase=request` |
| 94 | [`wait_for_response`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/network/wait.ts#L85) | 等待响应或失败 | `urlPattern` `isRegex=false` `method` `resourceType` `timeout=30000` `newOnly=false` `includeBody=false` `maxBodyLength=2000` | 请求库、异步等待器 | `wait_for_network` · `phase=response` |

## `src/tools/network/websocket.ts`

| 编号 | 入口 | 功能或输出 | 参数 | 关键依赖与限制 | 拟议去向 |
|---:|---|---|---|---|---|
| 56 | [`monitor_websocket`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/network/websocket.ts#L11) | 启动 WebSocket 记录 | `clear=false` | 连接表与帧缓存，可清历史 | `websocket` · `action=start` |
| 87 | [`stop_websocket_monitor`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/network/websocket.ts#L43) | 停止 WebSocket 记录 | — | 保留已采集帧 | `websocket` · `action=stop` |
| 50 | [`list_websocket_connections`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/network/websocket.ts#L59) | 列出连接和收发统计 | — | WebSocket 连接表 | `websocket` · `action=connections` |
| 51 | [`list_websocket_messages`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/network/websocket.ts#L91) | 筛选并显示消息 | `connectionId` `direction` `urlPattern` `isRegex=false` `contains` `maxPayloadLength=2000` `limit=100` | WebSocket 帧缓存 | `websocket` · `action=messages` |

## `src/tools/pages.ts`

| 编号 | 入口 | 功能或输出 | 参数 | 关键依赖与限制 | 拟议去向 |
|---:|---|---|---|---|---|
| 46 | [`list_pages`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/pages.ts#L12) | 列出页面和选中项 | — | 浏览器页面快照，输出 pageIdx | 原名 |
| 69 | [`select_page`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/pages.ts#L25) | 切换当前页 | `pageIdx!` | 页面快照 pageIdx，会话重绑 | 原名 |
| 58 | [`new_page`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/pages.ts#L47) | 新建并选择页面 | `url!` `timeout` | 浏览器、页面快照 | 原名 |
| 57 | [`navigate_page`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/pages.ts#L71) | 导航或刷新当前页 | `type` `url` `ignoreCache` `timeout` | 当前页，URL 模式需地址 | 原名 |

## `src/tools/protobuf.ts`

| 编号 | 入口 | 功能或输出 | 参数 | 关键依赖与限制 | 拟议去向 |
|---:|---|---|---|---|---|
| 13 | [`decode_protobuf`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/protobuf.ts#L33) | 解析 Protobuf 内容 | `data` `url` `format="auto"` `maxDepth=3` `method="POST"` `headers` `body` `bodyFormat="json"` `skipBytes=0` | 内联与 URL 两种来源互斥 | 原名 |
| 20 | [`encode_protobuf`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/protobuf.ts#L256) | 生成 Protobuf 编码结果 | `fields!` | 本地编解码模块 | 原名 |

## `src/tools/scraping.ts`

| 编号 | 入口 | 功能或输出 | 参数 | 关键依赖与限制 | 拟议去向 |
|---:|---|---|---|---|---|
| 24 | [`extract`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/scraping.ts#L31) | 提取页面内容 | `type="auto"` `selector` `attribute` `returnHtml=false` `limit` `fields` `containerSelector` `urlPattern` `includeText=true` `tableIndex=0` `hasHeader=true` `headingLevel="h1,h2,h3,h4,h5,h6"` `includeSubheadings=true` `clickSelector` `waitForSelector` `waitMs=0` | 当前页，模式决定可用字段 | 原名 |
| 25 | [`extract_form_data`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/scraping.ts#L488) | 读取表单结构 | `formSelector="form"` `formIndex` `maskPasswords=true` | 当前页，保留默认遮罩 | 原名 |
| 26 | [`extract_metadata`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/scraping.ts#L620) | 读取页面元数据 | — | 当前页 | 原名 |

## `src/tools/screenshot.ts`

| 编号 | 入口 | 功能或输出 | 参数 | 关键依赖与限制 | 拟议去向 |
|---:|---|---|---|---|---|
| 88 | [`take_screenshot`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/screenshot.ts#L13) | 生成图片或文件路径 | `format="png"` `quality` `uid` `fullPage` `filePath` | 页面或节点，uid 与 fullPage 互斥 | 原名 |

## `src/tools/script.ts`

| 编号 | 入口 | 功能或输出 | 参数 | 关键依赖与限制 | 拟议去向 |
|---:|---|---|---|---|---|
| 22 | [`evaluate_script`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/script.ts#L13) | 执行页面表达式并返回结果 | `function!` `args` | 当前页，可选同帧快照节点 | 原名 |

## `src/tools/snapshot.ts`

| 编号 | 入口 | 功能或输出 | 参数 | 关键依赖与限制 | 拟议去向 |
|---:|---|---|---|---|---|
| 89 | [`take_snapshot`](https://github.com/1600822305/js-reverse-mcp/blob/1b984f4f78531365a02d9e417ef348dc6cd30bd5/src/tools/snapshot.ts#L12) | 生成无障碍树文本或文件 | `verbose` `filePath` | 当前页，更新节点 uid | 原名 |
