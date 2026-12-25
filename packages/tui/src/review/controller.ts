import type { Plugin } from "@opencode/plugin/tui"
import { createHash, randomUUID } from "node:crypto"
import type { Comparison } from "./git"
import { isActive, label, locate, prompt, type Anchor, type Comment, type LocatedComment } from "./model"
import { appendReview } from "./editor"

export type Review = ReturnType<typeof createReview>

function reviewKey(sessionID: string, query?: Comparison) {
  const key = `review-${sessionID}`
  if (!query) return key
  const args = query.kind === "show"
    ? ["show", query.revision]
    : ["diff", query.from, query.to, !!query.mergeBase]
  return `${key}-${createHash("sha256").update(JSON.stringify(args)).digest("hex")}`
}

export function createReview(ctx: Plugin.Context, sessionID: string, close: () => void,
  files?: () => readonly { file: string; patch?: string }[] | undefined, query?: Comparison) {
  const { dialog, toast } = ctx.ui
  const [state, update] = ctx.storage.store<{ comments: Comment[] }>(reviewKey(sessionID, query), {
    initial: { comments: [] },
  })
  let inserting = false
  const cache = new Map<string, { patch?: string; location: Pick<LocatedComment, "line" | "end" | "orphaned"> }>()
  const comments = (): LocatedComment[] => {
    const current = files?.()
    if (!current) return state.comments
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

  async function disableAll() {
    if (inserting || !state.comments.some(isActive)) return
    await update(draft => {
      for (const c of draft.comments) c.active = false
    }).catch(() => error("Could not disable all comments"))
  }

  async function removeOrphans() {
    if (inserting) return
    const ids = new Set(comments().filter(c => c.orphaned).map(c => c.id))
    if (!ids.size) return
    const confirmed = await dialog.confirm({
      title: "Remove all orphaned comments?",
      message: `Permanently delete ${ids.size} orphaned ${ids.size === 1 ? "comment" : "comments"} from this review? Other diff sources may still show matching lines.`,
      label: { confirm: "Remove", cancel: "Cancel" },
    })
    if (!confirmed || inserting) return
    const remaining = new Set(comments().filter(c => c.orphaned && ids.has(c.id)).map(c => c.id))
    if (!remaining.size) return
    await update(draft => {
      draft.comments = draft.comments.filter(c => !remaining.has(c.id))
    }).then(() => remaining.forEach(id => cache.delete(id))).catch(() => error("Could not remove orphaned comments"))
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

  return { comments, edit, manage, toggle, remove, disableAll, removeOrphans, submit }
}
