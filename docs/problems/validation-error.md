# Validation error (Problem Details)

The API answers validation failures with HTTP `400 Bad Request` and
`Content-Type: application/problem+json`.

- `type`:
  `https://github.com/rujealfon/monorepo-nestjs-react/blob/main/docs/problems/validation-error.md`
- `title`: `Validation failed`
- `status`: `400`
- `detail`: absent. Each failure is in the `errors` extension member.

Validation runs through `StandardSchemaValidationPipe` (as
`ProblemDetailsValidationPipe`) on request bodies (`@Body({ schema })`),
route parameters (`@Param(name, { schema })`) and query parameters
(`@Query(name, { schema })`).

## `errors`

`errors` is a non-empty array with one entry per failing issue. Very large
lists are truncated and end with an entry whose `detail` is `Further validation
errors were omitted`. Each entry has a `detail` string and one location
member:

- `pointer`: for request body fields. A JSON Pointer into the request body
  written as a URI fragment (RFC 6901 §6), e.g. `#/name` for the `name` field
  (`#/account/id` for a nested field, `#` when the issue is about the body as a
  whole, such as an empty PATCH). In each segment `~` and `/` are escaped as
  `~0` and `~1`, and the result is percent-encoded, so the key `first name` is
  `#/first%20name`. A key containing a lone UTF-16 surrogate is reported with
  U+FFFD in its place, so it does not decode back to the exact key.
- `parameter`: for route and query parameters, the parameter's name (e.g.
  `"id"`), instead of `pointer`. For a whole-object query or route schema it is
  the name of the field that failed, or `"query"` / `"param"` when the failure
  is about the parameters as a whole.

An entry may later be located by some other member. Clients should show its
`detail` and ignore an entry location they do not recognize.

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
