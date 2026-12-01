// Reports this TUI's resume command to the terminal using the Program Resume
// Protocol (OSC 7577), so a terminal such as Rex can bring the conversation
// back after it restarts.
//
// Only active when the terminal supplies OSC7577_TOKEN (feature detection per
// the spec). Each emission is one complete sequence written with a single
// synchronous write to /dev/tty, so it lands between the renderer's frames.
//
// The decision and formatting live in decide.ts; this file is the IO shell.

import { Plugin } from "@opencode/plugin/tui"
import { appendFileSync, closeSync, mkdirSync, openSync, statSync, truncateSync, writeSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { decide, format } from "./decide.ts"
import { validToken } from "./encode.ts"

const POLL_MS = 1000
const DEBUG_DIR = join(tmpdir(), "opencode-osc7577")
const DEBUG_LOG = join(DEBUG_DIR, "debug.log")
const DEBUG_LIMIT = 256 * 1024

function debug(message: string) {
  if (process.env.OSC7577_DEBUG !== "1") return
  try {
    mkdirSync(DEBUG_DIR, { recursive: true, mode: 0o700 })
    try {
      if (statSync(DEBUG_LOG).size > DEBUG_LIMIT) truncateSync(DEBUG_LOG, 0)
    } catch {}
    appendFileSync(DEBUG_LOG, `${new Date().toISOString()} ${message}\n`, { mode: 0o600 })
  } catch {}
}

/**
 * Opens the terminal for writing. /dev/tty bypasses the renderer's buffers;
 * fd 1 is the same pty when there is no controlling terminal.
 */
function openTerminal(): { fd: number; close(): void } | undefined {
  try {
    const fd = openSync("/dev/tty", "w")
    return { fd, close: () => closeSync(fd) }
  } catch {
    return process.stdout.isTTY ? { fd: 1, close: () => {} } : undefined
  }
}

export default Plugin.define({
  id: "local.osc7577",
  setup(context) {
    const token = process.env.OSC7577_TOKEN
    if (!validToken(token)) return

    const terminal = openTerminal()
    if (!terminal) return

    const remote = process.argv.slice(2).some((arg) => arg === "--server" || arg.startsWith("--server="))
    let last: string | undefined

    const tick = () => {
      try {
        const route = context.ui.router.current()
        const sessionCwd = route.type === "session" && route.sessionID ? context.data.session.get(route.sessionID)?.location?.directory : undefined
        const { key, sequence } = format(
          decide({ route, sessionCwd, defaultCwd: context.location?.directory, remote }),
          { pid: process.pid, time: Math.floor(Date.now() / 1000), token },
        )
        if (key === last) return
        if (writeSync(terminal.fd, sequence) !== Buffer.byteLength(sequence)) {
          debug("partial write, will retry")
          return
        }
        // Only a complete write may suppress the next one.
        last = key
        debug(key === "clear" ? "sent clear" : "sent report")
      } catch (error) {
        debug(`tick failed: ${String(error)}`)
      }
    }

    // Getting the terminal back can mean another program's report replaced ours.
    const resumed = () => {
      last = undefined
      tick()
    }

    tick()
    process.on("SIGCONT", resumed)
    const timer = setInterval(tick, POLL_MS)

    return () => {
      clearInterval(timer)
      process.off("SIGCONT", resumed)
      terminal.close()
    }
  },
})
