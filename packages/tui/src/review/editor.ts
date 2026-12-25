import type { Plugin } from "@opencode/plugin/tui"
import type { SlotMap } from "@opencode/plugin/tui/context"
import { onCleanup } from "solid-js"

const prompts = new WeakMap<Plugin.Context, SlotMap["prompt.footer"]>()

export function trackPrompt(ctx: Plugin.Context, input: SlotMap["prompt.footer"]) {
  prompts.set(ctx, input)
  onCleanup(() => {
    if (prompts.get(ctx) === input) prompts.delete(ctx)
  })
  return null
}

export function appendReview(ctx: Plugin.Context, sessionID: string, text: string) {
  const route = ctx.ui.router.current()
  const prompt = prompts.get(ctx)
  const editor = ctx.renderer.currentFocusedEditor
  if (route.type !== "session" || route.sessionID !== sessionID ||
      prompt?.sessionID !== sessionID || prompt.mode !== "normal" ||
      !editor || editor.isDestroyed || !("onSubmit" in editor) || !editor.onSubmit) {
    return false
  }
  const before = editor.plainText
  const addition = before ? `\n\n${text}` : text
  editor.clearSelection()
  editor.gotoBufferEnd()
  editor.insertText(addition)
  return editor.plainText === before + addition
}
