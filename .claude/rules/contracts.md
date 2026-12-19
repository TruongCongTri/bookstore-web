---
paths:
  - "src/**/*.dto.ts"
  - "src/modules/**/store/**"
  - "src/modules/**/admin/**"
  - "src/common/**"
  - "lib/api/**"
  - "lib/data/**"
  - "app/api/**"
  - "docs/api.md"
---

# Contract rules

The contract is what `bookstore-web/docs/api.md` describes and the OpenAPI spec states. These rules hold on both sides.

## Shapes
- One item is `{ "data": { … } }`. A page of a list is `{ "data": [ … ], "meta": { "nextCursor": "…" | null, "limit": 24 } }`.
- `limit` is an integer from 1 to 100, 24 by default. `cursor` is opaque: the previous page's `nextCursor`, passed back as it is. A limit out of range, or a cursor the API didn't make, is a 400.
- Filters are `filter[name]=value`; a list of values is comma-separated (at most 100 ids). Filter and sort names are an allowlist: one that a list doesn't take is a 400, never ignored.
- Each list has a fixed default order, and the web relies on it.
- Per resource: a summary with only what lists show, and a detail with only what its page shows, on its own endpoint. No field goes out that no reader uses.
- Errors are RFC 9457 problem documents (`application/problem+json`): `type`, `title`, `status`, and optionally `detail`, `code` (machine-readable) and `requestId`. Clients branch on `status` and `code`, never on `detail`.
- A 400 for invalid input also lists the failing fields, in `errors`: `[{ "field": "…", "message": "…" }]`. Forms show each message beside its field.

## Values
- Field names are camelCase. Unknown or none is `null`. An empty list is `[]`, never null. URLs are absolute `https`.
- Money is an integer in the currency's minor units, with an ISO 4217 `currency` (VND: whole đồng). Never a float, and never divided by a hard-coded 100.
- Timestamps are ISO 8601 strings. A date-only field is `YYYY-MM-DD` and says so.
- Colours are `#rrggbb`.
- A book is an edition. Its public `id` is a positive integer, which browsers keep in their carts. Whether `/store/*` keeps integers or exposes the tables' UUIDs is an open decision (the guide's decision 10): don't change the type without it.
- A picture is an `ImageAsset` (`src`, `width`, `height`, `alt`, `sm`, `lg`), served from a host listed in the web's `NEXT_PUBLIC_IMAGE_SOURCES`, with `Access-Control-Allow-Origin: *` because the 3D scene draws pictures into WebGL.
- Rich text is blocks, never HTML.

## In the API
- DTO classes are the contract's source, with class-validator rules and enough `@nestjs/swagger` metadata for the generated spec to be exact.
- Per resource: `CreateXDto`, `UpdateXDto` (a partial of create), `XListQueryDto` (`limit`, `cursor`, `sort`, filters), `XSummaryDto` and `XDetailDto`.
- A response DTO lists every field. A mapper builds it from rows; a row is never returned.
- Removing or renaming a field, a code or a filter is a breaking change, and `oasdiff` fails the build on it. Add first, move the web, then remove.

## In the web
- Every path is in `lib/api/endpoints.ts` and every shape in `lib/api/contracts.ts`, until generated types replace that file. `docs/api.md` changes in the same commit as either.
- No `res.json() as T`. The server's client checks each answer's envelope.

## The webhook
- After an edit commits, the API's outbox calls `POST /api/revalidate` with `{ "tags": [ … ] }` and `X-Signature: sha256=<hex HMAC-SHA256 of the raw body>`.
- `docs/api.md` names the tags and says which edit sends which. A new cached resource needs its tag on both sides.
