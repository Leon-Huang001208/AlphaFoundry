# Research Web 壳层前端

`app/research_web/ui_frontend/` 为 Research Workbench Web 的壳层与设计系统 React 19 + TypeScript 5.9 + Vite 7 前端源码目录。

| 路径 | 职责 |
| --- | --- |
| `src/entry.tsx` | 导出壳层版本、健康标识、`createWorkbench`、壳层子组件及 13 个基础共享组件。 |
| `src/workbench.tsx` | 挂载磨砂通透工作台（`PrimaryRail`、`SecondarySidebar`、`Topbar`、`ContextPanel`、`SettingsWorkbench`），接入原生页面插槽。 |
| `src/components.tsx` | 提供 `GlassSurface`、`GlassCard`、`GlassModal`、`Button`、`Badge`、`Field`、`SecretInput`、`Select`、`ToggleSwitch`、`SegmentedControl`、`Tabs`、`StatusBanner`、`StateView`。 |
| `src/icons.tsx` | 壳层线性图标注册器（`ShellIcon`、`hasShellIcon`）。 |
| `src/PrimaryRail.tsx` | 一级产品导航栏、品牌标识、折叠切换、全局设置与账户入口。 |
| `src/SecondarySidebar.tsx` | 会话与模块二级侧栏、工作区切换及移动抽屉。 |
| `src/Topbar.tsx` | 顶部栏、面包屑/运行状态、全局搜索与右侧上下文抽屉切换。 |
| `src/ContextPanel.tsx` | 右侧上下文面板（活动/资料/文件等标签与窄屏焦点陷阱）。 |
| `src/SettingsWorkbench.tsx` | 8 页签设置工作台（`general`、`users`、`model`、`data`、`local`、`channels`、`hot`、`docs`）与原生设置插槽宿主。 |
| `src/styles/shell.css` | 壳层基础样式，复用 `app/research_web/ui/tokens.css` 语义令牌。 |
| `vite.config.mjs` | 将 ESM 产物 `shell.js`、`shell.css` 与 `THIRD_PARTY_LICENSES.md` 输出至 `../ui/shell-dist`。 |

源码位于静态目录外。构建由独立 Node 24 与锁定 `package-lock.json` 执行，产物及 `build.json` 经 `app/research_web/shell_assets.py` 校验后由本机与网关同源提供。
