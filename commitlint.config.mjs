export default {
  extends: ['@commitlint/config-conventional'],
  // The pr-title workflow exports PR_TITLE. There, commitlint's default ignores
  // must be off so titles like `Revert "..."` are rejected and retitled to a
  // conventional message semantic-release can read. The local hook keeps the
  // defaults, so `git revert` commits still pass (unless your shell happens to
  // export PR_TITLE, which switches the hook to the strict mode too).
  defaultIgnores: !process.env.PR_TITLE,
}
