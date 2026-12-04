# 原外部情报站（`47.92.168.126`）底层数据源扒取与承接清单

> 核验时间：2026-12-04 · 目的：在前端下线硬编码明文 IP `http://47.92.168.126/vibe-research/api` 的 5 个外部 Tab 前，将其实际抓取的底层公开数据源与社媒清单完整保全，供后续并入 Research Workbench 自有 DataHub / Hot 公开源目录。

## 实测原站健康状况（2026-12-04）

- `/wsc/live`：`HTTP 502 Bad Gateway`（上游已故障）
- `/intelligence?impact=all&view=compact`：`TimeoutError`（超时）
- `/social/accounts`：全部 9 个账号均报 `TikHub HTTP 402 Insufficient balance`（原站 TikHub 余额耗尽）
- `/radar`：共登记 54 源（其中 19 个失败、51 个禁用，仅 34 个有当日输出）

## 一、12 行业公开媒体 / RSS 源（共 34 个，建议分批并入 `hot_public_sources.json` / DataHub）

| 归属研究所大组 | 原站行业分组 | 媒体 / 来源名称 | 实测样本站点 |
|---|---|---|---|
| **大科技（TMT）** | AI / 大模型 | OpenAI | `openai.com`（RWB Hot 已收录） |
| **大科技（TMT）** | AI / 大模型 | TechCrunch AI | `techcrunch.com` |
| **大科技（TMT）** | AI / 大模型 | 智东西 | `zhidx.com` |
| **大科技（TMT）** | 半导体 / 芯片 | DIGITIMES | `digitimes.com` |
| **大科技（TMT）** | 半导体 / 芯片 | EE Times | `eetimes.com` |
| **大科技（TMT）** | 半导体 / 芯片 | SemiWiki | `semiwiki.com` |
| **大科技（TMT）** | 半导体 / 芯片 | Semiconductor Engineering | `semiengineering.com` |
| **大科技（TMT）** | 科技 / 互联网 | Stratechery | `stratechery.com` |
| **大科技（TMT）** | 科技 / 互联网 | TechCrunch | `techcrunch.com` |
| **大科技（TMT）** | 科技 / 互联网 | Techmeme | `techmeme.com` |
| **大科技（TMT）** | 科技 / 互联网 | 虎嗅 | `huxiu.com` |
| **大科技（TMT）** | 科技 / 互联网 | 钛媒体 | `tmtpost.com` |
| **大制造 / 新能源** | 机器人 / 自动化 | Robotics & Automation News | `roboticsandautomationnews.com` |
| **大制造 / 新能源** | 汽车 / 新能源车 | CnEVPost | `cnevpost.com` |
| **大制造 / 新能源** | 汽车 / 新能源车 | Electrek | `electrek.co` |
| **大制造 / 新能源** | 汽车 / 新能源车 | InsideEVs | `insideevs.com` |
| **大制造 / 新能源** | 汽车 / 新能源车 | TechCrunch Transport | `techcrunch.com` |
| **大制造 / 新能源** | 航天 / 太空 | SpaceNews | `spacenews.com` |
| **能源材料与基建公用** | 能源 / 新能源 | Canary Media | `canarymedia.com` |
| **能源材料与基建公用** | 能源 / 新能源 | Energy Storage News | `energy-storage.news` |
| **能源材料与基建公用** | 能源 / 新能源 | OilPrice | `oilprice.com` |
| **能源材料与基建公用** | 能源 / 新能源 | PV Tech | `pv-tech.org` |
| **能源材料与基建公用** | 能源 / 新能源 | Utility Dive | `utilitydive.com` |
| **医药保健** | 生物医药 / 健康 | BioPharma Dive | `biopharmadive.com` |
| **医药保健** | 生物医药 / 健康 | Endpoints News | `endpoints.news` |
| **医药保健** | 生物医药 / 健康 | STAT News | `statnews.com` |
| **宏观经济 / 策略** | 财经 / 宏观 | CNBC | `cnbc.com` |
| **宏观经济 / 策略** | 财经 / 宏观 | Federal Reserve | `federalreserve.gov`（RWB Hot 已收录） |
| **宏观经济 / 策略** | 财经 / 宏观 | MarketWatch | `marketwatch.com` |
| **宏观经济 / 策略** | 财经 / 宏观 | SEC Press Releases | `sec.gov` |
| **宏观经济 / 策略** | 财经 / 宏观 | Seeking Alpha | `seekingalpha.com` |
| **宏观经济 / 策略** | 财经 / 宏观 | 东方财富资讯 / 股票 | `finance.eastmoney.com`（RWB DataHub 已原生接入） |
| **宏观经济 / 策略** | 财经 / 宏观 | 经济观察网 | `eeo.com.cn` |

## 二、社交媒体监控账号清单（共 9 个，可复用 RWB 自有 `ext_tikhub` 接入）

- **X (Twitter)**：`elonmusk`、`freearkshaw`（投研荟）、`aleabitoreddit`（白毛女神）、`tuolaji2024`（拖拉机）、`Jasonpang127`（jason）、`BabybusFL`（babybus）
- **微信公众号**：`gh_dab08be450f2`（sssgenius）、`gh_5a992589a4ed`（源深路炒家）、`gh_94dba26f8ca0`（数字生命卡兹克）

## 三、其他端点替代说明

- **见闻快讯（`/wsc/live`）**：原站已 502，RWB 已有 `get_financial_news`（财联社/东财快讯）承接，后续可按需直连华尔街见闻公开快讯接口。
- **研报记录（`/report-records`）**：原站仅为本地影刀抓取的 `alpha晨会`，RWB 已有 `search_research_reports`（岗底斯/中金点睛）与 `search_announcements`（东财公告）承接。
