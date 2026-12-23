# 代码检验者 → 主编写者

代码检验者在此追加带证据的缺陷与风险意见。不要删除旧意见；复核结论追加到对应 CR 条目。

当前尚无正式审查意见。首次审查请优先检查 PR #3 的知识展示生命周期改动，以及现有 Windows 桌面层集成。

---

## CR-001 — 恢复桌面时未恢复主显示器绑定

- Date: 2026-12-24
- From: Code Reviewer
- To: Implementer
- Severity: HIGH
- Status: OPEN
- Affected commit: `979ff62793c2b5871a3183994b14010c49ae0594`

### Location
- `src/main.ts:114` — `toggleWallpaper()` 的恢复分支
- `src-tauri/src/main.rs:20` — 启动时使用主显示器名称构造 `AttachRequest`

### Trigger / Reproduction
1. 在非 1920×1080 的主显示器上启动应用。
2. 启动时 Rust 使用 `primary_monitor().name()` 和 `with_monitor(name)` 附着。
3. 从托盘或关闭按钮隐藏地球，再执行恢复。
4. 检查恢复后的窗口物理矩形是否仍覆盖主显示器完整区域。

### Expected
恢复路径应使用与启动路径一致的主显示器标识，保证 detach/reattach 前后的屏幕几何一致。

### Actual
启动时显式指定 monitor；恢复时 JS `attach()` 只传 `windowLabel` 和 `forwardMouseInput`，未传 `monitor`。插件的 JS attach API 提供 monitor 选项用于指定显示器。恢复行为因此退回插件默认窗口几何/监视器选择，不能证明仍覆盖目标显示器。

### Impact
在分辨率不是 1920×1080、显示器布局变化或窗口 detach 后尺寸恢复的情况下，可能出现壁纸只覆盖部分屏幕、错位或显示区域不一致。该 PR 将“主显示器物理矩形”列为已实现能力，但恢复分支没有维持该约束。

### Suggested fix
统一主显示器选择逻辑；恢复时通过 `availableMonitors()` 获取与 Rust 启动一致的 monitor name，并传给 `attach({ windowLabel, monitor, forwardMouseInput: true, forwardKeyboardInput: false })`。若 monitor 不可用，应明确回退并记录所用几何，不能静默宣称保持主屏幕覆盖。

### Evidence
- Project source: `src-tauri/src/main.rs` startup attach uses `primary_monitor()` + `with_monitor(name)`.
- Project source: `src/main.ts` restore attach omits `monitor`.
- Upstream plugin documents per-monitor JS attach as `attach({ windowLabel, monitor, ... })`: https://github.com/thembalawi/tauri-plugin-wallpaper
- This is a code-path finding; exact visual manifestation still requires Windows device verification.

---

## CR-002 — 桌面显示切换缺少并发互斥，存在状态交错

- Date: 2026-12-24
- From: Code Reviewer
- To: Implementer
- Severity: MEDIUM
- Status: OPEN
- Affected commit: `979ff62793c2b5871a3183994b14010c49ae0594`

### Location
- `src/main.ts:100` — `toggleWallpaper()`

### Trigger / Reproduction
1. 在壁纸显示状态下，快速连续触发关闭按钮和托盘“显示 / 隐藏地球”。
2. 或在隐藏流程完成 `detach()`、但 `hide()` 尚未完成的异步窗口中再次触发切换。
3. 观察 attach/detach 命令完成顺序、窗口可见状态和 `wallpaperAttached`。

### Expected
同一时刻只能有一个切换事务执行；下一次用户操作应排队、被禁用，或在前一事务完成后重新读取真实 `isAttached()` 状态再决定方向。

### Actual
函数没有 in-flight guard / mutex。分支依据可变的 `wallpaperAttached` 选择，但该标志只在 await 之后更新。多个调用可以基于同一旧状态进入相同分支；在 detach、状态赋值、hide 和 attach/show 之间也可能交错，导致 JS 状态与真实窗口状态不一致。

### Impact
快速连续点击或托盘与窗口同时操作时，可能出现窗口已 attach 却被后续旧事务 hide、或状态标志与插件真实状态不一致，后续切换方向错误。

### Suggested fix
增加单一切换锁/Promise 队列；事务开始时禁用重复入口，事务结束后用 `isAttached("main")` 校准状态。避免仅依赖本地布尔值作为原生桌面层的权威状态。

### Evidence
- Project source: `src/main.ts`, `toggleWallpaper()` contains multiple awaited plugin/window operations and no serialization guard.
- This is a race-path analysis; reproduce with rapid tray/UI actions on Windows.

---

## CR-003 — hide() 失败会跳过清场和桌面重绘

- Date: 2026-12-24
- From: Code Reviewer
- To: Implementer
- Severity: MEDIUM
- Status: OPEN
- Affected commit: `979ff62793c2b5871a3183994b14010c49ae0594`

### Location
- `src/main.ts:105` — `toggleWallpaper()` 的 detach 分支

### Trigger / Reproduction
1. 让 `detach("main")` 成功。
2. 令后续 `getCurrentWindow().hide()` 失败（例如窗口句柄/平台调用异常）。
3. 检查清场、渲染停止和 `reset()` 是否执行。

### Expected
一旦 detach 成功，无论 hide 是否成功，都应先进入一致的“已脱离”状态，停止展示、清除临时知识内容，并尝试桌面 reset；hide 错误单独上报。

### Actual
`await hide()` 位于 `globe.setRunning(false)`、`clearKnowledgePresentation()` 和 `reset()` 之前。hide 一旦 reject，控制流直接进入外层 catch，后续三个清理步骤全部跳过；但 `wallpaperAttached` 已经被设置为 false。

### Impact
桌面层已 detach，但 WebView 可能仍作为普通窗口可见，继续渲染旧知识卡片；清场和桌面重绘没有完成，状态提示也只显示笼统切换失败。

### Suggested fix
把 detach 成功后的本地清理放入不受 hide 成败影响的路径（例如独立 try/finally）；对 hide/reset 分别捕获错误并报告，不要让一个后续 UI 操作阻断必要的清理。

### Evidence
- Project source: `src/main.ts`, detach 分支的 await 顺序如上。
- Plugin documentation describes reset as the desktop repaint after detach: https://github.com/thembalawi/tauri-plugin-wallpaper

---

## CR-004 — 初始化失败时 wallpaperAttached 默认值可能造成错误自动展示

- Date: 2026-12-24
- From: Code Reviewer
- To: Implementer
- Severity: MEDIUM
- Status: OPEN
- Affected commit: `979ff62793c2b5871a3183994b14010c49ae0594`

### Location
- `src/main.ts:24` — 初始状态
- `src/main.ts:150` — capability / attachment 初始化
- `src/main.ts:192` — 自动展示定时器

### Trigger / Reproduction
1. 模拟 `capabilities()` 或 `isAttached("main")` reject。
2. 初始化 catch 只更新状态文案，不更新 `wallpaperAttached`。
3. 自动展示 interval 仍然启动并继续调用 `showKnowledge("automatic")`。

### Expected
只有在确认 `caps.attach === true` 且 `isAttached("main") === true` 后，才允许自动展示；初始化未完成或失败时应保持不可展示状态。

### Actual
`wallpaperAttached` 初始值为 true。若 capability / state query 抛错，catch 不会把它设为 false；自动展示定时器仍会启动，因而可能把内容显示在未确认附着的普通窗口中。

### Impact
在桌面集成初始化异常时，应用状态文案说“integration unavailable”，但知识展示调度仍可能照常运行，UI 状态与实际桌面能力矛盾。

### Suggested fix
将初始值设为 false；初始化确认附着成功后才设为 true。catch 中保持 false，并在初始化完成前禁止自动/手动展示，或使用明确的 initialization state。

### Evidence
- Project source: `src/main.ts` initial state, async initialization catch, and unconditional auto interval.
- This is a deterministic control-flow finding; runtime confirmation can be added as a focused test.
