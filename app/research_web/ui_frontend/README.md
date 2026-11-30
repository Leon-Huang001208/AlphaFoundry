# Research Web 壳层前端

`app/research_web/ui_frontend/` 为 Research Workbench Web 的壳层与设计系统 React 19 + TypeScript 5.9 + Vite 7 前端源码目录。

| 路径 | 职责 |
| --- | --- |
| `src/entry.tsx` | 导出壳层版本、健康标识与 `mountResearchShell` 挂载入口。 |
| `src/styles/shell.css` | 壳层基础样式，复用 `app/research_web/ui/tokens.css` 语义令牌。 |
| `vite.config.mjs` | 将 ESM 产物 `shell.js`、`shell.css` 与 `THIRD_PARTY_LICENSES.md` 输出至 `../ui/shell-dist`。 |

源码位于静态目录外。构建由独立 Node 24 与锁定 `package-lock.json` 执行，产物及 `build.json` 经 `app/research_web/shell_assets.py` 校验后由本机与网关同源提供。
