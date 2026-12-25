import type { Plugin } from "@opencode/plugin/tui"
import { randomUUID } from "node:crypto"
import { label, prompt, type Anchor, type Comment } from "./model"
import { appendReview } from "./editor"

export type Review = ReturnType<typeof createReview>

export function createReview(ctx: Plugin.Context, sessionID: string, close: () => void) {
  const { dialog, toast } = ctx.ui
  const [state, update] = ctx.storage.store<{ comments: Comment[] }>(`review-${sessionID}`, {
    initial: { comments: [] },
  })
  let inserting = false
  const comments = () => state.comments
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
      if (!existing) draft.comments.push({ ...target, body, id: randomUUID() })
      else {
        const row = draft.comments.find(c => c.id === existing.id)
        if (row) row.body = body
      }
    }).catch(() => error("Could not save comment"))
  }

  async function manage(c: Comment) {
    const action = await dialog.select({
      title: label(c),
      options: [{ title: "Edit", value: "edit", description: c.body }, { title: "Delete", value: "delete" }],
    })
    if (action === "edit") return edit(c, c)
    if (action === "delete" && !inserting) {
      await update(draft => {
        draft.comments = draft.comments.filter(row => row.id !== c.id)
      }).catch(() => error("Could not delete comment"))
    }
  }

  async function submit() {
    if (inserting || !comments().length) return
    const batch = comments().map(c => ({ ...c }))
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
          draft.comments = draft.comments.filter(c => inserted.get(c.id) !== c.body)
        })
      } catch {
        return error("Review added to prompt. Could not clear comments.")
      }
    } catch {
      error("Could not add review to prompt. Comments retained.")
    } finally {
      inserting = false
    }
  }

  async function list() {
    if (!comments().length) {
      return dialog.alert({ title: "No comments yet", message: "Click a line number or drag along the gutter to add a comment." })
    }
    const id = await dialog.select({
      title: "Review comments",
      options: [
        ...comments().map(c => ({ value: c.id, title: label(c), description: c.body })),
        { value: "submit", title: "Add review to prompt" },
      ],
    })
    if (id === "submit") return submit()
    const item = comments().find(c => c.id === id)
    if (item) return manage(item)
  }
  return { comments, edit, manage, list, submit }
}
