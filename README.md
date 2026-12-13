# monorepo-nestjs-react

pnpm workspace managed with [Turborepo](https://turborepo.com).

| Path        | What                                       | Dev URL               |
| ----------- | ------------------------------------------ | --------------------- |
| `apps/api`  | NestJS API                                 | http://localhost:3000 |
| `apps/app`  | React + Vite + TanStack Router             | http://localhost:5173 |
| `packages/` | Shared packages (none yet)                 |                       |

## Commands

Run from the repo root (Node ^22.22.3, ^24.15.0 or >= 26, pnpm 11):

```sh
pnpm install
pnpm dev           # run both apps in watch mode
pnpm build
pnpm lint
pnpm format:check  # verify formatting
pnpm check-types
pnpm test          # unit tests
pnpm test:e2e      # API e2e tests
```

Run a task for one app with a filter, e.g. `pnpm turbo dev --filter=api`.

## Commits

Commit messages and PR titles must follow [Conventional Commits](https://www.conventionalcommits.org), e.g. `feat(api): add health endpoint`. The `.husky/commit-msg` hook lints them with [commitlint](https://commitlint.js.org) locally, and the `pr-title` check lints the PR title, which becomes the commit subject on `main` because the repo allows only squash merges and takes the subject from the PR title.

## Releases

[semantic-release](https://semantic-release.gitbook.io) creates a GitHub release after CI passes on `main`: it tags `vX.Y.Z` and writes the notes from the commits. There is no npm publish, no committed `CHANGELOG.md`, and no PR or issue comments.

The commit type decides the bump:

| Commit | Release |
| --- | --- |
| `!` after any type (`feat!:`, `fix(api)!:`), or a `BREAKING CHANGE:`/`BREAKING-CHANGE:` footer | major |
| `feat` | minor |
| `fix`, `perf`, `revert` | patch |
| anything else | none |

Writing a PR so it releases correctly:

- PRs land as squash commits titled by the PR title, so the title's type drives the version. A breaking change needs `!` in the title or a breaking footer in the PR body, which becomes the commit body.
- The footer must be a plain upper-case line starting with the keyword: markdown, indentation or a lowercase "breaking change:" is not a footer. Put it last, since lines after it can be absorbed into the note.
- GitHub's Revert button titles a PR `Revert "..."`, which the `pr-title` check rejects: retitle it `revert: ...`.

Operating it:

- Preview the next release from an up-to-date `main` with `GITHUB_TOKEN=$(gh auth token) pnpm release --dry-run`. It creates no tag or release, but it does fetch tags and notes. Run it only on `main`: from another branch it force-updates your local `main` and then exits without a preview.
- If the tag was pushed but creating the release failed, a re-run treats the tag as released and does nothing. Create the release for that tag by hand, or, while `main` still points at it, delete the tag and run it again.
- If `main` moves before the release job checks out, that run exits without tagging and the next successful push releases both.
