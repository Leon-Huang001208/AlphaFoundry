"""The Python delivery entry must call the same portable architecture checker."""

import subprocess
import sys
from pathlib import Path


def test_doc_sync_explicit_changes_fail_closed_on_missing_architecture_map(tmp_path):
    script = Path(__file__).resolve().parents[2] / "scripts" / "check_doc_sync.py"
    result = subprocess.run(
        [
            sys.executable,
            str(script),
            "--project",
            str(tmp_path),
            "--changed-file",
            "app/research_web/ui/new.mjs",
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    assert result.returncode == 1
    assert "reference_missing" in result.stdout


def test_doc_sync_git_error_is_not_a_successful_empty_change_set(tmp_path):
    script = Path(__file__).resolve().parents[2] / "scripts" / "check_doc_sync.py"
    result = subprocess.run(
        [sys.executable, str(script), "--project", str(tmp_path), "--base", "missing-base"],
        capture_output=True,
        text=True,
        check=False,
    )
    assert result.returncode == 1
    assert "git" in (result.stdout + result.stderr).lower()


def test_architecture_failure_never_prints_overall_doc_sync_pass(tmp_path):
    script = Path(__file__).resolve().parents[2] / "scripts" / "check_doc_sync.py"
    arguments = [sys.executable, str(script), "--project", str(tmp_path)]
    for file in (
        "app/research_web/ui/new.mjs",
        "scripts/helper.py",
        "docs/modules/scripts.md",
        "docs/FILE_GUIDE.md",
        "docs/CHANGELOG.md",
        "docs/generated/py_file_index.md",
    ):
        arguments.extend(["--changed-file", file])
    result = subprocess.run(arguments, capture_output=True, text=True, check=False)
    assert result.returncode == 1
    assert "sync check passed" not in result.stdout


def test_doc_sync_preserves_rename_source_and_passes_base_to_architecture(tmp_path, monkeypatch):
    from scripts import check_doc_sync

    def git(*arguments):
        return subprocess.check_output(["git", *arguments], cwd=tmp_path, text=True).strip()

    git("init", "-q")
    original = "app/research_web/original.py"
    renamed = "app/research_web/renamed.py"
    (tmp_path / original).parent.mkdir(parents=True)
    (tmp_path / original).write_text("value = 1\n")
    generator = tmp_path / "scripts/generate_py_file_index.py"
    generator.parent.mkdir()
    generator.touch()
    git("add", original, "scripts/generate_py_file_index.py")
    git(
        "-c",
        "user.name=Fixture",
        "-c",
        "user.email=fixture@example.invalid",
        "commit",
        "-qm",
        "base",
    )
    base = git("rev-parse", "HEAD")
    git("mv", original, renamed)
    git(
        "-c",
        "user.name=Fixture",
        "-c",
        "user.email=fixture@example.invalid",
        "commit",
        "-qm",
        "rename",
    )

    calls = {}

    def record_check(arguments, *, project, label):
        assert project == tmp_path
        calls[label] = arguments
        return 0

    monkeypatch.setattr(check_doc_sync, "run_check", record_check)
    assert check_doc_sync.main(["--project", str(tmp_path), "--base", base]) == 0
    arguments = calls["research-architecture"]
    assert arguments[arguments.index("--base") + 1] == base
    assert arguments[arguments.index("--changed-file") :] == [
        "--changed-file",
        original,
        "--changed-file",
        renamed,
    ]
