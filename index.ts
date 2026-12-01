import { Plugin } from "@opencode/plugin"

// The reporter lives in the TUI (tui.ts). This entrypoint only exists so the
// plugin directory has the shape OpenCode expects for a package.
export default Plugin.define({
  id: "local.osc7577",
  setup() {},
})
