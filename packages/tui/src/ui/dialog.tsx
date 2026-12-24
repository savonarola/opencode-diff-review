import { usePlugin } from "@opencode/plugin/tui"
import type { JSX } from "solid-js"
export const DIALOG_LIST_INSET = 2
export function useDialog() {
  const dialog = usePlugin().ui.dialog
  return { replace: dialog.show }
}
export function DialogLayout(props: { header: JSX.Element; children: JSX.Element }) {
  return <box paddingX={2} gap={1}>{props.header}{props.children}</box>
}
export function DialogHeader(props: { title: string; closeLabel: string; onClose: () => void }) {
  const theme = usePlugin().theme.surface("dialog")
  return <box flexDirection="row" justifyContent="space-between">
    <text fg={theme.text.base}>{props.title}</text>
    <text fg={theme.text.muted} onMouseUp={props.onClose}>{props.closeLabel}</text>
  </box>
}
