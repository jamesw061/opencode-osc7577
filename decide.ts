// Decides what to report, independent of the terminal and the TUI.
// Kept pure so the state machine is testable without mocks.

import { isAbsolute } from "node:path"
import { clear, report } from "./encode.ts"

/** Rex's `rex.match.id` grammar, which its built-in opencode rule uses. */
export const SESSION_ID = /^[A-Za-z0-9_]{1,128}$/

/** Characters the protocol forbids in decoded argv and cwd values. */
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/

/** Inclusive minimum a terminal must accept, OSC prefix and ST included. */
export const MAX_SEQUENCE_BYTES = 2048

export type Route = { readonly type: string; readonly sessionID?: string }

export interface Inputs {
  readonly route: Route
  /** Session's own directory, when the TUI knows it. */
  readonly sessionCwd?: string
  /** Directory the TUI is attached to. */
  readonly defaultCwd?: string
  /** True when the TUI talks to a remote server its resume command cannot reach. */
  readonly remote?: boolean
}

export type Decision = { readonly kind: "report"; readonly sessionID: string; readonly cwd?: string } | { readonly kind: "clear" }

export interface Emission {
  readonly key: string
  readonly sequence: string
}

/** A path the protocol allows and that survives a UTF-8 round trip unchanged. */
function usableCwd(path: string | undefined): string | undefined {
  if (!path || !isAbsolute(path) || CONTROL.test(path)) return undefined
  return Buffer.from(path, "utf8").toString("utf8") === path ? path : undefined
}

export function decide(input: Inputs): Decision {
  const sessionID = input.route.type === "session" ? input.route.sessionID : undefined
  // "dummy" is OpenCode's placeholder while it resolves --continue; reporting
  // it would save a command that continues whatever is newest, not what is open.
  if (input.remote || !sessionID || sessionID === "dummy" || !SESSION_ID.test(sessionID)) return { kind: "clear" }
  return { kind: "report", sessionID, cwd: usableCwd(input.sessionCwd ?? input.defaultCwd) }
}

/**
 * Formats a decision as one complete terminal sequence. A report too large for
 * the protocol's minimum is replaced by a clear: leaving the previous record in
 * place would resume a session the user has left.
 */
export function format(decision: Decision, input: { pid: number; time: number; token: string }): Emission {
  if (decision.kind === "report") {
    const sequence = report(
      { pid: input.pid, time: input.time, argv: ["opencode", "--session", decision.sessionID], cwd: decision.cwd },
      input.token,
    )
    if (Buffer.byteLength(sequence) <= MAX_SEQUENCE_BYTES) {
      return { key: JSON.stringify([decision.sessionID, decision.cwd]), sequence }
    }
  }
  return { key: "clear", sequence: clear(input.pid, input.time, input.token) }
}
