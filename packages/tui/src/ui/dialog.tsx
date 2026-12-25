import { usePlugin } from "@opencode/plugin/tui"
import { TextAttributes } from "@opentui/core"
import { createEffect, createSignal, type JSX } from "solid-js"
import { useTerminalDimensions } from "../util/terminal-dimensions"

export const DIALOG_INSET = 3
export const DIALOG_LIST_INSET = DIALOG_INSET + 1
export function useDialog() {
  const dialog = usePlugin().ui.dialog
  return { replace: dialog.show }
}
export function DialogLayout(props: { header: JSX.Element; children: JSX.Element; inset?: number }) {
  const dimensions = useTerminalDimensions()
  const [tight, setTight] = createSignal(false)
  createEffect(() => {
    dimensions()
    setTight(false)
  })
  return (
    <box
      paddingX={props.inset ?? DIALOG_INSET}
      paddingBottom={tight() ? 0 : 1}
      gap={tight() ? 0 : 1}
      onSizeChange={function () {
        // The host supplies the top row. Keep compact spacing until the terminal resizes.
        if (this.height + 1 > dimensions().height) setTight(true)
      }}
    >
      {props.header}
      {props.children}
    </box>
  )
}
export function DialogHeader(props: { title: string; closeLabel?: string; onClose?: () => void; bold?: boolean }) {
  const ctx = usePlugin()
  const theme = ctx.theme.surface("dialog")
  return <box flexDirection="row" justifyContent="space-between">
    <text attributes={props.bold === false ? undefined : TextAttributes.BOLD} fg={theme.text.base}>{props.title}</text>
    <text fg={theme.text.muted} flexShrink={0} onMouseUp={() => (props.onClose ?? ctx.ui.dialog.clear)()}>
      {props.closeLabel ?? "esc"}
    </text>
  </box>
}
