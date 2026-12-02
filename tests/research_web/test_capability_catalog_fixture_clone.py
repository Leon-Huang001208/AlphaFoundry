"""Regression tests proving CapabilityCatalog fixture template cloning preserves equivalence and isolation."""

from __future__ import annotations

import copy
import importlib.metadata
from pathlib import Path

from test_api import isolated_keyring  # noqa: F401

from app.research_web.capabilities import catalog as catalog_module
from app.research_web.capabilities import seeds as seeds_module
from app.research_web.capabilities.catalog import CapabilityCatalog
from app.research_web.service import ResearchService
from app.research_web.store import Store


class _NoopClient:
    async def rpc(self, _method: str, _payload: dict) -> dict:
        return {}


def _snapshot_tree(root: Path) -> dict[str, bytes]:
    return {
        str(path.relative_to(root)): path.read_bytes()
        for path in sorted(root.rglob("*"))
        if path.is_file()
    }


def _normalize_listing(listing: dict) -> dict:
    normalized = copy.deepcopy(listing)
    for item in normalized.get("items", []):
        for ts_key in ("created_at", "updated_at", "published_at", "checked_at"):
            item.pop(ts_key, None)
    return normalized


def test_cloned_research_service_catalog_matches_fresh_catalog_and_isolates_mutations(
    tmp_path: Path,
) -> None:
    fresh_root = tmp_path / "fresh"
    fresh_catalog = CapabilityCatalog(fresh_root)

    service_a = ResearchService(_NoopClient(), Store(tmp_path / "service-a"))
    service_b = ResearchService(_NoopClient(), Store(tmp_path / "service-b"))

    assert isinstance(service_a.capabilities, CapabilityCatalog)
    assert set(service_a.capabilities.data["items"]) == set(fresh_catalog.data["items"])
    assert _normalize_listing(service_a.capabilities.list()) == _normalize_listing(
        fresh_catalog.list()
    )

    fresh_versions = _snapshot_tree(fresh_root / "capabilities" / "versions")
    cloned_versions = _snapshot_tree(service_a.capabilities.root / "versions")
    assert cloned_versions == fresh_versions

    fresh_native = _snapshot_tree(fresh_root / "capabilities" / "native-skills")
    cloned_native = _snapshot_tree(service_a.capabilities.native_root)
    assert cloned_native == fresh_native

    # Mutating service_a's catalog must not affect service_b or the template.
    created = service_a.capabilities.create(
        {
            "metadata": {
                "name": "隔离测试能力",
                "slug": "clone-isolation-skill",
                "description": "验证克隆目录互不影响",
                "category": "资料研究",
                "inputs": [{"name": "q", "label": "问题", "type": "text", "required": True}],
                "scenarios": ["解读研究资料"],
                "default_formats": ["md"],
                "required_tools": ["research_run_script"],
                "dependencies": [],
            },
            "instructions": "---\nname: clone-isolation-skill\ndescription: 隔离测试\n---\n# 规则\n只用当前资料。",
            "files": [{"path": "templates/note.md", "content": "# 笔记"}],
        }
    )
    assert created["id"] in service_a.capabilities.data["items"]
    assert created["id"] not in service_b.capabilities.data["items"]

    # Reloading service_a's Store constructs a real CapabilityCatalog from disk cleanly.
    reloaded = CapabilityCatalog(service_a.store.root)
    assert created["id"] in reloaded.data["items"]


def test_monkeypatched_seed_packages_bypasses_fast_clone(tmp_path: Path, monkeypatch) -> None:
    calls: list[str] = []
    original_seed = catalog_module.seed_packages

    def observed_seed():
        calls.append("called")
        return copy.deepcopy(original_seed())

    monkeypatch.setattr(catalog_module, "seed_packages", observed_seed)
    service = ResearchService(_NoopClient(), Store(tmp_path / "monkeypatched"))
    assert calls == ["called"]
    assert service.capabilities.data["items"]


def test_monkeypatched_catalog_create_bypasses_fast_clone(tmp_path: Path, monkeypatch) -> None:
    create_calls: list[str | None] = []
    original_create = CapabilityCatalog._create

    def observed_create(self, value, source="manual", cid=None, origin=None, import_issues=()):
        create_calls.append(cid)
        return original_create(
            self, value, source=source, cid=cid, origin=origin, import_issues=import_issues
        )

    monkeypatch.setattr(CapabilityCatalog, "_create", observed_create)
    service = ResearchService(_NoopClient(), Store(tmp_path / "monkeypatched-create"))
    assert len(create_calls) == len(catalog_module.seed_packages())
    assert service.capabilities.data["items"]


def test_monkeypatched_importlib_metadata_version_bypasses_fast_clone(
    tmp_path: Path, monkeypatch
) -> None:
    clone_calls: list[Path] = []
    original_clone = CapabilityCatalog._from_template_clone

    def forbid_clone(cls, root, template_root, template_data):
        clone_calls.append(root)
        return original_clone(root, template_root, template_data)

    monkeypatch.setattr(CapabilityCatalog, "_from_template_clone", classmethod(forbid_clone))
    original_version = importlib.metadata.version
    monkeypatch.setattr(importlib.metadata, "version", lambda name: original_version(name))
    service = ResearchService(_NoopClient(), Store(tmp_path / "monkeypatched-version"))
    assert clone_calls == []
    assert service.capabilities.data["items"]


def test_monkeypatched_seeds_pack_packages_bypasses_fast_clone(tmp_path: Path, monkeypatch) -> None:
    clone_calls: list[Path] = []
    original_clone = CapabilityCatalog._from_template_clone

    def forbid_clone(cls, root, template_root, template_data):
        clone_calls.append(root)
        return original_clone(root, template_root, template_data)

    monkeypatch.setattr(CapabilityCatalog, "_from_template_clone", classmethod(forbid_clone))
    original_pack_packages = seeds_module.pack_packages
    monkeypatch.setattr(
        seeds_module, "pack_packages", lambda: copy.deepcopy(list(original_pack_packages()))
    )
    service = ResearchService(_NoopClient(), Store(tmp_path / "monkeypatched-seeds"))
    assert clone_calls == []
    assert service.capabilities.data["items"]
