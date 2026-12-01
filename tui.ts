// Reports this TUI's resume command to the terminal using the Program Resume
// Protocol (OSC 7577), so a terminal such as Rex can bring the conversation
// back after it restarts.
//
// Only active when the terminal supplies OSC7577_TOKEN (feature detection per
// the spec). Writes a single, complete OSC sequence per report to /dev/tty so
// it cannot interleave with the renderer's frame writes.

import { Plugin } from "@opencode/plugin/tui"
import { appendFileSync, closeSync, openSync, writeSync } from "node:fs"
import { clear, report, validToken } from "./encode.ts"

const POLL_MS = 1000

function debug(message: string) {
  if (process.env.OSC7577_DEBUG !== "1") return
  try {
    appendFileSync("/tmp/opencode/osc7577-debug.log", `${new Date().toISOString()} ${message}\n`)
  } catch {}
}

interface Sink {
  write(sequence: string): void
  close(): void
}

function sink(): Sink | undefined {
  let fd: number | undefined
  try {
    fd = openSync("/dev/tty", "w")
  } catch {
    fd = undefined
  }
  if (fd !== undefined) {
    const handle = fd
    return {
      write(sequence) {
        try {
          writeSync(handle, sequence)
        } catch {
          // Terminal went away; the record dies with the process anyway.
        }
      },
      close() {
        try {
          closeSync(handle)
        } catch {}
      },
    }
  }
  if (process.stdout.isTTY) {
    return {
      write: (sequence) => void process.stdout.write(sequence),
      close() {},
    }
  }
  return undefined
}

export default Plugin.define({
  id: "local.osc7577",
  setup(context) {
    const token = process.env.OSC7577_TOKEN
    debug(`setup pid=${process.pid} token=${token ? "present" : "absent"} tty=${process.stdout.isTTY}`)
    if (!validToken(token)) return

    const write = sink()
    debug(`writer=${write ? "ok" : "none"}`)
    if (!write) return

    const pid = process.pid
    const args = process.argv.slice(2)
    // Resuming against a different server than the one the session lives on
    // cannot work, and the built-in rule can't carry --server.
    const remote = args.some((arg) => arg === "--server" || arg.startsWith("--server="))
    const fallbackCwd = context.location?.directory
    const now = () => Math.floor(Date.now() / 1000)

    let last: string | undefined
    let lastRoute: string | undefined

    const tick = () => {
      try {
        const route = context.ui.router.current()
        const activeSession = (() => {
          if (context.ui.tabs.enabled()) return context.ui.tabs.list().find((tab) => tab.active)?.sessionID
          return route.type === "session" ? route.sessionID : undefined
        })()
        const routeKey = activeSession ? `session:${activeSession}` : route.type
        if (routeKey !== lastRoute) {
          debug(`route=${routeKey} tabs=${context.ui.tabs.enabled()}`)
          lastRoute = routeKey
        }
        if (!activeSession || remote) {
          // Off a conversation, or one Rex cannot safely relaunch: report nothing.
          if (last !== undefined) {
            write.write(clear(pid, now(), token))
            last = undefined
            debug("sent clear")
          }
          return
        }

        const cwd = context.location?.directory ?? fallbackCwd
        const key = `${activeSession}\u0000${cwd ?? ""}`
        if (key === last) return

        // Rex's built-in rule is `opencode --session <id>`: a bare program name
        // and the long flag, so the report matches it exactly.
        write.write(
          report(
            {
              pid,
              time: now(),
              argv: ["opencode", "--session", activeSession],
              cwd: cwd?.startsWith("/") ? cwd : undefined,
            },
            token,
          ),
        )
        last = key
        debug(`sent report argv=${JSON.stringify(["opencode", "--session", activeSession])} cwd=${cwd}`)
      } catch (error) {
        debug(`tick error ${String(error)}`)
      }
    }

    tick()
    const timer = setInterval(tick, POLL_MS)

    return () => {
      clearInterval(timer)
      write.close()
    }
  },
})
