# Research Workbench WorkDisk 本地存储容量评估

> 状态：`current`（2026-12-02 基线，对应实现 `app/research_web/local_store/models.py::estimate_storage_footprint`）
> 目标卷：`/Volumes/WorkDisk`（APFS，总容量 `4.1 TB` / `4,097,084,186,624 Bytes`，实测可用 `3.9 TB` / `3,870,296,064,000 Bytes`，卷 UUID `2BC466D2-FD62-4395-86AC-45CFF653BC51`）
> 隔离根目录：`/Volumes/WorkDisk/Data/RWB/market-data`（严禁混入 `~/.research-workbench/research-web` 运行时/会话目录）

## 1. 评估目标与核心口径

为支持 Research Workbench (RWB) 全市场金融与研究数据的长期本地化及幂等增量更新，本文档给出覆盖全 A 股分钟/日线行情、ETF 与公募基金、指数与全市场快照、EDB/宏观序列、财务基本面以及资讯/公告/研报/知识库文本的量化存储评估模型。

所有空间计算统一采用以下基准参数（与 Python 计算模型 `estimate_storage_footprint()` 完全一致）：

| 参数项 | 基准取值 | 说明 |
| --- | --- | --- |
| A 股标的数量 (`a_share_symbols`) | `5,580` | 参考本机 `market-cache/quotes` 实测 5,581 行沪深北股票池 |
| 年交易日数 (`trading_days_per_year`) | `242` | A 股常规年度交易日 |
| 1 分钟 K 线每日根数 (`bars_per_day_1m`) | `241` | 09:30–11:30（121 根）+ 13:00–15:00（120 根，含集合竞价/收盘帧） |
| 5 分钟 K 线每日根数 (`bars_per_day_5m`) | `48` | 4 小时连续交易时段 |
| ETF 数量 (`etf_count`) | `1,100` | 场内 ETF 主体池 |
| 公募基金数量 (`mutual_fund_count`) | `12,000` | 覆盖东财基金全市场净值与季度持仓 |
| 指数数量 (`index_daily_count` / `index_minute_top_count`) | `500` / `50` | 500 只日线指数，Top50 核心指数保存 `1m` |
| 宏观与 EDB 序列数 (`macro_series_count`) | `10,000` | 年均约 `60`–`200` 条观测/序列（含修订版本） |
| 单位换算 | `1 GB = 10^9 B` | 与 macOS / APFS `diskutil info` 十进制口径一致（`3.9 TB = 3,870 GB`） |

## 2. 存储引擎与压缩策略选择

由于当前 RWB 运行环境（Python `3.12.13`）未安装 `pyarrow` / `duckdb`，且要求零新增外部依赖、严格事务一致性与跨进程安全读取，本地存储采用 **SQLite 分区分片 + 内容寻址 `zlib` 原始字节归档** 的双层架构：

1. **分区分片 SQLite（`partitions/`）**：
   - 日线按 `(asset_category, YYYY)` 分片（如 `stock_2026.sqlite3`、`adjustment_factors_2026.sqlite3`）；
   - 分钟线按 `(cycle, YYYY_MM)` 分片（如 `minute/1m/2026_12.sqlite3`），单文件体积可控（`~1.1–1.5 GB/月`），支持单分区原子提交与断点续传；
   - 财务/基金按年分片（`financials_<YYYY>.sqlite3`），资讯/KB 文本按年分片（`text_kb_<YYYY>.sqlite3`），宏观与 EDB 序列集中存放在 `macro_edb.sqlite3`（便于多版本 PIT 修订查询）；
   - 开启 `PRAGMA journal_mode=WAL` 与写事务 `PRAGMA synchronous=FULL`，只读查询使用 `?mode=ro` + `PRAGMA busy_timeout=5000`。
2. **内容寻址原始字节库（`originals/<sha256[:2]>/<sha256>.zlib`）**：
   - 上游原始 JSON / CSV / HTML / 文本载荷经 `zlib`（默认 level 6）压缩存储；
   - 行情 JSON 实测文本重复度高（字段名、代码、日期重复），`zlib` 压缩率通常达 **6×–8×**；
   - 对高频日线/分钟线，多个标的或整批分页共享同一 `raw_hash` 原件，避免每行重复保存原始 JSON。

## 3. 分类数据表存储空间量化预估

下表给出各数据类别的行数公式、单行字段与大小口径、压缩策略及 `1 年 / 5 年 / 10 年（全历史）` 空间预估（包含 SQLite 数据页、主键与辅助 B-tree 索引及 `originals/*.zlib` 原始响应归档）：

| 数据类别 / 表 | 标的规模与年行数公式 | 单行字段与原始大小 (JSON / Flat Row) | 存储与压缩策略 | 1 年预估（压缩+索引） | 5 年预估 | 10 年 / 全历史预估 |
| --- | --- | --- | --- | --- | --- | --- |
| **A 股分钟线 `1m`** (`bars_minute`) | `5,580 × 242 × 241 ≈ 325.4M` 行/年 | `dataset_id, symbol, bar_ts, cycle, adj, o, h, l, c, vol, amt, vwap, source, raw_hash` (~380 B JSON / ~110 B 扁平行) | 按 `(1m, YYYY_MM)` 分片 SQLite + 批次原响应 `zlib` (~43–55 B/行含索引，约 6–8× vs JSON) | **~14.0–18.0 GB** | **~70.0–90.0 GB** | **~140.0–180.0 GB** (10y) |
| **A 股分钟线 `5m`** (`bars_minute`) | `5,580 × 242 × 48 ≈ 64.8M` 行/年 | 同上 (~380 B JSON / ~110 B 扁平行) | 按 `(5m, YYYY_MM)` 分片 SQLite + 原响应 `zlib` | **~2.8–3.6 GB** | **~14.0–18.0 GB** | **~28.0–36.0 GB** (10y) |
| **A 股日线与复权因子** (`bars_daily` + `adjustment_factors`) | `5,580 × 242 ≈ 1.35M` 行/年（1990 至今累计约 `24M` 行） | `date, o, h, l, c, vol, amt, tr_pct, factor, source, raw_hash` (~320 B JSON / ~95 B 扁平行) | 按年分片 `stock_<YYYY>.sqlite3` + `adjustment_factors_<YYYY>.sqlite3` + 原响应 `zlib` | **~75–95 MB** (`0.075–0.095 GB`) | **~375–475 MB** (`0.375–0.475 GB`) | **~1.5–2.2 GB**（1990 至今全历史） |
| **ETF 与公募基金** (`bars_minute` + `bars_daily` + `fund_records`) | `1,100` 只 ETF `1m`（`64.15M` 行/年）+ 日线（`266K` 行/年）+ `12,000` 只公募基金净值（`2.90M` 行/年）+ 季报持仓（`~960K` 项/年） | OHLCV + `unit_nav, cum_nav, shares, holdings_json` | 按年/月分片 SQLite + `zlib` | **~2.6–3.7 GB** | **~13.0–18.5 GB** | **~26.0–37.0 GB** (10y) |
| **指数与全市场快照** (`bars_daily` + `bars_minute` + `market_snapshots` + `trading_calendar`) | `500` 指数日线（`121K`/年）+ Top50 `1m`（`2.92M`/年）+ 成分权重（`600K`/年）+ 每日全市场快照（`5,580 × 242 ≈ 1.35M`/年） | OHLCV + 成分权重 + 广度/板块/资金流快照 | 按年分片 `index_<YYYY>.sqlite3` & `snapshots_<YYYY>.sqlite3` + `zlib` | **~0.65–0.85 GB** | **~3.2–4.2 GB** | **~6.5–8.5 GB** (10y) |
| **EDB 与宏观序列** (`macro_series`) | `~10,000` 序列 × 均值 `60`–`200` 观测/年 ≈ `600K`–`2.0M` 行/年（含修订版本） | `series_key, reference_period, release_version, business_date, value, units, basis, available_at, raw_hash` | 集中存储 `macro_edb.sqlite3` + 原字节 `zlib` | **~45–120 MB** (`0.045–0.120 GB`) | **~225–600 MB** (`0.225–0.600 GB`) | **~0.5–1.2 GB** (10y) |
| **财务基本面、估值、两融与股东** (`financial_records`) | `5,580 × 4 季 × ~100 指标 ≈ 2.23M` 项/年 + 日度估值/两融（`1.35M`/年）+ 股东/筹码 | `symbol, report_period, statement, metric, value, currency, scale, pub_date, raw_hash` | 按年分片 `financials_<YYYY>.sqlite3` + 原响应 `zlib` | **~220–360 MB** (`0.220–0.360 GB`) | **~1.1–1.8 GB** | **~2.2–3.6 GB** (10y) |
| **资讯、公告、研报与 KB 文本** (`text_items`) | 电报/新闻 `300K–700K`/年 + 公告/研报元数据 `150K`/年 + 正文 `zlib`（另计可选 PDF 原件） | `item_id, source, title, url, published_at, content_hash, body_zlib, metadata_json` (~2–6 KB 原文 -> ~0.7–2.2 KB `zlib`) | 按年分片 `text_kb_<YYYY>.sqlite3` + 内容寻址 `zlib` | **~1.5–4.0 GB**（纯文本+索引；若另存全量 PDF 约 **+45–90 GB/年**） | **~7.5–20.0 GB**（纯文本+索引） | **~15.0–40.0 GB**（纯文本+索引；含全量 PDF 约 **450–900 GB**） |

## 4. 汇总对比与 WorkDisk 容量安全性结论

### 4.1 两档部署口径汇总

| 部署口径 | 包含范围 | 1 年增量 | 5 年累计 | 10 年累计 | 占 WorkDisk 3.9 TB 可用空间比例 (10y) |
| --- | --- | --- | --- | --- | --- |
| **全市场完整口径（含 `1m`/`5m`，不含全量历史 PDF）** | 全 A 股 `1m` + `5m` + 日线复权 + ETF/公募基金 + 指数/快照 + EDB/宏观 + 财务 + 文本索引/正文 | **21.89–30.73 GB**（约 **22–31 GB/年**） | **109.45–153.62 GB**（约 **110–155 GB**） | **219.70–308.50 GB**（约 **220–310 GB**） | **5.68%–7.97%** |
| **轻量化口径（不含全市场 `1m`/`5m` 与 ETF/指数 `1m`）** | A 股日线复权（`0.075–0.095 GB/yr`；10y 按 1990 至今全历史 `1.50–2.20 GB`）+ ETF 日线/公募净值持仓（`0.52–0.93 GB/yr`）+ 指数日线/市场快照（`0.55–0.75 GB/yr`）+ EDB/宏观（`0.045–0.120 GB/yr`）+ 财务（`0.220–0.360 GB/yr`）+ 文本索引/正文（`1.50–4.00 GB/yr`） | **2.91–6.25 GB**（约 **2.9–6.3 GB/年**） | **14.55–31.25 GB** | **29.85–63.80 GB** | **0.77%–1.65%** |
| **极重度全文 PDF 归档附加项（可选）** | 若额外将全量公告/研报原始 PDF 二进制并入（默认**禁止**复制现有 `crawlers-zq-archive-20261127/pdfs/`） | `+45.0–90.0 GB` | `+225.0–450.0 GB` | `+450.0–900.0 GB` | 合计约 **17%–31%** |

### 4.2 WorkDisk（4.1 TB / 3.9 TB 可用）vs 系统盘对比

1. **macOS 系统盘不适合长期承载**：典型 MacBook / Mac mini 系统盘为 `256 GB–1 TB`，扣除系统与开发工具后，全市场 `1m` 行情仅 5–10 年即可占满系统盘并引发磁盘告警。
2. **WorkDisk 可从容承载 10 年全市场数据**：
   - WorkDisk 实测总容量 `4.1 TB`、当前可用空间 `3.9 TB`（`3,870 GB`），即使同时保留现有的 `legacy-20261127`（`66 GiB`）、`git-safety`（`3.0 GiB`）与 `crawlers-zq-archive-20261127`（`2.9 GiB`），10 年全市场结构化 + 分钟线 + 文本正文（`219.70–308.50 GB`）仅占可用空间的 **5.68%–7.97%**；
   - 若采用轻量化口径（日线 + 基本面 + 宏观 + 文本），10 年仅占 **0.77%–1.65%**（`29.85–63.80 GB`）；
   - 存储守护层 `verify_workdisk_root` 默认强制 `2 GiB` 可用空间安全水位线与 APFS + 卷 UUID (`2BC466D2-FD62-4395-86AC-45CFF653BC51`) 校验，在磁盘未挂载或余量不足时立即失败关闭（`aborted_workdisk`），绝不静默回落写入系统盘或 `~/.research-workbench`。

## 5. 与 Python 模型的一致性核验

本评估模型的确定性参数化实现位于 `app/research_web/local_store/models.py::estimate_storage_footprint()`。后续在 M3 通过 `rwb local-data estimate [--json]` 输出的估算表与本文档保持同一套计算公式与参数口径，用于容量巡检与自动化验证。
