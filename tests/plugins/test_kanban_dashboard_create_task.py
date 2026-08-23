"""Run the dashboard create-task Node contract against the browser bundle."""

from __future__ import annotations

import shutil
import subprocess
from pathlib import Path

import pytest

from hermes_cli._subprocess_compat import resolve_node_command, windows_hide_flags

REPO = Path(__file__).resolve().parents[2]
TEST = REPO / "plugins" / "kanban" / "dashboard" / "create-task.test.js"


def test_kanban_dashboard_create_task_helpers() -> None:
    if shutil.which("node") is None:
        pytest.skip("node is not on PATH")
    assert TEST.is_file(), f"missing {TEST}"
    completed = subprocess.run(
        resolve_node_command("node", ["--test", str(TEST)]),
        capture_output=True,
        text=True,
        timeout=60,
        creationflags=windows_hide_flags(),
    )
    assert completed.returncode == 0, (completed.stdout or "") + (completed.stderr or "")
