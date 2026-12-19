---
paths:
  - "app/**"
  - "components/**"
  - "lib/**"
  - "next.config.ts"
  - "proxy.ts"
---

# Web rules (Next.js 16.5 App Router)

`README.md` describes the site as built and `docs/api.md` the contract with the API. What comes next is in `../bookstore-api/docs/guide.md`, section 4. For Next's own APIs, read the guide in `node_modules/next/dist/docs/`, not memory.

## Structure
- There is no `src/` folder. Imports use `@/…` from the repo root.
- `app/(store)/`: `/`, `/book/[slug]` and `/cart`, under one layout that stays mounted so the 3D scene survives the move between them. `app/(shelves)/`: `/tu-sach` and `/tu-sach/[slug]`. `app/(deep)/`: `/diem-sach` and `/diem-sach/[slug]`. `app/(legal)/`: the four policy pages.
- `app/api/`: this site's own routes. Today: a book's detail for the browser, and the API's webhook (`revalidate`).
- `components/<area>/`: `home`, `bookshelf`, `shelves`, `deep`, `legal`, `marks`, `transitions`, `providers`, and `three` for the WebGL scene.
- `lib/api/`: `endpoints.ts` (every path), `contracts.ts` (every shape), `http.ts` (the server's client), `errors.ts`, `cache.ts` (profiles and tags), `browser.ts` and `queryClient.ts` (the browser's side).
- `lib/data/`: the server's reads, one cached function per resource.
- `lib/mock-api/`: the stand-in API. Only `lib/api/` imports it.
- `lib/copy.ts`: the interface's own words, in Vietnamese. The shop's words (its name, policies, shelves, posts) come from the API.

## Styling
- Tailwind CSS 4 utilities in the markup. The theme's colours are CSS custom properties in `app/globals.css`, exposed to Tailwind there (`text-ink`, `bg-surface`, `border-ink`, `bg-night`, `text-coral`). Use them, never a raw hex value in a component. No CSS Modules, no second styling system.
- Three themes (Sáng, Màu sách, Tối) change those properties: check a visual change in all three.
- A Tailwind class must appear whole in the source. One built by concatenation, or glued to `${` in a template string, is never generated.
- If an edit to `globals.css` doesn't show in `next dev`, look at the CSS the server sent before debugging the rule: the dev build can serve a stale copy.
- `app/globals.css` and `components/three/BookScene.ts` are formatted by hand. Edit them with exact replacements, and never run a formatter over them.

## Components
- Server Components by default. `"use client"` goes on the interactive leaf, never on a `page.tsx` or `layout.tsx`.
- Everything a reader or a search engine needs is in the server-rendered HTML. The 3D scene loads as a separate chunk after hydration and adds to it: no content exists only in the canvas.
- Motion honours `prefers-reduced-motion`: an animation has a reduced path, or doesn't run.
- Accessible: labels on inputs, correct roles, visible focus states, and the keyboard can do what the pointer can.
- Before creating a component, look in `components/` for one to reuse or extend.

## Reading the API
- Pages read on the server, through `lib/data/*`: a function with `"use cache"`, a `cacheLife` profile from `PROFILES` and tags from `TAGS` (`lib/api/cache.ts`).
- `lib/api/http.ts` is the only code that calls the API (`apiItem`, `apiItemOrNull`, `apiPage`, `apiAll`): a timeout, retries with backoff, a request id, and a check of the answer's envelope. It is `server-only`.
- The browser calls only this site's own routes, through `lib/api/browser.ts` and the query cache in `lib/api/queryClient.ts`. It never sees the API's address or token.
- A new resource needs four things together: its path in `endpoints.ts`, its shape in `contracts.ts`, its tag in `cache.ts` (in `TAGS` and in `TAG_PATTERN`, or the webhook refuses it), and its row in `docs/api.md`.
- Prices and stock are cached like the rest, under the `offers` profile (refreshed every five minutes, expired at once by the webhook), and checked again at checkout. Reading them uncached in a page is the guide's open decision 9: measure before doing it.
- Never `res.json() as T`, and never a second hand-written copy of a contract type.

## Writing to the API (planned: sign-in, checkout, account, admin)
- The web is a thin backend. Sign-in and sign-out are route handlers under `app/api/auth/` that set httpOnly cookies on this site's own domain. The browser never holds an API token. Staff cookies are scoped to the admin host with the `__Host-` prefix.
- Server components and server actions attach the token to each API call. Client-side tables go through `app/api/bff/[...path]`.
- Every route handler that changes state rejects cross-site requests by checking `Sec-Fetch-Site` (or `Origin`). Server actions already compare `Origin` with `Host`; route handlers don't.
- Checkout makes one `Idempotency-Key` per attempt in the browser and reuses it on retries and double clicks. The route handler forwards it.
- `proxy.ts` only redirects visitors who aren't signed in. The API makes every permission decision.
- What belongs to one visitor (checkout, account, and the cart once the API holds it) is never cached.
- After a write, expire what it changed: `updateTag` in a server action, `revalidateTag(tag, { expire: 0 })` in a route handler. `revalidateTag` with one argument is deprecated.
- Forms validate in the browser for the reader's sake and on the server for safety, and show the API's field errors from its problem document. Branch on `status` and `code`, never on `detail`.

## Performance
- Start independent reads together (`Promise.all`); put slow sections behind `<Suspense>`.
- Numbers come from a production build (`npm run build`, then `next start`), never from `next dev`.
- The 3D scene picks a quality tier per device (`components/three/quality.ts`). Check a change to the scene on the low tier too: `?quality=low` forces it.
- The scene draws only when something moves. Don't add work that runs every frame while the page is idle.
- Frame timings need a real GPU: a software renderer's timings mislead.
- Add `memo`, `useMemo` or `useCallback` only where the React Profiler shows a cost. React Compiler is not enabled here.
- Pictures go through `next/image`, from the hosts in `NEXT_PUBLIC_IMAGE_SOURCES`. The 3D scene loads covers itself (`components/three/imageTools.ts`).
