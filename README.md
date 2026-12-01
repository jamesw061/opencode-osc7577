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
  "plugins": ["~/source/opencode-osc7577"]
}
```

Relative entries (`./plugins/status`) and `file://` URLs work too. A TUI-only
plugin belongs in `cli.json` rather than `opencode.json`, so it stays active
when the CLI talks to a remote server. Restart the TUI, or run
`opencode plugin list` to confirm it is seen.

## How it works

- Feature detection is `OSC7577_TOKEN` in the environment, as the spec
  requires. No token, no reports — the plugin does nothing.
- Polls the TUI router once a second. While a conversation is open it reports
  `opencode --session <id>` plus the session's directory; on any other route
  (home, a plugin page) it sends `clear`. The first tick always emits, so a
  reload on the home screen still clears a record left by an earlier process.
- It also re-reports on `SIGCONT` (the program got the terminal back, which
  means another program's record may have replaced ours).
- Each emission is one complete sequence written with a single synchronous
  write to `/dev/tty`, falling back to fd 1 when there is no controlling
  terminal. A write is only considered delivered when it returns the full byte
  count; a short write is retried on the next tick.
- The MAC is SHA-256 of the body, a colon, and the token. The encoder in
  `encode.ts` is checked against the spec's published test vectors.

The reported command is deliberately `opencode --session <id>`, a bare program
name with the long flag: that is exactly what Rex's built-in `opencode` resume
rule trusts (`opencode --session <id>`, matched with `rex.match.id`). A path
such as `/usr/bin/opencode` or the short `-s` flag does not match the rule and
lands as `untrusted_reason: no_rule`.

Guard rails, all in `decide.ts` and covered by tests:

- ids that `rex.match.id` cannot match are cleared instead of reported, and so
  is OpenCode's `dummy` placeholder while it resolves `--continue`.
- a directory is only reported when it is absolute, free of control
  characters, and survives a UTF-8 round trip; otherwise the report omits it.
- a report longer than the protocol's 2048-byte minimum is downgraded to a
  `clear`, so a stale session is never left resumable.
- `--server` runs are not reported: the built-in rule carries no flags, so a
  resumed TUI would reconnect to the local server and could not find the
  session.

## Develop

```sh
bun test           # spec vectors + decision state machine
bun run typecheck
```

## Verify against Rex

```sh
rex config check | grep -A1 opencode           # rule in force
rex block call -b "$REX_BLOCK" program_resume_records
```

A trusted record shows `"trusted": true, "rule": "opencode", "chosen": true`.

`OSC7577_DEBUG=1` writes a trace to `$TMPDIR/opencode-osc7577/debug.log` (0700
directory, 0600 file, truncated at 256 KB). It records route and emission
kinds, never session ids, directories, or the token.

## Known gaps

- The token still reaches programs OpenCode spawns (the server process was
  started with it). The spec says a reporting program SHOULD remove it from
  children; a plugin cannot change the server's environment. A native
  implementation could.
- A clean quit does not send `clear`. Rex drops the record when the owning
  pid exits, and the spec forbids sending `clear` on SIGHUP/SIGTERM, which a
  plugin cannot distinguish from a quit.
- Ctrl-Z suspends the TUI; while it is suspended the record stays, which is
  correct, and the `SIGCONT` report refreshes it on return.

## License

MIT, the same license as OpenCode.
