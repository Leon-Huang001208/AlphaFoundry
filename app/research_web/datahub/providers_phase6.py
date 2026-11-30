"""Source-qualified projections for stock documents and economic schedules."""

import json
from datetime import date, datetime
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

from .providers import ProviderError, cn_stock_identity

DOCUMENT_OPERATIONS = {
    "查询A股公告列表": ("announcementId", "announcementDate"),
    "查询内资研报列表": ("reportId", "reportDate"),
}
STOCK_NEWS = ("ext_golddata", "stock-news")
ECONOMIC_CALENDAR = ("ext_forexfactory", "economic-calendar")
SHANGHAI = ZoneInfo("Asia/Shanghai")


def _title(item, key):
    value = item.get(key)
    if not isinstance(value, str) or not value.strip():
        raise ProviderError("phase6_title_missing")
    return value


def _http_url(value):
    if not isinstance(value, str) or not value:
        return None
    url = urlsplit(value)
    return value if url.scheme in {"http", "https"} and url.hostname and not url.username else None


def _day(value):
    if not isinstance(value, str):
        raise ProviderError("phase6_date_invalid")
    parsed = date.fromisoformat(value)
    if value != parsed.isoformat():
        raise ProviderError("phase6_date_invalid")
    return parsed


def _publication(value):
    if not isinstance(value, str) or len(value) < 16 or value[10] not in {" ", "T"}:
        raise ProviderError("finance_document_publication_invalid")
    try:
        published = datetime.fromisoformat(value)
    except ValueError as exc:
        raise ProviderError("finance_document_publication_invalid") from exc
    if published.tzinfo is None:
        return published.date(), value
    local = published.astimezone(SHANGHAI)
    return local.date(), local.isoformat()


def calendar_window(args):
    first, last = _day(args.get("start_date")), _day(args.get("end_date"))
    if not 0 <= (last - first).days < 31:
        raise ProviderError("phase6_date_window_invalid")
    return first, last


def document_request(arguments):
    args = arguments.get("arguments")
    if (
        set(arguments) != {"operation", "arguments"}
        or not isinstance(args, dict)
        or set(args) != {"securityList", "startTime", "endTime", "from", "size"}
    ):
        raise ProviderError("finance_document_arguments_invalid")
    assets, offset, limit = args["securityList"], args["from"], args["size"]
    if (
        not isinstance(assets, list)
        or len(assets) != 1
        or cn_stock_identity(assets[0]) != assets[0]
        or type(offset) is not int
        or offset < 0
        or type(limit) is not int
        or not 1 <= limit <= 50
    ):
        raise ProviderError("finance_document_arguments_invalid")
    start, end = args["startTime"], args["endTime"]
    if not isinstance(start, str) or not isinstance(end, str):
        raise ProviderError("finance_document_arguments_invalid")
    first, last = calendar_window({"start_date": start[:10], "end_date": end[:10]})
    if start != f"{first} 00:00:00" or end != f"{last} 23:59:59":
        raise ProviderError("finance_document_arguments_invalid")
    return assets[0], first, last, offset, limit


def project_documents(value, operation, request):
    asset, first, last, offset, limit = request
    business = value.get("data")
    if not isinstance(business, dict) or not (
        (business.get("code") == "000000" and business.get("status") is True)
        or (business.get("code") == 200 and "status" not in business)
    ):
        raise ProviderError("finance_mcp_vendor_failed")
    data = business.get("data")
    if not isinstance(data, dict):
        raise ProviderError("finance_document_payload_invalid")
    total, items = data.get("total"), data.get("list")
    if (
        type(total) is not int
        or total < 0
        or not isinstance(items, list)
        or len(items) != min(limit, max(total - offset, 0))
        or any(not isinstance(item, dict) for item in items)
    ):
        raise ProviderError("finance_document_page_invalid")
    id_key, date_key = DOCUMENT_OPERATIONS[operation]
    rows, seen = [], set()
    for item in items:
        item_id, published = item.get(id_key), item.get("publishTime")
        if type(item_id) not in {str, int} or not str(item_id).strip() or str(item_id) in seen:
            raise ProviderError("finance_document_identity_invalid")
        day, published = _publication(published)
        if not first <= day <= last:
            raise ProviderError("finance_document_publication_outside_window")
        if id_key == "announcementId":
            matches = item.get("securityCode") == asset
            publisher = item.get("sourceName")
        else:
            securities = item.get("securityList")
            matches = isinstance(securities, list) and any(
                isinstance(security, dict) and security.get("securityCode") == asset
                for security in securities
            )
            publisher_data = item.get("publisher")
            publisher = (
                publisher_data.get("brokerName") if isinstance(publisher_data, dict) else None
            )
        if not matches:
            raise ProviderError("finance_document_asset_mismatch")
        seen.add(str(item_id))
        rows.append(
            {
                "id": str(item_id),
                "asset": asset,
                "title": _title(item, "title"),
                "document_date": _day(item.get(date_key)).isoformat(),
                "published_at": published,
                "publication_timezone": "Asia/Shanghai",
                "publisher": publisher,
                "summary": item.get("brief"),
                "url": _http_url(item.get("url")),
            }
        )
    return rows, total


def public_request(source, dataset, args):
    if (source, dataset) == STOCK_NEWS:
        from ..qa_acceptance import SOURCE_ERROR, acceptance_enabled

        if acceptance_enabled():
            raise ProviderError(SOURCE_ERROR)
        params = args.get("params", {})
        code = params.get("code")
        if set(args) != {"params"} or set(params) != {"code"} or not isinstance(code, str):
            raise ProviderError("stock_news_arguments_invalid")
        if cn_stock_identity(code).split(".")[0] != code:
            raise ProviderError("stock_news_arguments_invalid")
        return args, code
    if (source, dataset) == ECONOMIC_CALENDAR:
        filters = args.get("query", {})
        if set(args) != {"query"} or set(filters) != {"start_date", "end_date"}:
            raise ProviderError("economic_calendar_arguments_invalid")
        return {}, calendar_window(filters)
    return args, None


def project_news(raw, code):
    payload = json.loads(raw)
    if isinstance(payload, dict):
        if (
            payload.get("success") is False
            or payload.get("status") is False
            or payload.get("error")
            or payload.get("code") not in (None, 0, 200, "0", "200")
        ):
            raise ProviderError("stock_news_upstream_failed")
        payload = payload.get("data")
    if not isinstance(payload, list) or any(not isinstance(item, dict) for item in payload):
        raise ProviderError("stock_news_payload_invalid")
    rows = []
    asset = cn_stock_identity(code)
    for item in payload:
        if str(item.get("关键词")) != code:
            raise ProviderError("stock_news_asset_mismatch")
        rows.append(
            {
                "asset": asset,
                "title": _title(item, "新闻标题"),
                "published_at": item.get("发布时间"),
                "publisher": item.get("文章来源"),
                "summary": item.get("新闻内容"),
                "url": _http_url(item.get("新闻链接")),
            }
        )
    return rows


def project_calendar(raw, window):
    payload = json.loads(raw)
    if not isinstance(payload, list) or not payload:
        raise ProviderError("economic_calendar_payload_invalid")
    first, last = window
    rows, dates = [], []
    for item in payload:
        if not isinstance(item, dict):
            raise ProviderError("economic_calendar_payload_invalid")
        timestamp, currency = item.get("date"), item.get("country")
        if not isinstance(timestamp, str) or not isinstance(currency, str) or not currency:
            raise ProviderError("economic_calendar_event_invalid")
        when = datetime.fromisoformat(timestamp)
        if when.utcoffset() is None:
            raise ProviderError("economic_calendar_timezone_missing")
        day = when.date()
        dates.append(day)
        row = {
            "date": day.isoformat(),
            "scheduled_at": timestamp,
            "title": _title(item, "title"),
            "currency": currency,
            "impact": item.get("impact"),
            "forecast": item.get("forecast") or None,
            "previous": item.get("previous") or None,
        }
        if first <= day <= last:
            rows.append(row)
    return rows, (min(dates), max(dates))
