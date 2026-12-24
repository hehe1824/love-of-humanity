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


---

## 2026-12-25 — 独立复核与全局集成审查

审查目标：独立集成候选分支 `integration/unified-map-desktop`，对应 [PR #8](https://github.com/hehe1824/love-of-humanity/pull/8)。本轮没有修改 main；所有修复集中在独立集成分支。最新 head 的 Windows CI 尚未完成，以下“已修复”仅代表代码路径已调整，不代表 CI 或 Windows 实机验收通过。

### CR-001 至 CR-004 复核结论

| CR | 复核结论 | 代码证据 |
|---|---|---|
| CR-001 主显示器绑定 | PASS IN CODE | 恢复路径通过 `availableMonitors()` 获取主显示器并传入 attach；仍需多屏实机确认 |
| CR-002 并发切换 | PASS IN CODE | `wallpaperToggleInFlight` 串行化切换，并在失败路径查询真实 `isAttached()` 状态 |
| CR-003 detach 后清理 | PASS IN CODE | detach 成功后先更新状态并清场；hide/reset 分别捕获异常，不再互相阻断 |
| CR-004 初始化 fail-closed | PASS IN CODE | 初始 `wallpaperAttached=false`；`integrationReady` 与真实 attach/capability 检查共同阻止未初始化展示 |

以上仍需 PR #8 当前 head CI 和 Windows 设备验收；不把静态代码复核标记为 DEVICE VERIFIED。

### CR-005 — Explorer 重启后图标恢复被 PID 检查永久阻断

- Date: 2026-12-25
- Severity: HIGH
- Status: FIXED IN PR #8 / CI PENDING
- Affected file: `src-tauri/src/desktop_icons.rs`

**Finding:** 旧恢复逻辑把 `explorer_pid` 不一致作为整体拒绝条件。Explorer 重启后 PID 必然变化，导致自动恢复无法执行；即使 PIDL 和应用后坐标都能匹配，也无法恢复。

**Fix in integration branch:** PID 变化不再单独阻断恢复。仍要求视图模式、网格间距、布局标志和桌面视图尺寸一致；随后逐项核对稳定 PIDL 与事务写入的精确位置，只有未被用户改动的图标才恢复。

### CR-006 — 恢复流程会删除仍被新图标阻挡的撤销记录

- Date: 2026-12-25
- Severity: HIGH
- Status: FIXED IN PR #8 / CI PENDING
- Affected file: `src-tauri/src/desktop_icons.rs`

**Finding:** 旧逻辑即使因新图标占位而跳过部分恢复，也会删除整个 journal。被跳过的图标会永久失去原位置记录。

**Fix in integration branch:** 对仍在事务应用位置、但恢复目标被占用的条目，保留在更新后的 journal 中；已被用户移动、改名或删除的条目不覆盖。后续可再次尝试恢复被阻挡条目。

### CR-007 — 区域 DEM 只有构建器，没有运行时 GPU LOD

- Date: 2026-12-25
- Severity: HIGH
- Status: IMPLEMENTED IN PR #8 / CI AND GPU TEST PENDING
- Affected files: `src/regional-dem.ts`, `src/globe.ts`, `scripts/build-dem-regions.py`

**Finding:** 旧实现只生成区域 1-arc-minute DEM 瓦片，没有在运行时加载到渲染器，放大后仍只使用全球 5-arc-minute 纹理。

**Fix in integration branch:** 增加区域 manifest 发现、按当前球面焦点选择区域、按批读取瓦片、检查字节数与 SHA-256、验证共享边、拼接成受 GPU 纹理尺寸限制的单区纹理，并在 close zoom 时切换 shader 采样；区域边缘向全球 DEM 渐变回退。没有安装区域包时仍使用全球 DEM。当前没有默认区域包，真实 GPU 画面与边界仍待验证。

### CR-008 — GeoNames 索引一次性解压并常驻内存

- Date: 2026-12-25
- Severity: HIGH
- Status: IMPLEMENTED IN PR #8 / CI PENDING
- Affected files: `scripts/build-geonames.py`, `scripts/validate-map-data.py`, `src/main.ts`

**Finding:** 旧搜索流程在启动时读取整个 GeoNames 压缩索引并构建全量内存表，不符合离线轻量和按需加载目标。

**Fix in integration branch:** 生成 256 个确定性 gzip 分片；按查询首字符/词元加载对应分片，最多保留 8 个分片的 LRU 缓存；校验分片路由、记录数量、文件大小和 SHA-256。还需根据最新 CI 日志核对实际压缩总量与启动内存。

### CR-009 — 地图矢量图层全量 eager-load，失败时可能逐帧重试

- Date: 2026-12-25
- Severity: MEDIUM
- Status: FIXED IN PR #8 / CI PENDING
- Affected file: `src/map-layers.ts`

**Finding:** 旧图层加载入口一次性请求所有图层；某个文件失败后，缩放帧可能不断重复发起加载。

**Fix in integration branch:** 图层按可见性与 zoom threshold 加载；失败图层进入 failed 状态，只有用户显式重新启用时才重试。GeoJSON 在渲染转换后释放缓存，避免道路等大文件的解析对象长期常驻。

### CR-010 — 大量聚落标签在首次加载时全部生成

- Date: 2026-12-25
- Severity: MEDIUM
- Status: FIXED IN PR #8 / CI PENDING
- Affected file: `src/map-layers.ts`

**Finding:** 旧逻辑一次性为所有聚落创建 CanvasTexture/Sprite，增加启动 CPU、内存和 GPU 纹理压力。

**Fix in integration branch:** 按 zoom 阈值渐进创建标签，使用碰撞网格去重，并设置 1,200 个标签上限。需要在不同缩放级别和屏幕尺寸下继续验证可读性。

### CR-011 — DEM 法线的北向切线基向量方向反转

- Date: 2026-12-25
- Severity: MEDIUM
- Status: FIXED IN PR #8 / VISUAL TEST PENDING
- Affected file: `src/globe.ts`

**Finding:** 在当前球面经纬度基向量约定下，`cross(up, east)` 指向地理南方，导致南北高程梯度的法线方向反转。

**Fix in integration branch:** 改为 `cross(east, up)`，并对全球/区域 DEM 使用一致的经纬度采样坐标。仍需用已知地形坡向对照渲染结果。

### CR-012 — 水图层开关与产品语义不一致，旧平面投影代码残留

- Date: 2026-12-25
- Severity: MEDIUM
- Status: FIXED IN PR #8 / VISUAL TEST PENDING
- Affected files: `src/globe.ts`, `src/map-layers.ts`, `src/settings.ts`, `src/main.ts`

**Finding:** 旧 water 开关只控制湖泊/河流矢量，海洋填色仍留在基础 shader；旧投影偏好与平面化代码也继续存在。

**Fix in integration branch:** 海洋填色、湖泊和主要河流中心线统一受 water 开关控制；海岸线单独保留为矢量线；删除平面投影引擎、旧投影依赖和设置字段，设置迁移到 v5。全球基础数据不再包含小型水道。

### 数据构建与验证修复

- 修复区域 DEM 经度轴筛选后重复使用旧索引导致的越界。
- 修复 Reynisfjara 英文名称/中文描述搜索校验条件。
- 为全球 DEM、矢量层、景点索引和 GeoNames 分片增加 SHA-256 校验。
- 增加 GeoJSON 坐标结构与经纬度范围检查。
- 增加区域瓦片接缝、完整覆盖和 GPU 纹理尺寸预算测试。

### 当前集成验收门槛

1. PR #8 最新 head Windows workflow 必须完整通过；旧 head 的 run 不代表最新代码。
2. 检查 GeoNames 分片实际总大小、Windows 安装包大小和冷启动内存。
3. 用真实区域包验证 5'→1' DEM 切换、纹理边界渐变、日期变更线与极区。
4. 在真实 Windows 设备完成 Explorer 图标避让、重启恢复、多屏/DPI、拖放和文件操作测试。
5. 在上述门槛通过前，PR #8 保持 DRAFT，不合并 main。


### CR-013 — PR #9 重新引入球面到平面 morph 与程序噪声地形

- Date: 2026-12-25
- Severity: HIGH
- Status: BLOCK MERGE AS-IS
- Affected file: `feature/shanghai-curriculum-geospatial:src/globe.ts`

**Finding:** PR #9 的 GlobeView 仍包含 `uMapBlend`、`mapPosition`、球面到平面插值，以及无测量数据来源的 `hash/noise` 地形与伪等高线。这与用户 2026-12-24 已确认的“始终保持球面、以缩放代替平面化”及“不用随机噪声冒充地形数据”直接冲突。

**Required action:** 不得把 PR #9 的 `src/globe.ts` 或其旧版 `src/main.ts` 整体合入 PR #8。文学地理查询能力若要采用，应移植到 PR #8 的球面 DEM 渲染器和当前桌面生命周期之上。

### CR-014 — PR #9 的线/面几何只用于选焦点，尚未渲染

- Date: 2026-12-25
- Severity: MEDIUM
- Status: DOCUMENTED LIMITATION
- Affected file: `feature/shanghai-curriculum-geospatial:src/map-search.ts`

**Finding:** `MapFeature` 支持 Point、LineString、Polygon 等几何，但 `searchMap()` 只返回代表性 focus。PR #9 的 main 仅对 Point 放置 marker，线/面并未作为地图覆盖层绘制。

**Assessment:** PR #9 的说明已披露这一限制，因此不是虚假完成声明；但不得把线/面地理数据索引描述为已可视化。若后续实现，应复用 PR #8 的球面矢量层渲染体系，并保留示意几何与真实边界的来源/精度标记。

### CR-015 — PR #9 将知识库改为文学单科，和当前九学科基线存在范围冲突

- Date: 2026-12-25
- Severity: MEDIUM
- Status: USER SCOPE DECISION REQUIRED
- Affected files: `feature/shanghai-curriculum-geospatial:src/content.ts`, `docs/KNOWLEDGE_CONTENT_GUIDE.md`

**Finding:** PR #9 的内容集合改为文学优先/语文单科，而 PR #8 当前知识库与调度器仍以九个上海高中学科为基线。两者不能直接覆盖合并。

**Required action:** 在用户明确首发范围前，保留 PR #8 的九学科内容与调度器；PR #9 的文学地理记录可作为独立内容包候选，不得静默替换九学科轮播。

### PR #9 独立分支结论

PR #9 的 latest observed head `c66d708` 有 Windows CI success 记录，但该结果只证明其自身旧架构分支通过构建。它不能覆盖 PR #8 的当前 head，也不能消除 CR-013 的产品方向冲突。PR #9 保持独立，不并入 PR #8，直到其地图与桌面层改为基于当前球面 DEM 架构。


### CR-016 — 已关闭图标避让偏好时，Explorer 重启不会重试遗留 journal

- Date: 2026-12-25
- Severity: MEDIUM
- Status: FIXED IN PR #8 / CI PENDING
- Affected file: `src/main.ts`

**Finding:** 启动流程会无条件尝试恢复 journal，但 Explorer reattach handler 原先只在 `desktopIconExclusion=true` 时恢复。用户关闭避让后若仍有被占位阻挡的 journal 条目，后续 Explorer 重启不会触发重试。

**Fix in integration branch:** reattach 后只要 icon recovery 初始化完成，就先尝试恢复遗留 journal；仅当用户偏好仍为启用时才重新应用避让。设置界面保留恢复/避让操作的详细报告，不再被通用的 “Saved” 文案覆盖。


### CR-017 — DEM 地理样本中心与 GPU texel 中心存在半采样偏移

- Date: 2026-12-25
- Severity: MEDIUM
- Status: FIXED IN PR #8 / VISUAL TEST PENDING
- Affected file: `src/globe.ts`

**Finding:** DEM manifest 的 bounds 描述的是首末样本中心，而 shader 原先把它们映射到纹理外边缘；法线差分步长也使用了 `1/width` 而非 `1/(width-1)` 的地理采样间距，可能造成半采样偏移和坡度误差。

**Fix in integration branch:** 全球与区域 DEM 均将归一化地理坐标映射到首末 texel 中心；区域 feather 与全球/区域法线步长使用精确样本间距。仍需用已知高程剖面和真实区域包做视觉/数值对照。
