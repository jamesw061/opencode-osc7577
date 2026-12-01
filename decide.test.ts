import { describe, expect, test } from "bun:test"
import { decide, format, MAX_SEQUENCE_BYTES } from "./decide.ts"
import { mac } from "./encode.ts"

const token = "dummy-token-replace-me"
const at = 1795543200

describe("decide", () => {
  test("reports an open session", () => {
    expect(decide({ route: { type: "session", sessionID: "ses_abc123" } })).toEqual({
      kind: "report",
      sessionID: "ses_abc123",
      cwd: undefined,
    })
  })

  test("clears on the home route", () => {
    expect(decide({ route: { type: "home" } })).toEqual({ kind: "clear" })
  })

  test("clears on a plugin route", () => {
    expect(decide({ route: { type: "plugin" } })).toEqual({ kind: "clear" })
  })

  test("clears the --continue placeholder", () => {
    expect(decide({ route: { type: "session", sessionID: "dummy" } })).toEqual({ kind: "clear" })
  })

  test("clears an id Rex cannot match", () => {
    expect(decide({ route: { type: "session", sessionID: "ses-abc" } })).toEqual({ kind: "clear" })
    expect(decide({ route: { type: "session", sessionID: "a".repeat(129) } })).toEqual({ kind: "clear" })
  })

  test("clears a remote run, which the resume command cannot reach", () => {
    expect(decide({ route: { type: "session", sessionID: "ses_abc" }, remote: true })).toEqual({ kind: "clear" })
  })

  test("prefers the session's directory over the attached one", () => {
    expect(decide({ route: { type: "session", sessionID: "ses_abc" }, sessionCwd: "/srv/a", defaultCwd: "/srv/b" })).toMatchObject({
      cwd: "/srv/a",
    })
    expect(decide({ route: { type: "session", sessionID: "ses_abc" }, defaultCwd: "/srv/b" })).toMatchObject({ cwd: "/srv/b" })
  })

  test("omits a relative or control-character directory", () => {
    expect(decide({ route: { type: "session", sessionID: "ses_abc" }, sessionCwd: "relative/dir" })).toMatchObject({ cwd: undefined })
    expect(decide({ route: { type: "session", sessionID: "ses_abc" }, sessionCwd: "/srv/a\nb" })).toMatchObject({ cwd: undefined })
  })
})

describe("format", () => {
  const report = decide({ route: { type: "session", sessionID: "ses_abc" }, sessionCwd: "/srv/a" })

  test("emits a sequence whose mac verifies", () => {
    const { sequence } = format(report, { pid: 42, time: at, token })
    const body = sequence.slice("\x1b]7577;".length, -"\x1b\\".length)
    const stem = body.slice(0, body.lastIndexOf(":mac="))
    expect(body.endsWith(mac(stem, token))).toBe(true)
  })

  test("keys a report by session and directory", () => {
    expect(format(report, { pid: 42, time: at, token }).key).toBe('["ses_abc","/srv/a"]')
    expect(format({ kind: "clear" }, { pid: 42, time: at, token }).key).toBe("clear")
  })

  test("downgrades an oversized report to a clear", () => {
    const deep = "/" + "a".repeat(MAX_SEQUENCE_BYTES)
    const emission = format({ kind: "report", sessionID: "ses_abc", cwd: deep }, { pid: 42, time: at, token })
    expect(emission.key).toBe("clear")
    expect(emission.sequence).toContain(":clear=1:")
  })
})
