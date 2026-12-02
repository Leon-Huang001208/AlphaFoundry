"""Fixed-origin, bounded, credential-free intelligence DataHub adapter contracts."""

import asyncio

import httpx
import pytest
from fastapi.testclient import TestClient

from app.research_web.datahub import DataHub, providers_intel
from app.research_web.main import create_app
from app.research_web.store import Store, StoreError


def test_legacy_intel_routes_retired(tmp_path, monkeypatch):
    monkeypatch.setenv("RESEARCH_WEB_ROOT", str(tmp_path))
    app = create_app()
    with TestClient(app) as client:
        for path in ("overview", "radar", "news?code=600519", "announcements?code=600519"):
            assert client.get(f"/api/research/intel/{path}").status_code == 404


@pytest.mark.parametrize(
    ("arguments", "remote"),
    [
        ({"feed": "overview", "impact": "high"}, "/intelligence?impact=high&view=compact"),
        ({"feed": "story_focus"}, "/intelligence/story-focus"),
        ({"feed": "breakfast_focus"}, "/intelligence/breakfast-focus"),
        ({"feed": "event_detail", "event_id": "evt_123"}, "/intelligence/events/evt_123"),
        ({"feed": "reports", "limit": 20, "offset": 40}, "/report-records?limit=20&offset=40"),
        ({"feed": "report_detail", "report_id": "report-123"}, "/report-records/report-123"),
        ({"feed": "radar"}, "/radar"),
        ({"feed": "wsc", "cursor": "a+b="}, "/wsc/live?cursor=a%2Bb%3D"),
        ({"feed": "social"}, "/social/accounts"),
        ({"feed": "news", "code": "600519"}, "/news?code=600519"),
        ({"feed": "announcements", "code": "600519"}, "/announcements?code=600519"),
    ],
)
def test_only_fixed_get_endpoints_without_credentials(tmp_path, monkeypatch, arguments, remote):
    monkeypatch.setenv("RESEARCH_WEB_ROOT", str(tmp_path))
    calls = []

    def respond(request):
        calls.append(request)
        return httpx.Response(200, json={"data": {"items": []}})

    app = create_app()
    with TestClient(app) as client:
        app.state.research.datahub = DataHub(
            app.state.research.store, transport=httpx.MockTransport(respond)
        )
        response = client.post(
            "/api/research/data/tools/get_intel_feed/execute",
            json={"scope": "intel", "arguments": arguments, "refresh": True},
            headers={"Authorization": "Bearer local-secret", "Cookie": "session=private"},
        )
    assert response.status_code == 200
    body = response.json()
    assert body["data_success"] is True
    assert body["payload"] == {"items": []}
    assert str(calls[0].url) == providers_intel.UPSTREAM + remote
    assert calls[0].method == "GET"
    assert "authorization" not in calls[0].headers
    assert "cookie" not in calls[0].headers


@pytest.mark.parametrize(
    "arguments",
    [
        {"feed": "overview", "impact": "arbitrary"},
        {"feed": "reports", "limit": 51},
        {"feed": "reports", "offset": -1},
        {"feed": "event_detail", "event_id": "a.b"},
        {"feed": "news", "code": "60051"},
        {"feed": "news", "code": "abc123"},
        {"feed": "announcements", "code": "0000010"},
        {"feed": "wsc", "cursor": "x" * 257},
    ],
)
def test_parameters_fail_before_network(tmp_path, arguments):
    calls = []

    def respond(request):
        calls.append(request)
        return httpx.Response(200, json={"data": {"items": []}})

    hub = DataHub(Store(tmp_path), transport=httpx.MockTransport(respond))
    with pytest.raises(StoreError):
        asyncio.run(hub.query_system("intel", "get_intel_feed", arguments))
    assert not calls


@pytest.mark.parametrize(
    ("upstream", "code"),
    [
        (httpx.Response(401, json={"secret": "not exposed"}), "intel_upstream_unavailable"),
        (httpx.Response(404, json={}), "intel_not_found"),
        (httpx.Response(200, text="<html>not JSON</html>"), "intel_invalid_response"),
        (httpx.Response(200, json={"data": None}), "intel_invalid_response"),
        (httpx.ReadTimeout("private upstream detail"), "intel_upstream_timeout"),
        (httpx.ConnectError("private address"), "intel_upstream_unavailable"),
    ],
)
@pytest.mark.asyncio
async def test_safe_upstream_errors_through_datahub(tmp_path, upstream, code):
    def respond(_request):
        if isinstance(upstream, Exception):
            raise upstream
        return upstream

    hub = DataHub(Store(tmp_path), transport=httpx.MockTransport(respond))
    result = await hub.query_system("intel", "get_intel_feed", {"feed": "radar"}, refresh=True)
    assert result["data_success"] is False
    assert code in result["limitations"]
    assert "private" not in str(result) and "secret" not in str(result)


@pytest.mark.asyncio
async def test_bounded_response_and_array_payload(tmp_path, monkeypatch):
    def respond(_request):
        return httpx.Response(200, json={"data": [{"title": "公开新闻"}]})

    hub = DataHub(Store(tmp_path), transport=httpx.MockTransport(respond))
    ok = await hub.query_system("intel", "get_intel_feed", {"feed": "radar"}, refresh=True)
    assert ok["data_success"] is True
    assert ok["provider_metadata"]["payload"] == [{"title": "公开新闻"}]
    monkeypatch.setattr(providers_intel, "RESPONSE_LIMIT", 4)
    too_large = await hub.query_system("intel", "get_intel_feed", {"feed": "radar"}, refresh=True)
    assert too_large["data_success"] is False
    assert "intel_response_too_large" in too_large["limitations"]
