"""Contracts for packaged shell frontend assets, manifest verification, and serving."""

from __future__ import annotations

import json
from types import SimpleNamespace

import httpx
import pytest
from fastapi.testclient import TestClient

from app.research_web import main as main_module
from app.research_web import shell_assets
from app.research_web.multiuser.accounts import AccountStore
from app.research_web.multiuser.gateway import create_gateway


def _make_shell_bundle(component_root, *, marker: str = "shell-v1"):
    source = component_root / shell_assets.SHELL_FRONTEND
    (source / "src").mkdir(parents=True, exist_ok=True)
    (source / "package.json").write_text('{"name":"rwb-ui-shell"}', encoding="utf-8")
    (source / "package-lock.json").write_text('{"lockfileVersion":3}', encoding="utf-8")
    (source / "src" / "entry.tsx").write_text(
        f"export const SHELL_HEALTH_MARKER = '{marker}';\n", encoding="utf-8"
    )
    assets = component_root / shell_assets.SHELL_ASSET_PATH
    assets.mkdir(parents=True, exist_ok=True)
    payloads = {
        "shell.js": f"export const marker = '{marker}';\n",
        "shell.css": ".rwb-shell-root { color: var(--text); }\n",
        "THIRD_PARTY_LICENSES.md": f"# Licenses ({marker})\n",
    }
    for name, body in payloads.items():
        (assets / name).write_text(body, encoding="utf-8")
    manifest = shell_assets.shell_build_manifest(source, assets)
    (assets / shell_assets.SHELL_MANIFEST).write_text(
        json.dumps(manifest, sort_keys=True), encoding="utf-8"
    )
    return source, assets, manifest


def test_shell_assets_root_validates_manifest_and_wheel_fallback(tmp_path, monkeypatch):
    component = tmp_path / "checkout/app/research_web"
    source = component / shell_assets.SHELL_FRONTEND
    source.mkdir(parents=True)
    (source / "package.json").write_text("{}", encoding="utf-8")
    with pytest.raises(ValueError, match="^shell_dependency_lock_missing$"):
        shell_assets.shell_source_files(source)
    (source / "package-lock.json").write_text('{"lockfileVersion":3}', encoding="utf-8")

    wheel_root = tmp_path / "wheel/app/research_web"
    assets = wheel_root / shell_assets.SHELL_ASSET_PATH
    assets.mkdir(parents=True)
    for name in shell_assets.SHELL_BUNDLE_FILES:
        (assets / name).write_text(name, encoding="utf-8")
    (assets / shell_assets.SHELL_MANIFEST).write_text(
        json.dumps(shell_assets.shell_build_manifest(source, assets)), encoding="utf-8"
    )
    monkeypatch.setattr(
        shell_assets, "distribution", lambda _name: SimpleNamespace(locate_file=lambda _: assets)
    )
    assert shell_assets.shell_assets_root(wheel_root) == assets
    assert shell_assets.shell_assets_root(component) == assets
    assert shell_assets.shell_assets_diagnostic(component) == {
        "status": "assets_ready",
        "assets_ready": True,
    }

    (source / "package-lock.json").write_text('{"lockfileVersion":3,"v":2}', encoding="utf-8")
    assert shell_assets.shell_assets_root(component) is None
    (assets / "shell.js").write_text("tampered", encoding="utf-8")
    assert shell_assets.shell_assets_root(wheel_root) is None
    assert shell_assets.shell_assets_diagnostic(component) == {
        "status": "assets_missing_or_invalid",
        "assets_ready": False,
    }


def test_main_serves_shell_dist_with_strict_csp_and_blocks_traversal(tmp_path, monkeypatch):
    component = tmp_path / "app/research_web"
    ui_dir = component / "ui"
    ui_dir.mkdir(parents=True)
    (ui_dir / "index.html").write_text(
        "<html>Research Workbench · Research</html>", encoding="utf-8"
    )
    (ui_dir / "app.mjs").write_text("const defaultCatalogNames = [];\n", encoding="utf-8")
    _source, assets, _manifest = _make_shell_bundle(component, marker="main-marker")
    monkeypatch.setattr(main_module, "UI", ui_dir)
    monkeypatch.setattr(
        shell_assets,
        "distribution",
        lambda _name: SimpleNamespace(locate_file=lambda _: tmp_path / "missing"),
    )

    client = TestClient(main_module.create_app())
    js_response = client.get("/static/shell-dist/shell.js")
    assert js_response.status_code == 200
    assert "main-marker" in js_response.text
    assert "javascript" in js_response.headers["content-type"]
    assert "script-src 'self'" in js_response.headers["content-security-policy"]
    assert client.get("/static/shell-dist/shell.css").status_code == 200
    assert client.get("/static/shell-dist/THIRD_PARTY_LICENSES.md").status_code == 200
    assert client.get("/static/shell-dist/build.json").status_code == 200

    for bad_path in (
        "/static/shell-dist/unknown.js",
        "/static/shell-dist/sub/shell.js",
        "/static/shell-dist/%2e%2e/app.mjs",
    ):
        resp = client.get(bad_path)
        assert resp.status_code == 404, bad_path
        assert resp.json() == {"error": {"code": "not_found"}}

    # Tampered bundle invalidates shell_assets_root -> 503 shell_assets_unavailable.
    (assets / "shell.js").write_text("tampered", encoding="utf-8")
    broken_client = TestClient(main_module.create_app())
    broken = broken_client.get("/static/shell-dist/shell.js")
    assert broken.status_code == 503
    assert broken.json() == {"error": {"code": "shell_assets_unavailable"}}


def test_gateway_serves_shell_dist_with_allowlist_and_primary_user_routing(tmp_path, monkeypatch):
    from app.research_web.multiuser import gateway as gateway_module

    current_component = tmp_path / "current/app/research_web"
    current_ui = current_component / "ui"
    current_ui.mkdir(parents=True)
    (current_ui / "index.html").write_text(
        '<script src="/static/app.mjs"></script>', encoding="utf-8"
    )
    (current_ui / "server").mkdir()
    _make_shell_bundle(current_component, marker="current-shell")

    primary_component = tmp_path / "primary/app/research_web"
    primary_ui = primary_component / "ui"
    primary_ui.mkdir(parents=True)
    (primary_ui / "index.html").write_text(
        '<script src="/static/app.mjs"></script>', encoding="utf-8"
    )
    _make_shell_bundle(primary_component, marker="primary-shell")

    store = AccountStore(tmp_path / "server")
    admin = store.create_user("admin", "a safe admin password", role="admin")
    alice = store.create_user("alice", "a safe alice password")

    class Pool:
        def __init__(self, primary_id: str):
            self.primary_user_id = primary_id
            self.primary_ui = primary_ui

        async def backend_for(self, user_id):
            return SimpleNamespace(url="http://127.0.0.1:19999", key=user_id)

        async def stop(self, user_id):
            pass

        async def close(self):
            pass

    monkeypatch.setattr(gateway_module, "UI", current_ui)
    monkeypatch.setattr(
        shell_assets,
        "distribution",
        lambda _name: SimpleNamespace(locate_file=lambda _: tmp_path / "missing"),
    )
    client = httpx.AsyncClient(transport=httpx.MockTransport(lambda req: httpx.Response(200)))
    app = create_gateway(store, Pool(admin.id), origin="http://localhost", upstream=client)

    with TestClient(app, base_url="http://localhost") as browser:
        anon = browser.get("/static/shell-dist/shell.js")
        assert anon.status_code == 200
        assert "current-shell" in anon.text
        assert "script-src 'self'" in anon.headers["content-security-policy"]

        login_alice = browser.post(
            "/api/server/login",
            json={"username": alice.username, "password": "a safe alice password"},
            headers={"Origin": "http://localhost"},
        )
        assert login_alice.status_code == 200
        assert "current-shell" in browser.get("/static/shell-dist/shell.js").text

        login_admin = browser.post(
            "/api/server/login",
            json={"username": admin.username, "password": "a safe admin password"},
            headers={"Origin": "http://localhost"},
        )
        assert login_admin.status_code == 200
        assert "primary-shell" in browser.get("/static/shell-dist/shell.js").text

        for bad_path in (
            "/static/shell-dist/unknown.js",
            "/static/shell-dist/sub/shell.js",
        ):
            resp = browser.get(bad_path)
            assert resp.status_code == 404, bad_path
            assert resp.json()["error"]["code"] == "not_found"
        traversal = browser.get("/static/shell-dist/%2e%2e/index.html")
        assert traversal.status_code in {403, 404}
