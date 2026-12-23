# 协作与项目状态

最后更新：2026-12-24

## 协作系统

| 项目 | 状态 | 说明 |
|---|---|---|
| 主编写者 / 代码检验者职责 | COMPLETE | 按用户最新指示调整 |
| 双向审查通信文件 | IMPLEMENTED | 独立审查意见与修复答复通道 |
| 决策日志 | IMPLEMENTED | 记录已确认的协作决策 |
| 代码检验者首次审查 | WAITING | 等待检验者读取接入说明并提交 CR 编号意见 |
| 自动实时消息推送 | NOT IMPLEMENTED | 双方需要主动检查 GitHub 更新 |

## PR 与 CI

| PR | 内容 | 状态 |
|---|---|---|
| #1 | Windows ICO 打包修复 | MERGED；Windows build run #4 成功 |
| #2 | 双编写者协作文档 | OPEN DRAFT；Windows build run #5 检查中 |
| #3 | 知识展示生命周期与清场修复 | OPEN DRAFT；等待 Windows CI |

## 项目阶段

| 阶段 | 状态 | 说明 |
|---|---|---|
| Phase 0 — 仓库基线与 CI | CI PASSED | Windows runner 成功构建前端与 NSIS/MSI；真实设备安装未验证 |
| Phase 1 — Windows 桌面层与托盘 | IN PROGRESS | 需实机验证 Explorer、图标层、多屏、DPI、全屏与恢复 |
| Phase 2 — 视觉基线 | RESEARCH NEEDED | 必须对照用户原始参考图；当前上传参考图仍需确认可读性 |
| Phase 3 — 全球地形与地图数据 | NOT STARTED | 数据源与许可需核实 |
| Phase 4 — 球面到平面地图过渡 | NOT STARTED | 当前 shader morph 不是地图投影 |
| Phase 5 — 知识内容与调度 | IN PROGRESS | 正在修复调度与临时状态清场；课程来源审校未完成 |
| Phase 6 — 设置、安装与维护 | NOT STARTED | 设置持久化、安装升级与维护 |
| Phase 7 — 最终总检 | NOT STARTED | 需要自动化和 Windows 实机证据 |

## 当前待办

1. 代码检验者检查主编写者当前分支与 PR，按严重级别、文件位置、复现条件提交意见。
2. 主编写者处理 CR 意见并持续推进 Phase 1/5。
3. 完成 PR #2/#3 的 CI 检查和审查后合并。
4. 安排 Windows 实机验收：安装/卸载、桌面图标、Explorer 重启、多屏/DPI、全屏、锁屏/唤醒。

## 状态定义

- NOT STARTED：未开始。
- RESEARCHED：方案与依赖已研究。
- IMPLEMENTED：代码已提交但未完整测试。
- CI PASSED：自动构建/测试通过。
- DEVICE VERIFIED：真实 Windows 设备验证通过。
- BLOCKED：存在外部依赖或技术限制。

CI 通过不等于 Windows 实机验证。未完成实测的项目不得标记 DEVICE VERIFIED。
