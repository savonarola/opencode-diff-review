import { usePlugin } from "@opencode/plugin/tui"
import { useTerminalDimensions } from "../util/terminal-dimensions"
import { DialogHeader, DialogLayout } from "../ui/dialog"

export function DialogImagePreview(props: { images: { uri: string; mention: { text: string } }[]; initial: number }) {
  const { dialog } = usePlugin().ui
  const size = useTerminalDimensions()
  const item = props.images[props.initial]
  dialog.set({ size: "xlarge", centered: true })
  return <DialogLayout inset={2} header={<DialogHeader bold={false} title={item.mention.text} closeLabel="esc close" onClose={dialog.clear} />}>
    <image source={Buffer.from(item.uri.split(",")[1], "base64")} height={Math.max(3, size().height - 8)}
      width="100%" fit="fit" protocol="auto" />
  </DialogLayout>
}
