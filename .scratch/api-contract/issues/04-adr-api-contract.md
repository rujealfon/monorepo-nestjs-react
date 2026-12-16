# ADR: the API contract (generated schemas, Problem Details errors)

Status: resolved
Blocked by: 03

Spec: `../spec.md`

Record the decision as `docs/adr/0001-api-contract.md` (the first ADR; `docs/adr/`
does not exist yet). Context: hand parsers, Nest's default error body, and the shared
schema package that was decided against. Decision: the spec's Decisions. Consequences:
one contract in `openapi.json` for responses and errors, generated parsers in the app at
about 7.7 KB gzipped, the `ProblemDetails` schema with the `errors` extension
(`pointer` as `#/<field>`, or `parameter`), and `type`: `about:blank` except the one
validation URI, which lives at a GitHub docs page in this repo. Record that changing a
`type` URI (e.g. moving to the app's own domain, or renaming the repo) is a breaking
contract change, and that `type` stays a plain string so new types never break old
clients. Note that the decisions were reviewed by a consultant and settled with the
repo owner.

Write it after 01–03 land so it describes what shipped; check every claim against the
merged code.

## Comments

Implemented in `3f8ad57` on `feat/api-contract`, with measurement wording corrected in
`110f7b6` to scope the ~7.7 KB gzipped figure to `zTask.parse` and record the measured
~+6.2 KB app bundle delta.
