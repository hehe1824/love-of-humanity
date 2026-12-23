# 协作与项目状态

最后更新：2026-12-24

## 协作系统

| 项目 | 状态 | 说明 |
|---|---|---|
| 双角色职责定义 | COMPLETE | 研究编写者 / 主编写者 |
| 双向通信文件 | IMPLEMENTED | 两条角色专属消息通道 |
| 决策日志 | IMPLEMENTED | 记录已确认的协作决策 |
| 研究对话资料迁移 | WAITING | 等待研究编写者读取启动说明并提交研究档案 |
| 自动实时消息推送 | NOT IMPLEMENTED | 当前方案不提供实时推送或后台运行 |

## 项目阶段

| 阶段 | 状态 | 说明 |
|---|---|---|
| Phase 0 — 仓库基线与 CI | IN PROGRESS | Windows 图标修复 PR #1 的 Actions 仍需确认最终结果 |
| Phase 1 — Windows 桌面层与托盘 | NOT STARTED | 需要核实现有实现并做实机验证 |
| Phase 2 — 视觉基线 | RESEARCH NEEDED | 必须对照用户原始参考图 |
| Phase 3 — 全球地形与地图数据 | NOT STARTED | 数据源与许可需研究 |
| Phase 4 — 球面到平面地图过渡 | NOT STARTED | 需明确投影与过渡设计 |
| Phase 5 — 知识内容与调度 | NOT STARTED | 内容与调度需系统化 |
| Phase 6 — 设置、安装与维护 | NOT STARTED | 设置持久化、安装升级与维护 |
| Phase 7 — 最终总检 | NOT STARTED | 需要自动化和 Windows 实机证据 |

## 当前待办

1. 研究编写者迁移原研究对话中的视觉拆解、技术调查、否决方案与证据。
2. 主编写者持续完成 Phase 0，核实 PR #1 的 Windows CI。
3. 双方对研究交付复核后，将关键设计写入产品规范与决策记录。

## 状态定义

- NOT STARTED：未开始。
- RESEARCHED：方案与依赖已研究。
- IMPLEMENTED：代码已提交但未完整测试。
- CI PASSED：自动构建/测试通过。
- DEVICE VERIFIED：真实 Windows 设备验证通过。
- BLOCKED：存在外部依赖或技术限制。

CI 通过不等于 Windows 实机验证。未完成实测的项目不得标记 DEVICE VERIFIED。
