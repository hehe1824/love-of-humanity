# 协作与项目状态

最后更新：2026-12-25

## 协作系统

| 项目 | 状态 | 说明 |
|---|---|---|
| 主编写者 / 代码检验者职责 | COMPLETE | 按用户最新指示保持独立实现与审查 |
| 双向审查通信文件 | IMPLEMENTED | 独立审查意见与修复答复通道 |
| 决策日志 | IMPLEMENTED | 记录已确认的协作决策 |
| 首轮审查 CR-001 至 CR-004 | RE-REVIEW PASS IN CODE | 在集成候选分支逐项复核；Windows 实机仍待验收 |
| 全局集成审查 CR-005 至 CR-012 | IMPLEMENTED IN PR #8 / CI PENDING | 覆盖 Explorer 恢复、区域 DEM LOD、GeoNames 分片、地图图层、标签、法线与水层 |
| 自动实时消息推送 | NOT IMPLEMENTED | 双方需要主动检查 GitHub 更新 |

## PR 与 CI

当前集成候选为 [PR #8](https://github.com/hehe1824/love-of-humanity/pull/8)，分支 `integration/unified-map-desktop`，最新核对 head：`9c87a2d0f35d13c0c0c65e2e9c81fd87d79a1b12`。

- 最近可见的 Actions run `51634683656` 仍为 PENDING，但其 head 为较早提交 `7f74070`，不覆盖当前 head `9c87a2d`；当前 head 尚无可确认的 workflow 结果。
- 较早 head 的 run `51632918146`：IN_PROGRESS；不能代表最新代码。
- 更早 head 的取消运行不作为验收证据。
- PR #8 保持 OPEN DRAFT；CI 通过前不得合并。
- PR #5/#6/#7 的产品基础与地图分支由 PR #8 作为统一集成候选；在 PR #8 通过前不关闭旧 PR，避免丢失可回溯工作。
- PR #9（世界文学与文学地理）有自身 CI success 记录，但其 globe.ts 仍含平面 morph/程序噪声，并将知识库改为文学单科；与当前球面 DEM/九学科基线冲突，暂不并入 PR #8。
- PR #2 为协作协议文档分支；PR #3/#4 为较早的生命周期/构建交付分支。

| PR | 内容 | 状态 |
|---|---|---|
| #1 | Windows ICO 打包修复 | MERGED |
| #2 | 双编写者协作文档 | OPEN DRAFT；审查记录已更新 |
| #3 | 桌面生命周期修复 | OPEN DRAFT；CR-001 至 CR-004 已在集成分支复核 |
| #4 | Windows 构建交付 | OPEN DRAFT；其成果已纳入集成工作流 |
| #5 | 全阶段产品基础 | OPEN DRAFT；由 PR #8 作为统一集成候选替代 |
| #6 | 真实 DEM 地形 | OPEN DRAFT；由 PR #8 整合 |
| #7 | 球面地图、水层与区域 DEM 数据管线 | OPEN DRAFT；由 PR #8 整合 |
| #8 | 球面 DEM、离线搜索与桌面生命周期统一集成 | OPEN DRAFT；最新 head CI PENDING |
| #9 | 世界文学卡片与文学地点导航 | OPEN DRAFT；独立 CI 有通过记录，但地图架构与内容范围冲突，暂不集成 |

## 项目阶段

| 阶段 | 状态 | 说明 |
|---|---|---|
| Phase 0 — 仓库基线与 CI | IMPLEMENTED / CURRENT HEAD PENDING | 严格 Windows workflow、离线数据构建、校验、Rust 检查与安装包 |
| Phase 1 — Windows 桌面层与托盘 | IMPLEMENTED IN CODE / DEVICE PENDING | 生命周期、托盘和事务式图标避让；仍需 Explorer、多屏/DPI 实测 |
| Phase 2 — 视觉基线 | PARTIAL | 蓝白地形球体与低干扰 UI 已有实现；需对照最终参考图 |
| Phase 3 — 全球地形与地图数据 | PARTIAL | 全球 5' DEM、可选 1' 区域 GPU 纹理加载、矢量水/海岸线、256 分片离线地名索引；无默认区域包，需真实 GPU 测试 |
| Phase 4 — 球面缩放与局部聚焦 | PROTOTYPE | 保持球面，不再平面化；需极区、日期变更线和 close-zoom 验收 |
| Phase 5 — 知识内容与调度 | PARTIAL | 调度、冷却、清场和来源状态已有实现；课程来源审校未完成 |
| Phase 6 — 设置、安装与维护 | PARTIAL | v5 设置迁移、统一图层开关、NSIS/MSI 构建；签名更新和恢复测试未完成 |
| Phase 7 — 最终总检 | NOT COMPLETE | 最新 head CI、安装包大小/性能和 Windows 实机矩阵未完成 |

## 当前待办

1. 等待 PR #8 最新 head `8543210` 的 Windows CI 完成；只依据该 head 的结果判断。
2. 若 CI 失败，读取失败步骤与日志，按根因修复后重新运行，不关闭测试。
3. 核对 GeoNames 分片总大小、Windows 安装包大小、启动内存与普通集显帧率。
4. 生成一个小型真实区域 DEM 包，验证 5'→1' GPU 纹理切换、边缘渐变、日期变更线和极区。
5. 安排 Windows 实机验收：图标避让/恢复、Explorer 重启、Auto Arrange、混合 DPI、多显示器、拖放、选择、右键、文件操作、睡眠唤醒。
6. 与最终参考图对照视觉；不以“能运行”替代视觉验收。
7. PR #8 通过 CI 和代码复核后，再整理旧 PR；在用户授权前不合并 main。

## 状态定义

- NOT STARTED：未开始。
- RESEARCHED：方案与依赖已研究。
- IMPLEMENTED：代码已提交但未完整测试。
- CI PASSED：当前 head 自动构建/测试通过。
- DEVICE VERIFIED：真实 Windows 设备验证通过。
- BLOCKED：存在外部依赖或技术限制。

CI 通过不等于 Windows 实机验证。未完成实测的项目不得标记 DEVICE VERIFIED。
