# osc7577 — OpenCode program-resume reporter

Tells a terminal how to restart this OpenCode TUI after the terminal restarts,
using the Program Resume Protocol (OSC 7577).

Spec: <https://www.superlogical.com/rex/docs/build/program-resume>

## Install

The plugin is discovered from disk, so point OpenCode at this checkout in the
CLI settings (`cli.json`, which lives beside `opencode.json` in the config
dir):

```json
{
  "plugins": ["/home/james/source/opencode-osc7577"]
}
```

Relative entries (`./plugins/status`) and `file://` URLs work too. A TUI-only
plugin belongs in `cli.json` rather than `opencode.json`, so it stays active
when the CLI talks to a remote server. Restart the TUI, or run
`opencode plugin list` to confirm it is seen.

## How it works

- Feature detection is `OSC7577_TOKEN` in the environment, as the spec
  requires. No token, no reports — the plugin does nothing.
- Polls the TUI route once a second. While a conversation is open it reports
  `opencode --session <id>` plus the current directory; on the home screen it
  sends `clear`, so a restart does not reopen a conversation the user left.
- Each report is one complete sequence written to `/dev/tty` (falling back to
  stdout when there is no controlling terminal). It never interleaves with
  OpenTUI frame writes.
- The MAC is SHA-256 of the body, a colon, and the token. The encoder in
  `encode.ts` is checked against the spec's published test vectors.

The reported command is deliberately `opencode --session <id>`, a bare program
name with the long flag: that is exactly what Rex's built-in `opencode` resume
rule trusts (`opencode --session <id>`, matched with `rex.match.id`). A path
such as `/usr/bin/opencode` or the short `-s` flag does not match the rule and
lands as `untrusted_reason: no_rule`.

`--server` runs are not reported: the built-in rule carries no flags, so a
resumed TUI would reconnect to the local server and could not find the
session.

## Verify

```sh
rex config check | grep -A1 opencode           # rule in force
rex block call -b "$REX_BLOCK" program_resume_records
```

A trusted record shows `"trusted": true, "rule": "opencode", "chosen": true`.

`OSC7577_DEBUG=1` writes a trace to `/tmp/opencode/osc7577-debug.log`.

## Known gaps

- The token still reaches programs OpenCode spawns (the server process was
  started with it). The spec says a reporting program SHOULD remove it from
  children; a plugin cannot change the server's environment. A native
  implementation could.
- A clean quit does not send `clear`. Rex drops the record when the owning
  pid exits, and the spec forbids sending `clear` on SIGHUP/SIGTERM, which a
  plugin cannot distinguish from a quit.
