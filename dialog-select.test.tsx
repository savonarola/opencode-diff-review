import { expect, test } from "bun:test"
import { PluginContextProvider, type Plugin } from "@opencode/plugin/tui"
import type { KeymapCommand } from "@opencode/plugin/tui/context"
import { testRender, useRenderer } from "@opentui/solid"
import { createSignal } from "solid-js"
import { DialogSelect } from "./packages/tui/src/ui/dialog-select"

test("branch search selects the first result and restores the current branch when cleared", async () => {
  const branches = Array.from({ length: 30 }, (_, i) => `branch-${i}`)
  const [results, setResults] = createSignal<string[]>([])
  const commands = new Map<string, KeymapCommand>()
  const chosen: string[] = []
  const color = "#ffffff"
  const ui = await testRender(() => {
    const ctx = {
      renderer: useRenderer(),
      theme: { surface: () => ({
        text: { base: color, muted: color, formfield: { focused: color, selected: color }, action: { primary: { focused: color } } },
        background: { formfield: { focused: "#000000" }, action: { primary: { focused: "#0000ff" } } },
      }) },
      keymap: { layer: (layer: () => { commands: KeymapCommand[] }) => {
        for (const command of layer().commands) commands.set(command.id!, command)
      } },
    } as unknown as Plugin.Context
    return (
      <PluginContextProvider value={ctx}>
        <DialogSelect
          title="Base branch"
          current="branch-24"
          options={results().map(value => ({ value, title: value, onSelect: () => { chosen.push(value) } }))}
        />
      </PluginContextProvider>
    )
  }, { width: 60, height: 24 })
  const run = (name: string) => commands.get(`dialog.select.${name}`)!.run()
  try {
    setResults(branches)
    await ui.renderOnce()
    await ui.renderOnce()
    expect(ui.captureCharFrame()).toContain("● branch-24")
    run("submit")
    ui.mockInput.pressKey("1")
    await ui.renderOnce()
    setResults(branches.filter(name => name.includes("1")))
    run("submit")
    ui.mockInput.pressBackspace()
    await ui.renderOnce()
    setResults(branches)
    run("submit")
    expect(chosen).toEqual(["branch-24", "branch-1", "branch-24"])
  } finally {
    ui.renderer.destroy()
  }
})
