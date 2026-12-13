export default {
  extends: ['@commitlint/config-conventional'],
  // CI exports PR_TITLE. There, commitlint's default ignores must be off so
  // titles like `Revert "..."` are rejected and retitled to a conventional
  // message semantic-release can read. The local hook keeps the defaults, so
  // `git revert` commits still pass.
  defaultIgnores: !process.env.PR_TITLE,
}
