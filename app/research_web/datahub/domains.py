"""Wind-aligned business domains; the domain is the catalog skeleton, not a tool prefix."""

from __future__ import annotations

import re
from collections.abc import Iterable
from dataclasses import dataclass
from types import MappingProxyType
from typing import Literal

from core.observability import get_logger

log = get_logger(__name__)

AvailabilityStatus = Literal["available", "credential_required", "qa_only", "planned"]
DomainStatus = Literal["available", "credential_required", "qa_only", "planned", "reserved"]
_ALLOWED_DOMAIN_STATUSES = frozenset(
    {"available", "credential_required", "qa_only", "planned", "reserved"}
)
_ID = re.compile(r"^[a-z][a-z0-9_]{0,47}$")


@dataclass(frozen=True)
class BusinessDomain:
    """One Wind business directory with an explicit, ordered tool inventory."""

    id: str
    name: str
    description: str
    tools: tuple[str, ...]
    status: DomainStatus

    def __post_init__(self) -> None:
        if not _ID.fullmatch(self.id):
            raise ValueError("invalid_domain_id")
        if not self.name.strip() or not self.description.strip():
            raise ValueError("invalid_domain_metadata")
        if self.status not in _ALLOWED_DOMAIN_STATUSES:
            raise ValueError("invalid_domain_status")
        if len(set(self.tools)) != len(self.tools):
            raise ValueError("duplicate_domain_tool")
        if self.status == "reserved" and self.tools:
            raise ValueError("reserved_domain_has_tools")


DOMAINS: tuple[BusinessDomain, ...] = (
    BusinessDomain(
        id="stock_data",
        name="股票数据",
        description="A 股与港美股条件筛选、行情指标、日/分/复权 K 线、快照、基本档案、财务、股东、事件、技术指标及风险度量。",
        tools=(
            "search_stocks",
            "get_stock_price_indicators",
            "get_stock_kline",
            "get_stock_quote",
            "get_stock_basicinfo",
            "get_stock_fundamentals",
            "get_stock_equity_holders",
            "get_stock_events",
            "get_stock_technicals",
            "get_risk_metrics",
            "get_stock_financials",
            "get_stock_market_snapshot",
            "get_stock_limit_up_pool",
            "get_stock_billboard",
            "get_stock_company_profile",
            "get_stock_fund_flow",
            "get_stock_margin_trading",
            "search_assets",
            "get_trading_calendar",
        ),
        status="available",
    ),
    BusinessDomain(
        id="fund_data",
        name="基金数据",
        description="基金筛选、行情指标、K 线、实时/分钟报价、基金档案、财务/净值、持仓、业绩、持有人、基金公司信息与综合详情。",
        tools=(
            "search_funds",
            "get_fund_price_indicators",
            "get_fund_kline",
            "get_fund_quote",
            "get_fund_info",
            "get_fund_financials",
            "get_fund_holdings",
            "get_fund_performance",
            "get_fund_holders",
            "get_fund_company_info",
            "get_fund_detail",
        ),
        status="available",
    ),
    BusinessDomain(
        id="index_data",
        name="指数与板块数据",
        description="沪深及全球指数行情指标、K 线、最新与分钟报价、基本档案、板块成分、基本面估值、技术面资金流与行业分类。",
        tools=(
            "get_index_price_indicators",
            "get_index_kline",
            "get_index_quote",
            "get_index_basicinfo",
            "get_index_fundamentals",
            "get_index_technicals",
            "get_industry_classification_snapshot",
        ),
        status="available",
    ),
    BusinessDomain(
        id="bond_data",
        name="债券数据",
        description="债券基本档案、发债主体信息、债券行情估值与发债主体财务数据（需已配置供应商）。",
        tools=(
            "get_bond_basicinfo",
            "get_bond_issuer_info",
            "get_bond_market_data",
            "get_bond_financial_data",
        ),
        status="credential_required",
    ),
    BusinessDomain(
        id="financial_docs",
        name="公告、新闻与研究文档",
        description="公司公告、财经电报与快讯、股票披露正文、关联资讯、内资研报及 Golddata 情报雷达。",
        tools=(
            "get_company_announcements",
            "get_financial_news",
            "get_stock_disclosure",
            "search_announcements",
            "get_stock_news",
            "search_research_reports",
            "read_research_report",
            "get_earnings_transcript",
            "get_intel_feed",
        ),
        status="available",
    ),
    BusinessDomain(
        id="economic_data",
        name="宏观与行业数据",
        description="Wind 宏观 EDB/框架大宗宏观指标、中美及世界银行宏观序列、跨市场财经日历与官方发布日程。",
        tools=("get_economic_data", "get_economic_series", "get_economic_calendar"),
        status="available",
    ),
    BusinessDomain(
        id="analytics_data",
        name="通用结构化取数",
        description="受严格参数校验约束的只读单表查询与已配置外部结构化取数。",
        tools=("get_financial_data",),
        status="credential_required",
    ),
    BusinessDomain(
        id="derivatives_data",
        name="衍生品与大宗商品",
        description="期货合约搜索、期货日线行情与结算价、期货持仓/仓单/基差与国债 CTD、期权链与隐含波动率及大宗商品现货与官方供需库存。",
        tools=(
            "search_derivatives",
            "get_futures_kline",
            "get_futures_positions",
            "get_option_chain",
            "get_commodity_spot",
            "get_commodity_fundamentals",
        ),
        status="available",
    ),
    BusinessDomain(
        id="industry_alt_data",
        name="产业链与另类数据",
        description="AI 与半导体七层供应链景气度指标、预测市场事件概率（Polymarket）及海外基金资金流（ICI）。",
        tools=(
            "get_industry_chain_metrics",
            "get_prediction_market_odds",
            "get_global_fund_flows",
        ),
        status="available",
    ),
)


def _catalog_index(domain_catalog: Iterable[BusinessDomain]) -> dict[str, BusinessDomain]:
    index: dict[str, BusinessDomain] = {}
    owners: dict[str, str] = {}
    for item in domain_catalog:
        if item.id in index:
            raise ValueError("duplicate_domain_id")
        index[item.id] = item
        for tool in item.tools:
            if tool in owners:
                raise ValueError("duplicate_tool_ownership")
            owners[tool] = item.id
    return index


_BY_ID = MappingProxyType(_catalog_index(DOMAINS))


def _owner_map(
    task_names: Iterable[str] | None = None,
    domain_catalog: Iterable[BusinessDomain] = DOMAINS,
) -> dict[str, str]:
    """Return tool -> domain, rejecting orphans and duplicate ownership."""

    index = _catalog_index(domain_catalog)
    owners: dict[str, str] = {}
    for item in index.values():
        for tool in item.tools:
            owners[tool] = item.id
    if task_names is None:
        return owners
    registered = set(task_names)
    missing = sorted(set(owners) - registered)
    orphaned = sorted(registered - set(owners))
    if missing:
        raise ValueError(f"unknown_domain_tools:{','.join(missing)}")
    if orphaned:
        raise ValueError(f"unowned_business_tools:{','.join(orphaned)}")
    return owners


def validate_domains(
    task_names: Iterable[str],
    domain_catalog: Iterable[BusinessDomain] = DOMAINS,
) -> None:
    """Validate the catalog against the registered tool names."""

    try:
        _owner_map(task_names, domain_catalog)
    except ValueError as exc:
        log.error("business_domain_catalog_invalid", reason=str(exc))
        raise


def domains() -> tuple[BusinessDomain, ...]:
    return DOMAINS


def domain(domain_id: str) -> BusinessDomain:
    try:
        return _BY_ID[domain_id]
    except KeyError:
        raise KeyError("unknown_business_domain") from None


def tools_in(domain_id: str) -> tuple[str, ...]:
    return domain(domain_id).tools


def domain_of(tool: str) -> str:
    try:
        return _owner_map()[tool]
    except KeyError:
        raise KeyError("unknown_business_tool") from None


def domain_availability(domain_id: str) -> AvailabilityStatus:
    """Roll up tool availability states into the domain's effective availability."""
    from .task_contracts import tool_availability

    item = domain(domain_id)
    statuses = [tool_availability(tool_name) for tool_name in item.tools]
    for candidate in ("available", "credential_required", "qa_only", "planned"):
        if candidate in statuses:
            return candidate
    return "planned"
