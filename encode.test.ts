// Checks the encoder against the published test vectors in the OSC 7577 spec
// (https://www.superlogical.com/rex/docs/build/program-resume), which lists
// real MACs for the token "dummy-token-replace-me".

import { describe, expect, test } from "bun:test"
import { clear, mac, report, validToken } from "./encode.ts"

const token = "dummy-token-replace-me"

describe("mac", () => {
  test("matches the spec's clear vector", () => {
    expect(mac("pid=74877:time=1795543200:clear=1", token)).toBe(
      "c30603369f98fef581a4098be889175b0c74f0641e49f8b25f4326cb38f97c93",
    )
  })

  test("matches the spec's neovim vector", () => {
    expect(
      mac(
        "pid=74877:time=1795543200:argv=bnZpbQ==,LVM=,L2hvbWUvdXNlci8ubG9jYWwvc3RhdGUvbnZpbS9zZXNzaW9ucy84ZjJjMWQudmlt",
        token,
      ),
    ).toBe("9dbb99bfb856749a87563839d7ce9062818d78cf25909db93f309e0cd3b1909b")
  })

  test("matches the spec's lazygit vector", () => {
    expect(mac("pid=74877:time=1795543200:argv=bGF6eWdpdA==:cwd=L2hvbWUvdXNlci9zcmMvcHJvamVjdA==", token)).toBe(
      "35cb909805c380336efd3689a125acc774a9dec8422a1d21492ebec06ca758e1",
    )
  })
})

describe("sequences", () => {
  test("reports argv and cwd as base64 pairs ending in mac", () => {
    expect(
      report(
        { pid: 74877, time: 1795543200, argv: ["nvim", "-S", "/home/user/.local/state/nvim/sessions/8f2c1d.vim"] },
        token,
      ),
    ).toBe(
      "\x1b]7577;pid=74877:time=1795543200:argv=bnZpbQ==,LVM=,L2hvbWUvdXNlci8ubG9jYWwvc3RhdGUvbnZpbS9zZXNzaW9ucy84ZjJjMWQudmlt:mac=9dbb99bfb856749a87563839d7ce9062818d78cf25909db93f309e0cd3b1909b\x1b\\",
    )
  })

  test("clears a record", () => {
    expect(clear(74877, 1795543200, token)).toBe(
      "\x1b]7577;pid=74877:time=1795543200:clear=1:mac=c30603369f98fef581a4098be889175b0c74f0641e49f8b25f4326cb38f97c93\x1b\\",
    )
  })

  test("stays within the spec's 2048 byte minimum for a long id", () => {
    const sequence = report({ pid: 2147483647, time: 1795543200, argv: ["opencode", "--session", "a".repeat(128)] }, token)
    expect(Buffer.byteLength(sequence)).toBeLessThanOrEqual(2048)
  })
})

describe("validToken", () => {
  test("accepts the spec's token", () => expect(validToken(token)).toBe(true))
  test("accepts the shortest allowed token", () => expect(validToken("a".repeat(22))).toBe(true))
  test("accepts the longest allowed token", () => expect(validToken("a".repeat(64))).toBe(true))
  test("rejects one character too few", () => expect(validToken("a".repeat(21))).toBe(false))
  test("rejects one character too many", () => expect(validToken("a".repeat(65))).toBe(false))
  test("rejects out-of-charset tokens", () => expect(validToken("dummy-token-replace-me!")).toBe(false))
  test("rejects a missing token", () => expect(validToken(undefined)).toBe(false))
})
