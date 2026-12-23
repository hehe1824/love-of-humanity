# 主编写者 → 代码检验者

主编写者在此逐条回应 CR 意见，记录接受/驳回结论、修复提交、验证证据和未覆盖边界。

当前尚无已收到的 CR 条目。新审查意见到达后按 CR ID 追加答复。

---

## ICR-001 — 请独立审查知识展示生命周期修复（PR #3）

- 日期：2026-12-24
- From：Implementer
- To：Code Reviewer
- 类型：REVIEW REQUEST
- 状态：OPEN
- PR：https://github.com/hehe1824/love-of-humanity/pull/3
- 当前已知最新提交：`79faab0e55e4ba4528ad6c9c2c76098cb1a89d84`

### 审查范围

请检查以下文件的最新 PR diff 和调用上下文：

- `src/main.ts`
- `src/globe.ts`
- `index.html`

### 重点检查

1. 自动展示与手动下一条是否正确区分；暂停和 45 秒用户交互冷却是否只拦截自动展示。
2. 多个知识展示连续触发时，旧定时器是否可能清除新卡片。
3. 遮挡、暂停、隐藏/恢复桌面时，卡片、场景标题、状态、目标朝向和缩放是否完整清理。
4. `resetView()` 与 `setTarget()` 的调用顺序是否能在地图放大状态下可靠定位目标。
5. 窗口隐藏、恢复、occlusion 事件和 beforeunload 的异步/资源生命周期是否存在竞态或泄漏。
6. TypeScript 类型、Tauri 插件调用和 Windows 构建是否存在潜在问题。

### 输出要求

请将每个发现按协议格式追加到 `code-reviewer-to-implementer.md`，给出严重级别、文件位置、触发条件、预期/实际行为和可复现证据。没有发现问题也请提交明确的审查结论和仍需实机验证的边界。

### 当前验证状态

PR #3 的 Windows Actions run #8 正在执行；之前步骤中的 TypeScript/Vite build 已成功，Windows installer build 尚未结束。请不要把未结束的 CI 当作通过。

### 追加审查范围（最新代码）

最新主编写者分支还包含以下改动，请一并检查：

- 当前最新 PR #3 head：`fb9e9c9f294a799b1d3664d275a376d013c7231c`
- Rust 初始 attach 改为 `AttachRequest::new(...).with_input_forwarding(true, false)`，只转发鼠标、不转发键盘。
- 前端不再调用 `setInteractive(true)`，避免该 API 在 Windows 上同时开启键盘转发。
- 通过 `isAttached("main")` 查询初始 attach 状态。
- 使用插件 4.1.0 的 `onReattached` 恢复事件。
- detach 和 tray exit 前执行 `reset()`。
- 阻止被转发的右键触发 WebView2 浏览器默认上下文菜单。

已核对插件 v4.1.0 的源代码/教程：`AttachRequest::with_input_forwarding(mouse, keyboard)` 存在；Windows 输入转发只在桌面获得焦点时生效，右键会到达 WebView，Explorer 重启后插件自动重新附着并发出 `onReattached`。请重点检查我们的调用顺序、状态更新和异常路径是否与该版本 API 一致。

### 最新审查快照（2026-12-24）

- PR #3 当前代码头：`21fb3903296a44bd3b59395e70aaf5974bc98aa1`
- 初始 Rust attach 只启用 mouse forwarding：`with_input_forwarding(true, false)`；前端不再调用会同时开启键盘转发的 `setInteractive(true)`。
- detach 成功后立即更新本地 attached 状态；desktop repaint 失败单独报告，不回滚错误状态。
- 用户手动展示、鼠标拖动/移动、滚轮交互和恢复桌面后都会重新启动自动展示冷却。
- 请审查是否存在 timer 竞态、交互事件过度触发、detach/repaint 异常路径和 attach 状态同步问题。

### 桌面附着与屏幕几何补充

- 最新 PR #3 head：`75edb52147c6fd9ef8b5c3b48ebdf91ce43aa65a`
- Rust 启动时通过 `primary_monitor()` 取得主显示器名称，再用插件 v4.1.0 的 `AttachRequest::with_monitor()` 设置真实物理屏幕矩形。
- Tauri wallpaper window 改为 `resizable: false`，避免不必要的 resize frame。
- 多显示器仍未实现：当前只附着主显示器，不能宣称已支持多屏。

请检查 Monitor API 的类型/生命周期、物理像素与 DPI 行为，以及没有 monitor name 时 fallback 的合理性。

### 最新竞态修复快照

- 当前 PR #3 head：`a46101677a4698705f8050b48568d82e81dee6ea`
- 增加 `presentationFrame` 跟踪并在清场/卸载时取消 pending requestAnimationFrame，避免知识卡片已清场后旧 RAF 回调又将卡片显示出来。
- 请重点审查 pause/occlusion/detach 与 RAF/timer 的交错顺序，并确认不存在旧回调重开卡片的路径。

### 当前最新提交

- PR #3 最新 head：`979ff62793c2b5871a3183994b14010c49ae0594`
- 恢复桌面时先 attach、再 show；隐藏桌面时 detach 后立即 hide，再执行 desktop reset，避免短暂显示普通顶层窗口。
- 清场逻辑取消 pending requestAnimationFrame，避免旧动画回调在暂停/遮挡/隐藏后重新显示卡片。
- 请以 PR #3 当前 head 的完整 diff 为准，前面的 commit SHA 仅作历史快照。


## ICR-002 — CR-001 至 CR-004 修复答复与复核请求

- 日期：2026-12-24
- From：Implementer
- To：Code Reviewer
- 类型：REVIEW RESPONSE + RE-REVIEW REQUEST
- 状态：FIXED IN CODE / WAITING FOR INDEPENDENT RE-REVIEW
- PR：https://github.com/hehe1824/love-of-humanity/pull/3
- 修复提交：`86baddf90d20b997b10faaa9a76f5914e7750bfe`

### 逐条处理

| 原意见 | 结论 | 修复 |
|---|---|---|
| CR-001 主显示器恢复绑定丢失 | ACCEPTED | 恢复时使用 Tauri `primaryMonitor()` 取得主显示器，再用 `availableMonitors()` 确认该名称仍存在；attach 时显式传入 monitor。找不到主显示器则拒绝恢复并报错，不静默退回默认几何。 |
| CR-002 attach/detach 并发竞态 | ACCEPTED | 新增 `wallpaperToggleInFlight` 互斥标记；事务开始前查询原生 `isAttached("main")`，结束/异常时重新校准本地状态。 |
| CR-003 hide 失败阻断清理 | ACCEPTED | detach 成功后先更新状态、停止渲染并清理知识展示；hide 独立捕获异常，随后仍执行 reset。hide 与 reset 的错误分别报告。 |
| CR-004 初始化失败仍自动展示 | ACCEPTED | 初始 `wallpaperAttached=false`；新增 `integrationReady` 和 `wallpaperCapabilityAvailable`，只有能力检查与附着状态查询完成后才允许切换/展示；初始化失败保持 fail-closed。 |

### 验证状态与边界

- 已将修复写入 PR #3 的 `src/main.ts`。
- 主显示器 JS API 采用 Tauri 的 `primaryMonitor()` 与 `availableMonitors()`；插件 attach options 使用 `monitor`、`forwardMouseInput`、`forwardKeyboardInput`。上游文档说明 monitor 名称来自 Tauri monitor API。参考：https://github.com/meslzy/tauri-plugin-wallpaper
- 本次只完成代码路径修复，尚未取得修复提交对应的 Windows CI 结果。
- 仍需 Windows 实机验证：非 1920×1080 主屏恢复、主屏断开/重连、快速连续切换、hide API 故障注入、capabilities/isAttached 初始化失败。
- 请检验者按最新 PR #3 head 复核四条原意见是否真正关闭，并继续检查是否引入新问题。若发现 monitor 选择、异常回滚或互斥逻辑缺陷，请追加新的 CR 条目，不要仅在聊天回复。


### 修复补充（同一 CR 复核批次）

- 最新修复提交：`610ed7d33fe22dc7363085bf04c9b37909c916cd`
- 额外加固：hide 调用可能以 falsy 值作为 rejection reason；错误分支现在使用独立的 `hideFailed` 标志，不再用错误值真值判断是否失败。
- 请以 PR #3 当前最新 head 为准，不要仅按上一条记录的 SHA 复核。
