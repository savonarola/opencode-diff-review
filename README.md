# Diff review

Review changes in the terminal and add comments to the current session's prompt.
This plugin replaces the built-in diff viewer in OpenCode v2.6.7.

## Install from GitHub (recommended)

Add these entries to the `plugins` array in `~/.config/opencode/cli.json`:

```json
{
  "plugins": [
    "-opencode.diffs",
    "github:savonarola/opencode-diff-review#main"
  ]
}
```

This repository is private. If Git needs credentials, sign in with a GitHub account that has access:

```sh
gh auth login
gh auth setup-git
```

Open `/diff` inside a session and look for the active and inactive comment counts in the footer.

To update to the latest commit on `main`, run:

```sh
opencode plugin update 'github:savonarola/opencode-diff-review#main'
```

If a running terminal still shows the previous version, reopen the terminal client and resume your session.
Remove both entries to restore the built-in viewer. The plugin stores its own view preferences.

## Compare revisions

Press `d` in the viewer to choose **Compare revisions** or **Show commit**.
Pick a branch, tag or recent commit, or choose **Enter a revision** to type a Git revision.

| Command | Changes shown |
|---|---|
| `/diff` | Open the viewer with its regular diff sources |
| `/diff HEAD~3` | Changes from three commits back to the working tree, including staged and unstaged edits to tracked files |
| `/diff main feature` or `/diff main..feature` | Differences between the two branch tips |
| `/diff main...feature` | Changes from the common ancestor to `feature` |
| `/diff v1.0 HEAD` | Differences between a tag and the current commit |
| `/show abc123` | Changes introduced by one commit |
| `/show` | Changes introduced by `HEAD` |

These comparisons run Git in the session directory on the terminal client.
For a merge commit, `/show` compares against its first parent.
Renames appear as a deletion and an addition.

## Review a diff

1. Open `/diff` inside a session. The home screen supports browsing only.
2. Click a line number or drag along the gutter within one side of a hunk. Enter a comment.
3. Repeat across files. New comments are active. Click a single-line marker or the comment below the file to edit, toggle or delete it.
4. Press `c` to manage comments. Use the arrow keys to select a comment, `Space` to toggle it, `Enter` to edit it and `Delete` to remove it. Editing preserves its status.
5. Press `Ctrl+Enter` or click **Add to prompt** to append active comments and their excerpts to the current draft.
6. Edit the review in the session prompt. Press Enter when you want to send it.

Each session keeps a separate review for each command and its revision arguments.
Repeat the command to restore its comments, statuses and source excerpts, even after a branch moves.
The picker and equivalent commands share a review. For example, `/diff main feature` and `/diff main..feature` share comments.
`/diff main...feature`, `/show feature` and plain `/diff` each have their own comments.
The plugin turns off comments after adding them to the draft.
Turn a comment on again to reuse it.

Press `c` to open the comment list, then use these controls:

- `x` **Disable all** turns off every comment in the current review, including orphaned comments.
- `o` **Remove all orphaned** asks for confirmation before deleting active and inactive comments that have no match in the current diff. Check the diff source first. A comment may still match another source.

The file tree shows `●` for files with active comments and `○` for files with only inactive comments.
The gutter uses the same markers at the start of each commented range.
If a snippet moves, the viewer follows a unique match on the same side of the file in the current diff.
Missing or ambiguous matches appear under **Orphaned comments** below the files.
Active orphaned comments enter the draft with their original locations. Use `c` to manage them when the tree is hidden.
Ranges cannot span separate hunks or virtual chunks in large added files.

## Development

### Run a local checkout

From the repository root, run `bun install --frozen-lockfile`.
If you installed from GitHub, replace the GitHub entry in `cli.json` with the absolute path to the checkout.
Keep `-opencode.diffs` in the array.

If neither version is configured, try the checkout for one launch:

```sh
OPENCODE_CLI_CONFIG_CONTENT="{\"plugins\":[\"-opencode.diffs\",\"$PWD\"]}" opencode
```

Run `bun run check` and `bun run test`. The tests use a terminal renderer and a mock session client.

### Update the upstream viewer

The `upstream` branch contains unmodified files from
[v2.6.7](https://github.com/anomalyco/opencode/tree/e78283a2217c8c7501c5b45a4687ab1781f8e8c2).
The `main` branch holds the external plugin adapters and review code.

To update, check out `upstream` in a separate worktree. Copy the tracked paths from a pinned upstream checkout.
Check for renamed files and new dependencies. Commit the import with the tag and commit ID.
Merge `upstream` into `main`, resolve conflicts, and repeat the tests.
Check `/diff` from home and from a session before pushing both branches.
