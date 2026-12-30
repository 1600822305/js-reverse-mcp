# 第二阶段 · 五组动作与旧目录

基于开发分支 `f18e875` 在独立 Edge 中实测。默认 97 项，显式启用 `--tool-catalog=merged` 后为 89 项，实际涵盖 97 种原操作。另 84 个名称和接口保持不变，含两个直接注册的浏览器管理入口。两种目录分别配合 `--no-category-network` 时为 89、81 项。没有改动主线。

## 使用及审批

| 入口 | action 和原名按顺序对应 | 参数规则 |
|---|---|---|
| `debug_control` | `pause`、`resume`、`step_over`、`step_into`、`step_out` 同原名 | 无其他参数 |
| `console_messages` | `list` → `list_console_messages`，`get` → `get_console_message` | list 接受分页、类型、历史选项，get 只接受且必须传 msgid |
| `network_conditions` | `set` → `set_network_conditions`，`clear` → `clear_network_conditions` | set 支持全部六种预设和显式覆盖，clear 无参数，连同额外头和 UA 一起复原 |
| `global_snapshot` | `create` → `snapshot_globals`，`diff` → `diff_globals` | 均可传 snapshotId，只有 diff 可传 showUnchanged |
| `js_coverage` | `start` → `start_js_coverage`，`stop` → `stop_js_coverage` | start 使用采集选项，stop 使用 minCoverage 和 sortBy |

将开关加在 `build/src/index.js` 后，重启并刷新客户端目录。移除开关或设为 `--tool-catalog=legacy` 可回退。两种模式只注册各自可见的名称，不能在后台调用另一套别名。旧名固定走旧处理器。

MCP 的 `readOnlyHint` 是工具级提示。合并目录仅将完全只读的组标为只读。混合组 `global_snapshot` 标为可写，`_meta["js-reverse-mcp/readOnlyHints"]` 提供原动作的提示，create 为 false，diff 为 true。这是客户端可选的元数据，不授予权限。按旧名或只依赖整组提示审批的客户端应沿用默认目录，不能把对查询的批准转给整组。未变更任何客户端的审批配置。

[目录代码](../../src/tools/catalog.ts) 使用原始 Zod 字段生成平铺输入定义。动作字段必填，条件必填项在描述和所选分支校验器中确定。请只传所选动作的参数，不要把目录里每个字段的默认值统一填入请求。SDK 外层拒绝陌生字段并推迟应用默认值，内层按动作剥离分发字段，严格校验后再获取互斥锁。处理器、上下文和错误处理共用。合并模式只更改响应标题及服务端写出的工具引用，保留业务数据原文。旧目录沿用旧提示。

## 测量

Windows，Node 22.18.0，Edge 159.0.4402.72。每项配置独立启动 9 次，轮转顺序。启动时间从派生 Node 子进程至收到初始化和首次 `tools/list` 的结果。字符和字节取真实 `JSON.stringify(result.tools)` 的 JS 长度与 UTF-8 长度，不落盘原始定义。每轮在新浏览器的本地页中创建 1,000 条对象日志，先调用一次 list_pages，再预热 10 次、测 50 次相同的第 2 页 20 条日志查询。每配置共测 450 次 stdio 往返。每次查询只有一次 tools/call。内存为每轮最后强制 GC 后服务进程的中位数，不含浏览器。时间按就近秩给出 P50 / P95，启动样本量小，P95 即本轮最大值。

| 配置 | 名称 | 字符 / 字节 | 顶层参数 / 必填 / 声明默认值 | 启动 ms | 调用 ms | RSS / 堆 MiB |
|---|---:|---:|---:|---:|---:|---:|
| 原提交 | 97 | 79,305 / 79,309 | 299 / 50 / 123 | 867.099 / 877.032 | 0.232 / 0.344 | 129.184 / 41.055 |
| 旧目录 | 97 | 79,305 / 79,309 | 299 / 50 / 123 | 850.658 / 867.144 | 0.225 / 0.349 | 129.203 / 41.053 |
| 合并目录 | 89 | 76,475 / 76,479 | 303 / 54 / 122 | 845.033 / 888.750 | 0.242 / 0.351 | 130.238 / 41.138 |

顶层计数含动作字段，同名参数在组内共用，条件必填项未重复计入。少 2,830 个字符，约 3.57%。这不是 Token 测量。小幅时延、内存差异不能外推到其他机器及负载。

## 复核

```powershell
$env:TEST_BROWSER_PATH="C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
npm run build
npm run typecheck
npm run test:performance
npm run test:catalog
node tests/measure-catalog.mjs
```

测量脚本默认比较本次构建的两套目录。可追加独立编译的原提交入口路径，一并测量。保持其相对目录结构与依赖可用。原 10 项性能测试保持原样。专项 11 项覆盖真实 stdio 清单、禁用分类、不可见名称、13 个处理器身份与解析后参数、错误和跨动作校验，以及五组浏览器对照。默认目录逐项比对脱敏快照。浏览器测试使用两个独立会话，响应逐项比对，归一化标题、工具提示及已核对的时间戳。未连接日常调试端口。

两项基线行为保留。当前页面的 `frames`、`parent`、`top` 在快照和差异计算中对不可序列化对象的表示不同，会被报告为变更。覆盖率的文档内状态在跨页后可能丢失，停止时仍会提示未启动。未在目录合并中修改这两项业务逻辑。
