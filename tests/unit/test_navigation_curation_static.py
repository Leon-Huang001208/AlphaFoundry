"""Static wiring tests for the Phase 2 pruned desktop navigation."""

from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_sidebar_retains_active_workspace_sections_without_retired_entries():
    template = (ROOT / "app/web/templates/index.html").read_text(encoding="utf-8")

    workspace_label = template.index('<div class="activity-group-label">工作区</div>')
    bottom_bar = template.index('<div class="activity-bar-bottom">')

    active_sections = [
        'data-section="dashboard"',
        'data-section="asset-analysis"',
        'data-section="research"',
        'data-section="funds"',
        'data-section="signal-lab"',
        'data-section="commentary"',
        'data-section="templates"',
        'data-section="fingpt"',
        'data-section="pipeline-monitor"',
        'data-section="wind"',
    ]
    retired_sections = [
        'data-section="event-signal"',
        'data-section="signals"',
        'data-section="memory"',
        'data-section="scenario"',
        'data-section="industry-chain"',
        'data-section="review"',
        'data-section="outcomes"',
        'data-section="ingest"',
    ]

    for section in active_sections:
        assert workspace_label < template.index(section) < bottom_bar
    for section in retired_sections:
        assert section not in template
        section_id = section.split('"', 2)[1]
        assert f'id="section-{section_id}"' not in template

    assert 'data-section="system"' in template[bottom_bar:]
    assert '<div class="activity-group-label">待开发</div>' not in template
    assert "工具" not in template[:bottom_bar]


def test_navigation_curation_module_and_archived_hooks_are_retired():
    app_js = (ROOT / "app/web/static/js/app.js").read_text(encoding="utf-8")

    assert not (ROOT / "app/web/static/js" / ("navigation-curation" + ".js")).exists()
    assert "navigation-curation" not in app_js
    assert "initNavigationCuration" not in app_js
    assert "ARCHIVED_SECTIONS" not in app_js
    assert 'id="global-search"' not in (ROOT / "app/web/templates/index.html").read_text(
        encoding="utf-8"
    )
