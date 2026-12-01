// Program Resume Protocol (OSC 7577) encoding.
// Spec: https://www.superlogical.com/rex/docs/build/program-resume
// Kept dependency-free so it can be unit-tested outside the TUI.

import { createHash } from "node:crypto"

export interface ReportInput {
  pid: number
  time: number
  argv: string[]
  cwd?: string
}

function b64(value: string): string {
  return Buffer.from(value, "utf8").toString("base64")
}

/** SHA-256 of the body, a colon, and the token, as 64 lowercase hex characters. */
export function mac(body: string, token: string): string {
  return createHash("sha256").update(`${body}:${token}`, "utf8").digest("hex")
}

/** Wraps a body in the OSC 7577 sequence with its terminating ST. */
export function sequence(body: string, token: string): string {
  return `\x1b]7577;${body}:mac=${mac(body, token)}\x1b\\`
}

export function report(input: ReportInput, token: string): string {
  const parts = [`pid=${input.pid}`, `time=${input.time}`, `argv=${input.argv.map(b64).join(",")}`]
  if (input.cwd) parts.push(`cwd=${b64(input.cwd)}`)
  return sequence(parts.join(":"), token)
}

export function clear(pid: number, time: number, token: string): string {
  return sequence(`pid=${pid}:time=${time}:clear=1`, token)
}

/** True when a token is present and shaped as the spec requires. */
export function validToken(token: string | undefined): token is string {
  return typeof token === "string" && /^[A-Za-z0-9_-]{22,64}$/.test(token)
}
