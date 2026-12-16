# Validation error (Problem Details)

The API answers validation failures with HTTP `400 Bad Request` and
`Content-Type: application/problem+json`.

- `type`:
  `https://github.com/rujealfon/monorepo-nestjs-react/blob/main/docs/problems/validation-error.md`
- `title`: `Validation failed`
- `status`: `400`
- `detail`: absent. Each failure is in the `errors` extension member.

Validation runs through `StandardSchemaValidationPipe` (as
`ProblemDetailsValidationPipe`) on request bodies (`@Body({ schema })`) and
route parameters (`@Param(name, { schema })`).

## `errors`

`errors` is a non-empty array with one entry per failing issue. Very large
lists are truncated and end with an entry whose `detail` is `Further validation
errors were omitted`. Each entry has a `detail` string and exactly one location
member:

- `pointer`: for request body fields. A JSON Pointer into the request body
  written as a URI fragment, e.g. `#/name` for the `name` field (`#/account/id`
  for a nested field, `#` when the issue is about the body as a whole, such as
  an empty PATCH). Segment characters `~` and `/` are escaped as `~0` and
  `~1`.
- `parameter`: for route parameters, the parameter's name (e.g. `"id"`),
  instead of `pointer`.

Clients must ignore members they do not recognize (RFC 9457 §3.2).

## Examples

Response to `POST /tasks` with `{ "name": "" }`:

```http
HTTP/1.1 400 Bad Request
Content-Type: application/problem+json

{
  "type": "https://github.com/rujealfon/monorepo-nestjs-react/blob/main/docs/problems/validation-error.md",
  "title": "Validation failed",
  "status": 400,
  "errors": [
    {
      "detail": "Too small: expected string to have >=1 characters",
      "pointer": "#/name"
    }
  ]
}
```

Response to `GET /tasks/abc`:

```json
{
  "type": "https://github.com/rujealfon/monorepo-nestjs-react/blob/main/docs/problems/validation-error.md",
  "title": "Validation failed",
  "status": 400,
  "errors": [
    {
      "detail": "Expected a positive integer id",
      "parameter": "id"
    }
  ]
}
```

Other HTTP errors use `type: "about:blank"` with the status phrase as `title`
(RFC 9457 §4.2.1). Responses with status 500 or above carry no `detail`.
