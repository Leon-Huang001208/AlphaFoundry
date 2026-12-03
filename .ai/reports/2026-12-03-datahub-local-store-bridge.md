# DataHub LocalDataReader Bridge & Documentation Center Sync (2026-12-03)

本记录说明 `LocalDataReader` 新增 `market_intraday`（含 `[begin, end]` 分钟线窗口过滤）与 `fund_data` 带后缀基金代码命中衔接，以及 PyTorch 风格文档中心同步收录 WorkDisk 本地行情仓与 `rwb resident deploy` 的架构结构评审结论。

## Architecture Review Decisions

<!-- architecture-review {"group":"datahub","structure":"unchanged","reason":"Extend LocalDataReader._resolve_targets and _filter_target_records inside app/research_web/local_store/reader.py to bridge market_intraday (stock/etf minute bars with [begin, end] timestamp windowing) and suffixed fund codes (e.g. 510300.SH -> 510300) onto existing canonical local_store tables without altering DataHub runtime boundaries, authorization gates, or schema contracts.","diagrams":[]} -->

<!-- architecture-review {"group":"documentation","structure":"unchanged","reason":"Fix split_mcp_reference in scripts/documentation_center.py so the Wind 7-domain card grid (<div class=\"mcp-domain-grid\">) is inserted as raw HTML between rendered Markdown sections instead of being HTML-escaped; sync reference-data.md, design-weknora-datahub.md, and operations-guide.md without changing static output topology or CSP rules.","diagrams":[]} -->
