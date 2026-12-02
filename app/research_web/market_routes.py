"""Read-only market collector status witness and portfolio decision routes."""

from __future__ import annotations

import json

from fastapi import APIRouter, Request
from starlette.responses import JSONResponse

from core.observability import get_logger

from .market_portfolio import MAX_IMPORT_BYTES, PortfolioStore
from .market_service import MarketError

log = get_logger(__name__)
router = APIRouter(prefix="/api/research/market", tags=["market"])


def _failure(exc: MarketError) -> JSONResponse:
    log.warning("market_request_rejected", code=exc.code)
    return JSONResponse(
        status_code=exc.status, content={"error": {"code": exc.code, "message": exc.message}}
    )


@router.get("")
async def overview(request: Request):
    market = request.app.state.research.market
    if hasattr(market, "witness_overview"):
        return market.witness_overview()
    data = market.overview()
    return {"inflight": data.get("inflight", []), "market_state": data.get("market_state")}


@router.get("/portfolios")
async def portfolios(request: Request):
    try:
        return request.app.state.research.market.portfolios()
    except MarketError as exc:
        return _failure(exc)


@router.get("/portfolios/readiness")
async def portfolio_readiness():
    return PortfolioStore.readiness()


async def _import_body(request: Request) -> dict:
    raw = bytearray()
    try:
        async for chunk in request.stream():
            raw.extend(chunk)
            if len(raw) > MAX_IMPORT_BYTES:
                raise MarketError("market_portfolio_too_large", "持仓导入超过容量限制。", 413)
        body = json.loads(raw)
        if not isinstance(body, dict):
            raise TypeError("invalid_body")
        return body
    except (ValueError, TypeError, RecursionError) as exc:
        raise MarketError("market_portfolio_invalid", "持仓请求格式无效。") from exc


@router.post("/portfolios/preview")
async def preview_portfolio(request: Request):
    try:
        market = request.app.state.research.market
        return PortfolioStore(market.root, now=market.now).preview(await _import_body(request))
    except MarketError as exc:
        return _failure(exc)


@router.post("/portfolios", status_code=201)
async def commit_portfolio(request: Request):
    try:
        body = await _import_body(request)
        if set(body) != {"confirmation_token"}:
            raise MarketError("market_portfolio_confirmation_invalid", "请使用预览确认标识。", 409)
        market = request.app.state.research.market
        return PortfolioStore(market.root, now=market.now).commit(body["confirmation_token"])
    except MarketError as exc:
        return _failure(exc)
