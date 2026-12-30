# 第三阶段 · 80 项合并目录

沿用 [第二阶段](phase2.md) 的注册和校验流程。通过 stdio 读取 `tools/list` 核对了 97 → 89 → 80 的两次变更。第三阶段将余下 13 个候选名称合成 4 组，总计 26 个原操作映射至 9 组，另 71 项保留原名。没有因兼容性放弃的候选。两套目录分别配合 `--no-category-network` 时为旧版 89 项、合并版 72 项。未更改分类及两个直接注册入口。

## 使用与回退

默认不加开关，或设置 `--tool-catalog=legacy`。使用合并目录时，在客户端原有启动参数中加上 `--tool-catalog=merged`，重启进程并重新读取清单。每个目录只允许调用它公开的名字。服务端不设置隐藏别名，不迁移客户端的自动批准规则。回退到 97 项可直接移除开关。需要复现第二阶段时使用 [eb35271](https://github.com/1600822305/js-reverse-mcp/commit/eb352714481664d47b1c0d790033140367eb6538) 的构建和合并开关。

| 组 | 参数值与原入口，按顺序一一对应 | 只读动作 |
|---|---|---|
| `debug_control` | `pause`、`resume`、`step_over`、`step_into`、`step_out` 同原名 | 无 |
| `console_messages` | `list`、`get` → `list_console_messages`、`get_console_message` | 全部 |
| `network_conditions` | `set`、`clear` → `set_network_conditions`、`clear_network_conditions` | 无 |
| `global_snapshot` | `create`、`diff` → `snapshot_globals`、`diff_globals` | diff |
| `js_coverage` | `start`、`stop` → `start_js_coverage`、`stop_js_coverage` | 无 |
| `dom_breakpoint` | `subtree-modified`、`attribute-modified`、`node-removed`、`remove` → `break_on_subtree_modified`、`break_on_attribute_modified`、`break_on_node_removed`、`remove_dom_breakpoint` | 无 |
| `websocket` | `start`、`stop`、`connections`、`messages` → `monitor_websocket`、`stop_websocket_monitor`、`list_websocket_connections`、`list_websocket_messages` | connections、messages |
| `eventsource` | `start`、`stop`、`messages` → `monitor_eventsource`、`stop_eventsource_monitor`、`list_eventsource_messages` | messages |
| `wait_for_network` | `request`、`response` → `wait_for_request`、`wait_for_response` | 全部 |

只有网络等待使用 `phase`，其余使用 `action`。所有参数和枚举见[清单](inventory.md)和[快照](baseline.json)。保留原始[映射文件](mapping.json)用于对照，运行不依赖部署时未打包的文档。

- `dom_breakpoint` 必须传 selector。仅 remove 需要且允许 type，如 `{"action":"remove","selector":"#fixture","type":"attribute-modified"}`。
- `websocket` 和 `eventsource` 仅 start 可传 clear。stop 保留历史。WebSocket 清空时也会移除连接表，重新建立的连接会分配新 ID。messages 沿用各自的过滤和长度参数，不能交叉使用。
- `wait_for_network` 仅 response 接受 includeBody、maxBodyLength。需要等待新事件时先发 `{"phase":"request","urlPattern":"/example","newOnly":true}`，在同一会话并发触发事件。分发后按原处理器判断释放锁的时机，等待登记完成后即可运行触发操作。
- 客户端只能按工具级别审批时请沿用旧目录。混合组一律标为可写，动作提示见 `_meta["js-reverse-mcp/readOnlyHints"]`。若只按工具名授权，批准整个组也会批准其中的写动作。没有为实际客户端开启权限或调整配置。

## 性能与目录体积

Windows，Node 22.18.0，独立无头 Edge 159.0.4402.72。复用[第二阶段的测量脚本](../../tests/measure-catalog.mjs)和负载，第三阶段重新测量原提交，避免跨轮计算时延差。三种配置轮流执行，每种新建 9 次进程和浏览器。启动统计从派生服务进程到完成 initialize 和首次 tools/list，浏览器预先启动。每次先调用 list_pages，再对 1,000 条对象日志取第 2 页 20 条，预热 10 次，测 50 次。每配置 450 次往返，每次仅 1 个 tools/call。P95 按就近秩取值，9 次启动的 P95 即最大值。内存为强制 GC 后服务进程中位数，不含 Edge。

| 同轮配置 | 名称 | 字符 / UTF-8 字节 | 顶层参数 / 必填 / 声明默认值 | 启动 P50 / P95 ms | 调用 P50 / P95 ms | RSS / 堆 MiB |
|---|---:|---:|---:|---:|---:|---:|
| f18e875 | 97 | 79,305 / 79,309 | 299 / 50 / 123 | 869.413 / 1,001.308 | 0.239 / 0.351 | 129.379 / 41.055 |
| 第三阶段旧目录 | 97 | 79,305 / 79,309 | 299 / 50 / 123 | 864.776 / 964.081 | 0.242 / 0.374 | 129.867 / 41.059 |
| 第三阶段合并目录 | 80 | 72,246 / 72,250 | 298 / 54 / 119 | 866.559 / 929.593 | 0.260 / 0.390 | 130.215 / 41.199 |

紧凑序列化 `JSON.stringify(result.tools)` 的长度比原提交少 7,059 个字符，约 8.90%。第二阶段实测 76,475 字符，第三阶段进一步减少 4,229。顶层统计含动作字段和共享参数，条件必填的 msgid、type 在选定分支校验。网络等待两种 phase 共用三个默认值，快照共用一个默认值。各操作的参数、默认值、嵌套枚举和范围逐项测试。未统计特定模型的 Token。对照原提交，分页查询 P50 多 0.021 ms，P95 多 0.039 ms，回收后堆多 0.144 MiB。样本只覆盖本地固定负载，不据此宣称提速。

## 验证及边界

复测命令见[第二阶段报告](phase2.md#复核)。编译、类型检查、原有性能回归 10 项及专项 20 项通过。原回归文件无修改。专项测试仅连接临时浏览器及回环测试服务，WebSocket 回显测试显式声明了依赖树已有的 ws 开发依赖。

| 验证 | 覆盖 |
|---|---|
| [目录及分发](../../tests/catalog.test.mjs) | 真实 stdio 四种清单、直接注册入口、旧名和新名互斥、26 个处理器身份、分支默认值与权限、条件必填及跨动作拒绝 |
| [简单工具](../../tests/catalog-simple.test.mjs) | 暂停和三种单步、稳定日志 ID、历史和过期 ID、网络模拟及复原、同名快照、覆盖率报告和导航 |
| [断点与事件流](../../tests/catalog-streams.test.mjs) | 真实 DOM 变化和单类移除、文本及二进制帧、事件名与 ID、过滤、截断、停启及清空、复用 CDP ID、四轮绑定释放 |
| [等待及并发](../../tests/catalog-wait.test.mjs) | 五轮双等待加触发、历史及新事件、失败响应、正文限长、超时、单请求取消、切页、关页和断连 |

注意原行为。采集器在同一上下文切页后保留历史，新事件来自重新绑定的会话。显式取消 MCP 请求的测试核对客户端取消结果和并发等待的独立性。原处理器没有将客户端 AbortSignal 直接传入 RequestStore，底层等待仍靠命中、超时或解绑结束。切页、关页和断连会取消对应等待。全局快照的 Window 别名差异、覆盖率跨导航状态丢失见[第二阶段记录](phase2.md)。这些行为未在合并时改变。

## 第四阶段待办

在实际目标客户端逐个核验发现、审批、缓存刷新和回退，尤其检查混合组的只读授权及客户端自动填默认值的行为。按独立基线复核 main 的差异及发布条件，决定是否改变默认目录，并单独评估已记录的基线问题。本次未执行发布、主线合入或默认目录切换。
