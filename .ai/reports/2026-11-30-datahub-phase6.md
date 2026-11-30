# DataHub Phase 6 实测

<!-- architecture-review {"group":"datahub","structure":"unchanged","reason":"在现有 external_data 来源目录及适配器内加入岗底斯文本、Golddata 和 Forex Factory 三个有界查询，复用 Broker、查询及冻结存储。","diagrams":[]} -->
<!-- architecture-review {"group":"inbound-mcp-readonly","structure":"unchanged","reason":"在现有七域目录登记四个业务工具，复用授权、所属 Host、查询提交及快照读取。","diagrams":[]} -->
<!-- architecture-review {"group":"verification-workflow","structure":"unchanged","reason":"新适配器和手册生成产物加入既有检查差异集合，复用原 macOS Bootstrap 和 MCP/DataHub 回归。","diagrams":[]} -->

macOS Mac mini 上在独立数据目录启动进程内 RWB MCP 网关及 Host 路由。用有效的
`rwb.data.configured` 授权调用 `tools/list`、四个业务工具及 `rwb_datahub_status`。
上游使用真实网络，岗底斯复用已配置的连接。临时快照读取完毕后随隔离目录回收。

| 工具 | 查询 | 结果 | DataHub 查询 ID |
| --- | --- | --- | --- |
| `search_announcements` | 600519.SH，11 月 1–30 日 | 3/3。贵州茅台第五届董事会 2026 年度第八次会议决议公告，上海证券交易所，11 月 27 日 17:50:51 发布，公告日期 11 月 28 日 | `8426b620-3132-431a-9fdb-20a3eff5d49c` |
| `get_stock_news` | 600519.SH，limit 10 | 10 条。人民财讯《贵州茅台2026年中期利润分配方案：拟10派256元》，11 月 27 日 17:43:00，[原文](http://finance.eastmoney.com/a/202611273941785531.html) | `e5c28570-1fe1-47b1-8aad-e6ca325bf86e` |
| `search_research_reports` | 600519.SH，11 月 1–30 日，limit 3 | 3/41，下一页偏移 3。华创证券《贵州茅台(600519)重大事项点评：分红超额兑现 改革持续深化》，11 月 30 日 08:58:28 发布 | `a15848ee-1b4c-4052-aa2c-82ea5b724c14` |
| `get_economic_calendar` | 11 月 29 日至 12 月 4 日 | 106 条。9 个币种及跨市场事件，包括 OPEC-JMMC Meetings，11 月 29 日 05:15 UTC−05:00 | `153b86e9-9c8f-4575-8b9a-01485bee6b07` |

四次成功回执均为 `completed` 和 `data_success=true`。研报并发试跑曾触及既有查询限时，
随后单独实取在约 8.6 秒完成。研报与公告样本源未附原件链接。日历为当周聚合排期。
常驻服务和正式 WeKnora 客户端的验收为 `NOT_RUN`，Windows／Linux 原生验收为 `NOT_RUN`。
