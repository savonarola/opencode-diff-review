import type { Plugin } from "@opencode/plugin/tui"
import { randomUUID } from "node:crypto"
import { isActive, label, locate, prompt, type Anchor, type Comment, type LocatedComment } from "./model"
import { appendReview } from "./editor"

export type Review = ReturnType<typeof createReview>

export function createReview(ctx: Plugin.Context, sessionID: string, close: () => void,
  files?: () => readonly { file: string; patch?: string }[]) {
  const { dialog, toast } = ctx.ui
  const [state, update] = ctx.storage.store<{ comments: Comment[] }>(`review-${sessionID}`, {
    initial: { comments: [] },
  })
  let inserting = false
  const cache = new Map<string, { patch?: string; location: Pick<LocatedComment, "line" | "end" | "orphaned"> }>()
  const comments = (): LocatedComment[] => {
    if (!files) return state.comments
    const current = files()
    return state.comments.map(c => {
      const patch = current.find(f => f.file === c.file)?.patch
      let entry = cache.get(c.id)
      if (!entry || entry.patch !== patch) {
        const { line, end, orphaned } = locate(c, patch)
        entry = { patch, location: { line, end, orphaned } }
        cache.set(c.id, entry)
      }
      return { ...c, ...entry.location }
    })
  }
  const error = (message: string) => toast.show({ variant: "error", message })

  async function edit(target: Anchor, existing?: Comment) {
    if (inserting) return
    const body = (await dialog.prompt({
      title: label(target),
      description: target.snippet.slice(0, 240),
      placeholder: "Review comment",
      value: existing?.body,
    }))?.trim()
    if (!body || inserting) return
    await update(draft => {
      if (!existing) draft.comments.push({ ...target, body, id: randomUUID(), active: true })
      else {
        const row = draft.comments.find(c => c.id === existing.id)
        if (row) row.body = body
      }
    }).catch(() => error("Could not save comment"))
  }

  async function toggle(c: Comment) {
    if (inserting) return
    await update(draft => {
      const row = draft.comments.find(row => row.id === c.id)
      if (row) row.active = !isActive(row)
    }).catch(() => error("Could not change comment status"))
  }

  async function remove(c: Comment) {
    if (inserting) return
    await update(draft => {
      draft.comments = draft.comments.filter(row => row.id !== c.id)
    }).then(() => cache.delete(c.id)).catch(() => error("Could not delete comment"))
  }

  async function manage(c: Comment) {
    const action = await dialog.select({
      title: label(c),
      options: [
        { title: "Edit", value: "edit", description: c.body },
        { title: isActive(c) ? "Turn off" : "Turn on", value: "toggle" },
        { title: "Delete", value: "delete" },
      ],
    })
    if (action === "edit") return edit(c, c)
    if (action === "toggle") return toggle(c)
    if (action === "delete") return remove(c)
  }

  async function submit() {
    if (inserting) return
    const batch = comments().filter(isActive).map(c => ({ ...c }))
    if (!batch.length) return toast.show({ message: "No active comments" })
    inserting = true
    try {
      close()
      // The panel releases keyboard focus after the current input event.
      await new Promise<void>(resolve => setImmediate(resolve))
      if (!appendReview(ctx, sessionID, prompt(batch))) {
        return error("Open the normal session prompt and retry. Comments retained.")
      }
      const inserted = new Map(batch.map(c => [c.id, c.body]))
      try {
        await update(draft => {
          for (const c of draft.comments) {
            if (inserted.get(c.id) === c.body) c.active = false
          }
        })
      } catch {
        return error("Review added to prompt. Could not turn off comments.")
      }
    } catch {
      error("Could not add review to prompt. Comments retained.")
    } finally {
      inserting = false
    }
  }

  return { comments, edit, manage, toggle, remove, submit }
}
