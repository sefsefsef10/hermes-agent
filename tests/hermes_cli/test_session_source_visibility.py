"""CLI session source visibility: --source tool stays hidden by default.

User-recoverable durable specialist-profile sessions must be tagged with
the default (cli) or another visible source. source=tool is for third-party
integrations that should not appear in user session lists.
"""

from argparse import Namespace


def test_chat_source_help_warns_tool_is_not_user_recoverable():
    from hermes_cli._parser import build_top_level_parser

    _parser, _subparsers, chat_parser = build_top_level_parser()
    help_text = chat_parser.format_help()
    source_help = next(
        action.help
        for action in chat_parser._actions
        if "--source" in getattr(action, "option_strings", [])
    )

    assert source_help
    lowered = source_help.lower()
    assert "tool" in lowered
    assert "cli" in lowered
    assert "visible" in lowered or "user-recoverable" in lowered or "recoverable" in lowered
    assert "specialist" in lowered or "durable" in lowered
    assert help_text  # parser help is the public CLI surface, not source text


def test_sessions_list_hides_tool_but_shows_cli_specialist_sessions(capsys):
    from hermes_state import SessionDB
    import hermes_cli.sessions_cmd as sc

    db = SessionDB()
    try:
        db.create_session("cli-durable", source="cli")
        db.set_session_title("cli-durable", "Specialist profile work")
        db.append_message("cli-durable", "user", "continue the long task")
        db.create_session("tool-hidden", source="tool")
        db.set_session_title("tool-hidden", "Third-party integration")
        db.append_message("tool-hidden", "user", "programmatic chat")
    finally:
        db.close()

    def _list_args(**kw):
        base = dict(
            sessions_action="list",
            source=None,
            limit=20,
            workspace=None,
        )
        base.update(kw)
        return Namespace(**base)

    rc = sc.cmd_sessions(_list_args())
    listed = capsys.readouterr().out
    assert rc in (None, 0)
    assert "cli-durable" in listed
    assert "tool-hidden" not in listed

    rc = sc.cmd_sessions(_list_args(source="tool"))
    tool_listed = capsys.readouterr().out
    assert rc in (None, 0)
    assert "tool-hidden" in tool_listed
    assert "cli-durable" not in tool_listed


def test_chat_source_tool_parses_and_cli_is_the_visible_default():
    from hermes_cli._parser import build_top_level_parser

    parser, _subparsers, _chat = build_top_level_parser()
    default_args = parser.parse_args(["chat"])
    tool_args = parser.parse_args(["chat", "--source", "tool"])
    cli_args = parser.parse_args(["chat", "--source", "cli"])

    assert default_args.source is None  # runtime default is cli
    assert tool_args.source == "tool"
    assert cli_args.source == "cli"
