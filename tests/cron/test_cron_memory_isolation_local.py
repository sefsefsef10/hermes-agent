"""Local regression contract: scheduled agents do not load persistent memory."""
from pathlib import Path

from cron.scheduler import (
    _resolve_cron_disabled_toolsets,
    _resolve_cron_enabled_toolsets,
)


def test_cron_always_denies_memory_toolset():
    assert "memory" in _resolve_cron_disabled_toolsets({})
    assert "memory" in _resolve_cron_disabled_toolsets(
        {"cron": {"allow_agent_scheduling": True}}
    )


def test_cron_strips_memory_from_per_job_enabled_toolsets():
    result = _resolve_cron_enabled_toolsets(
        {"enabled_toolsets": ["memory", "file"]},
        {"mcp_servers": {}},
    )
    assert result == ["file"]


def test_run_job_constructs_agent_with_skip_memory_true():
    source = Path(__file__).resolve().parents[2] / "cron" / "scheduler.py"
    text = source.read_text(encoding="utf-8")
    run_job_tail = text[text.index("def run_job(") :]
    assert "skip_memory=True" in run_job_tail
