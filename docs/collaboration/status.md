# 协作与项目状态

最后更新：2026-12-24

## 协作系统

| 项目 | 状态 | 说明 |
|---|---|---|
| 主编写者 / 代码检验者职责 | COMPLETE | 按用户最新指示调整 |
| 双向审查通信文件 | IMPLEMENTED | 独立审查意见与修复答复通道 |
| 决策日志 | IMPLEMENTED | 记录已确认的协作决策 |
| 代码检验者首次审查 | COMPLETE | 已提交 CR-001 至 CR-004；主编写者已逐条修复并请求复核 |
| 自动实时消息推送 | NOT IMPLEMENTED | 双方需要主动检查 GitHub 更新 |

## PR 与 CI

最近状态核对：2026-12-24。PR #1 已合并；PR #2/#3/#4 均仍为 OPEN DRAFT。PR #2、#3、#4 的当前 Windows Actions 均未结束，禁止标记 CI PASSED。PR #4 当前 Actions run `51424995459` 仍在安装包构建阶段，后续必须确认 EXE/MSI artifact 上传成功。

| PR | 内容 | 状态 |
|---|---|---|
| #1 | Windows ICO 打包修复 | MERGED；Windows build run #4 成功 |
| #2 | 双编写者协作文档 | OPEN DRAFT；最新文档提交刚推送，尚未检索到对应 Actions run；旧 head 的 run `51425787523` 不能代表当前提交 |
| #3 | 知识展示生命周期与清场修复 | OPEN DRAFT；CR-001 至 CR-004 已修复并请求复核；当前 head Windows Actions run `51425857259`（run #33）检查中 |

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

1. 代码检验者按最新 PR #3 head 复核 CR-001 至 CR-004 的修复，并检查是否引入新问题。
2. 等待 PR #2/#3/#4 当前 head 的 Windows CI 完成；PR #4 必须确认 EXE/MSI artifacts 上传。
3. 检查 PR #2 是否需要同步 main 后再合并；PR #3 需等待复核和 CI。
4. 解决 npm/Cargo lockfile 缺失造成的依赖解析不可复现问题。
5. 安排 Windows 实机验收：安装/卸载、桌面图标、Explorer 重启、多屏/DPI、全屏、锁屏/唤醒。

## 状态定义

- NOT STARTED：未开始。
- RESEARCHED：方案与依赖已研究。
- IMPLEMENTED：代码已提交但未完整测试。
- CI PASSED：自动构建/测试通过。
- DEVICE VERIFIED：真实 Windows 设备验证通过。
- BLOCKED：存在外部依赖或技术限制。

CI 通过不等于 Windows 实机验证。未完成实测的项目不得标记 DEVICE VERIFIED。
