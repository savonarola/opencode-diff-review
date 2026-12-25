import { execFile } from "node:child_process"
import { promisify } from "node:util"
import type { DiffFile } from "../feature-plugins/system/diff-viewer"

export type Comparison =
  | { kind: "show"; revision: string }
  | { kind: "compare"; from: string; to?: string; mergeBase?: boolean }

export function parseComparison(command: "diff" | "show", input = ""): Comparison | undefined {
  const args = input.trim() ? input.trim().split(/\s+/) : []
  if (args.some(arg => arg.startsWith("-") || arg.includes("\0"))) throw Error("Expected a Git revision, not an option.")
  if (command === "show") {
    if (args.length > 1 || args[0]?.includes("..")) throw Error("Usage: /show [commit]")
    return { kind: "show", revision: args[0] ?? "HEAD" }
  }
  if (!args.length) return
  const [from, to] = args
  const range = /^(.+?)\.{2,3}(.+)$/.exec(from)
  if (args.length === 1 && range && !range[2].startsWith(".") && !range[2].includes("..")) {
    return { kind: "compare", from: range[1], to: range[2], mergeBase: from.includes("...") }
  }
  if (args.length > 2 || args.some(arg => arg.includes(".."))) throw Error("Usage: /diff [revision [revision]] or /diff base...tip")
  return { kind: "compare", from, to }
}

export function describe(query: Comparison) {
  if (query.kind === "show") return query.revision
  return `${query.from}${query.mergeBase ? "..." : " → "}${query.to ?? "working tree"}`
}

const exec = promisify(execFile)
async function git(cwd: string, ...args: string[]) {
  const { stdout } = await exec("git", args, { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, timeout: 30000 })
  return stdout
}

async function resolve(cwd: string, revision: string) {
  try {
    const id = (await git(cwd, "rev-parse", "--verify", "--end-of-options", `${revision}^{commit}`)).trim()
    if (/^[0-9a-f]{40,64}$/.test(id)) return id
  } catch {
    // Keep Git's command line and process details out of the viewer.
  }
  throw Error(`Cannot resolve commit: ${revision}`)
}

export async function revisionOptions(cwd: string) {
  const [refs, log] = await Promise.all([
    git(cwd, "for-each-ref", "--format=%(refname:short)", "refs/heads", "refs/remotes", "refs/tags"),
    git(cwd, "log", "--all", "-100", "--format=%h %s"),
  ])
  return [
    { title: "HEAD", value: "HEAD" },
    ...refs.split("\n").filter(Boolean).map(name => ({ title: name, value: name })),
    ...log.split("\n").filter(Boolean).map(title => ({ title, value: title.split(" ")[0] })),
  ]
}

// Git emits NUL-delimited raw metadata followed by patches in the same order.
// Read paths from the metadata so quoted names and spaces survive unchanged.
function parseFiles(output: string): DiffFile[] {
  if (!output) return []
  const boundary = output.indexOf("\0\0")
  const metadata = output.slice(0, boundary).split("\0")
  const patches = output.slice(boundary + 2).split(/(?=^diff --git )/m)
  if (boundary < 0 || metadata.length !== patches.length * 2) throw Error("Unexpected Git diff format.")
  return patches.map((text, i) => {
    const status = metadata[i * 2].slice(-1)
    const hunk = text.search(/^@@ /m)
    const patch = hunk === -1 ? undefined : text
    const changes = hunk === -1 ? "" : text.slice(hunk)
    return {
      file: metadata[i * 2 + 1],
      status: status === "A" ? "added" : status === "D" ? "deleted" : "modified",
      additions: changes.match(/^\+/gm)?.length ?? 0,
      deletions: changes.match(/^-/gm)?.length ?? 0,
      patch,
    }
  })
}

export async function compare(cwd: string, query: Comparison, context: number) {
  const flags = ["--raw", "-z", "--patch", "--no-renames", "--no-ext-diff", "--no-textconv",
    "--no-color", "--no-relative", "--submodule=short", `--unified=${context}`]
  let from: string
  let to: string | undefined
  if (query.kind === "show") {
    to = await resolve(cwd, query.revision)
    const parents = (await git(cwd, "rev-list", "--parents", "-1", to, "--")).trim().split(" ")
    if (parents.length === 1) {
      return parseFiles(await git(cwd, "diff-tree", "-r", "--root", "--no-commit-id", ...flags, to, "--"))
    }
    from = parents[1]
  } else {
    from = await resolve(cwd, query.from)
    if (query.to) to = await resolve(cwd, query.to)
    if (query.mergeBase && to) {
      try {
        from = (await git(cwd, "merge-base", from, to)).trim()
      } catch {
        throw Error("Could not find a common ancestor for these revisions.")
      }
    }
  }
  return parseFiles(await git(cwd, "diff", ...flags, from, ...(to ? [to] : []), "--"))
}
