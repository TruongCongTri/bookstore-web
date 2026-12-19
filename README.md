# San Hô Books — web

A new storefront for [San Hô Books](https://sanhobooks.com). The home page borrows the interaction
model of an immersive 3D bookshelf: a scroll-driven tour of new releases, then the whole catalogue
standing on a WebGL shelf. Everything the shop shows (books, prices, 3D designs, sample pages, posts,
shelves, policies, its own name and words) comes from San Hô's REST API. Until the backend is up, a stand-in
inside the app serves that API from the existing San Hô WooCommerce store (see "Data: San Hô's API").

```bash
npm install
npm run dev     # http://localhost:3000
npm run build   # prerenders every page from the API; cp .env.example .env.local to point it elsewhere
```

## Stack

- **Next.js 16.5** (App Router, Cache Components). Data is read from the API in Server Components with
  `"use cache"`, a `cacheLife` profile per resource and tags the backend's webhook expires, so pages are
  prerendered and refreshed in the background.
- **Three.js** — books, spines, shadows (`components/three`), loaded as a separate chunk after hydration.
- **GSAP** (ScrollTrigger, SplitText) — shelf/selection tweens, text reveals.
- **Lenis** — smooth scrolling, driven by GSAP's ticker so scroll, ScrollTrigger and WebGL stay in sync.
- **Tailwind CSS 4**. Fonts: Noto Serif Display (condensed via its `wdth` axis; self-hosted, cut to Latin and
  Vietnamese, `app/fonts/`, SIL OFL), Geist, Geist Mono — all with Vietnamese coverage.

## Data: San Hô's API

Nothing about the shop is written into the pages. Its books, prices, designs, posts, shelves, policies, filter
options, delivery and payment, and its own name and words come from San Hô's REST API. `lib/copy.ts` holds only
the interface's own words. The contract is `lib/api/contracts.ts`, and `docs/api.md` for the backend team.

- **Every endpoint in one place** (`lib/api/endpoints.ts`). The base URL is `SANHO_API_URL`. Until the backend is
  up it is the placeholder `mock://sanho-api/v1`: a stand-in inside the app (`lib/mock-api`) that serves the same
  contract from the sanhobooks.com store. To switch, set `SANHO_API_URL` and the rest of `.env.example`.
- **Each resource carries only what its readers need.**
  - A book comes in four parts:
    - its summary, for listings, search and filters;
    - its offer: price and stock;
    - its design, for the 3D book: size, case, endpapers and their coral, page edges, spine and back art, theme,
      backdrop;
    - its detail: its page's copy, photos, sample pages and links.
  - A post comes in two: a summary for lists, and a detail with its body.
  - Pages send the first three parts of every book. A book's detail comes only when its page is read.
- **The server's client** (`lib/api/http.ts`) runs on the server only, so the API's address and token never reach
  the browser.
  - Every call has a timeout and an `X-Request-Id` for the logs.
  - Failures worth retrying are retried with backoff, as `Retry-After` asks.
  - Lists are read page by page, by cursor.
  - Each answer is checked to be the contract's envelope. Errors are problem documents, thrown as `ApiError`.
- **The server's cache** (`lib/data/*`, `lib/api/cache.ts`) is one `"use cache"` function per resource, with tags
  and a profile from `next.config.ts`.
  - The profiles: `catalog` refreshes hourly, `offers` every five minutes, `settings` daily. A refresh runs
    behind the reader, who gets the copy the server has. That copy is kept for a day (a week for `settings`),
    also while the API is down. A page nobody opened in that time is rendered while its reader waits.
  - The backend's webhook, `POST /api/revalidate` (signed with `REVALIDATE_SECRET`), expires tags the moment
    something is edited.
  - Every page is prerendered.
- **In the browser.**
  - The root layout gives every page the site's data: settings, shelves, filter options, policies, delivery
    (`components/providers/SiteData.tsx`).
  - A book's detail comes from this site's route `GET /api/books/{id}/detail`, prerendered for each book and
    refreshed with the catalogue. It goes through a query cache (`lib/api/queryClient.ts`, which follows TanStack
    Query's names so that TanStack can take its place):
    - one request per book, however many components ask;
    - fresh for ten minutes, and retried when it fails;
    - prefetched for the book in view and the one under the pointer;
    - dropped after half an hour unused.
  - The book page renders its own book's detail on the server and seeds the cache with it. The detail is in the
    HTML and isn't fetched again.
  - The pages either side of the one being read (three each way) fill in as their details come. The page being
    read stays where it is on the screen while pages above it grow (`holdPage` in `components/home/Stage.tsx`).
- **Filters** are worked out in the browser, with `useMemo`, from the books on the page and the API's filter
  options: categories, authors and translators (with counts), availability, price ranges and sorts.

## Design concept: the reef

*San hô* is Vietnamese for coral: tiny animals that live together and build, a little at a time, a reef that
the sea's life comes home to. The San Hô mark printed on the books' endpapers is a branch of coral. The home page
reads as a dive down that reef, and it ends on the endpaper.

- **Colours** (`app/globals.css`):
  - **The surface.** The tour, the shelf and the catalogue are sand (`--surface` #eee6dc) with deep-sea ink
    (#13262f).
  - **Below it.** The reviews are the deep sea (`--night` #0f2b36).
  - **Coral marks what you act on** (`--coral` #e8674b): the price pill, the cart count, text selection and
    focus rings.
  - **The end.** The footer is the endpaper: coral paper with the mark printed in pale coral.
  - **Tối** is the sea at night (#0c1b22), with shell-coloured ink and a brighter coral. Its endpaper is the
    deep sea, with the mark in a dimmed coral so the type over it still reads.
  - **Màu sách:** the book's colour takes the coral's place, and the footer becomes that book's endpaper (`endpaperOf` in
    `lib/palette.ts`):
    - the paper in the book's colour;
    - the ink that reads best on it;
    - the mark as a tint that leans away from the ink.
- **The mark.** One geometry (`lib/coralMark.ts`) draws both the 3D endpapers (`canvasTextures.ts`) and the
  page's marks (`components/home/CoralMark.tsx`, an SVG in `currentColor`).
  - **Growing.** It draws itself stroke by stroke from the centre out, then its polyps (the dots) open. A large
    mark behind a section grows as one picture instead, uncovered from its centre out (MotifMark's `whole`; see
    "Large marks" under "Performance").
  - **Swaying.** Large marks rock slowly, as in a current. Sway is off for reduced motion and on low-power
    devices.
  - **Where it appears:**
    - In the nav, before the wordmark. It turns an eighth on hover.
    - In the middle of the stage while the 3D shelf loads, over "Đang bày sách lên kệ". It is drawn from the
      server's HTML, so it shows before any script runs.
    - Behind the shelf row, as a reef that grows again each time the shelf comes (`StageCoral.tsx`).
    - Off the catalogue's top-right corner, and faintly off the reviews' lower left.
    - In the footer, at full strength and running off the corner, as on the endpaper.
- **The footer** opens on the name, defined like a dictionary entry:
  - "San hô:" is set like the other sections' titles;
  - the gloss "[ DANH TỪ · TIẾNG ANH: CORAL ]" follows;
  - then what the name means for the shop.

  The nav takes the endpaper's colours while it is over the footer. On the coral paper the accent is the
  ink, so links there underline on hover instead of changing colour.
- **Contrast.**
  - The endpaper's ink (#0d1c23) is 5.4:1 on the coral and 11.6:1 over the pale mark.
  - The night mark (#985447) keeps the shell-coloured type over it above 4.5:1.
  - Small type on the endpaper keeps the full ink, with no softer grey, so it reads where it crosses the mark.
  - Coral on sand is 2.6:1, so coral never carries small text there. Text on a coral fill is deep-sea ink
    (`--on-coral`).
- **Icons.**
  - `app/icon.svg` is the mark in coral on the deep sea, simplified for small sizes.
  - `app/favicon.ico` (16, 32 and 48 px) and `app/apple-icon.png` (180 px) are rendered from it.
  - The 3D shadows are the deep sea's near-black, which is darker than every theme's page.

## Shelves (Tủ sách)

San Hô's main shelves each have a page. Each shelf is a creature of the reef, chosen for what it says about the
books. The reef itself is at `/tu-sach`: the coral ringed by the six creatures, then every shelf, its creature and
name (linking to its page) over its books on a 3D shelf. Wherever a creature stands for its shelf as a link (the
ring, each shelf's heading, and the rest of the reef below), pointing at it (or focusing it) draws it again, stroke
by stroke in its own order, a little quicker than the first time (MotifMark's `redrawOnHover`).

| Page | Creature | Why that creature | What the page shows |
| --- | --- | --- | --- |
| `/tu-sach/gioi`, Tủ sách Giới (on gender) | Cá ngựa, seahorse | The male seahorse carries the young, so the sea doesn't keep "a man's job" and "a woman's job" apart. | Two seahorses facing each other on violet. Below, the three colours of the women's suffrage movement in Britain (violet, white, green, chosen in 1908), which the page wears. |
| `/tu-sach/van-hoc`, Văn học (fiction) | Ngọc trai, pearl | A pearl starts from a grain that hurts the oyster and grows layer on layer, as a good story does. | The pearl in its shell over a slowly turning nacre sheen. |
| `/tu-sach/phi-hu-cau`, Phi hư cấu (non-fiction) | Ốc anh vũ, nautilus | The nautilus grows by building a larger chamber and moving into it, as understanding does. | A cut nautilus on graph paper, labelled like a textbook plate: the chamber it lives in, a septum, the siphuncle, the first chamber. The book cards are chambers, numbered from the newest down. |
| `/tu-sach/thieu-nhi`, Thiếu nhi (picture books) | Sao biển, starfish | The one star a child can sit down and look at closely, in a tide pool. It also grows back a lost arm. | A tide pool of five starfish. The cards give each book's page count. |
| `/tu-sach/song-ngu`, Song ngữ (bilingual) | Đôi cá, two fish | Two fish swim nose to tail, neither leading, like two languages on one page. | The page split in two, Vietnamese above or left and English below or right, with the fish circling across the seam. The "why" is in both languages. |
| `/tu-sach/bach-khoa`, Bách khoa (encyclopedias for children) | Bạch tuộc, octopus | About two-thirds of an octopus's neurons are in its arms: eight curious heads at once. | The octopus with a topic at the end of each arm, linked to that book. The eighth arm is left for "the next question". On phones, the topics are a list below it. |

Each page then gives the creature's meaning (its words inking in as it is read, as the footer's manifesto does),
the shelf's books on a 3D shelf with the home page's search, filters and sorting, and the rest of the reef. Each
shelf has its own colours in all three themes (`[data-shelf="…"]` in `app/globals.css`).

**The rest of the reef** (`components/shelves/ReefRow.tsx`) ends each shelf's page ("Các tủ sách khác của rạn")
and the home page's "Tìm sách" ("Tủ sách San Hô"). It is set like a book's edition rows: a row per shelf between
dotted rules, with its creature, its count, its name in the display serif and its line. The creatures grow in one
after another as the list comes into view. Pointing at (or focusing) a row washes it in its creature's colour from
the left, turns the creature and draws it again, steps the name in and types "Vào tủ sách" in (12 steps over
700 ms; only on screens wide enough to give it a column). With reduced motion the wash fades in, nothing moves and
"Vào tủ sách" is always shown. In Màu sách the home page wears a book's colours, which the creatures' own can
vanish into, so there they are drawn in the page's ink with a quarter of their colour (at least 3:1 on any book's
page).

**Which books are on a shelf** (`GET /store/shelves`; in the stand-in, `lib/mock-api/seeds/shelves.ts`):

- **Category shelves.** Five shelves are the store's categories. A book is on the shelf whose `tag` is its
  category, the same tag as the home page's "Thể loại" filter.
- **Giới** is hand-picked across categories, in `GIOI_PICKS` (product ids, in the order shown). Its books stay
  on their category's shelf too. There, their cards carry a small seahorse ("Cũng trong Tủ sách Giới").
- **One creature per book.** `Book.shelf` (from `shelfOf`) is Giới for a picked book, else its category's
  shelf. A book on no shelf wears San Hô's coral. Today that is one book, the coming-soon "Công xưởng xanh của
  Apolline".

**Editing** (the shelves and their pages' words come from the API; with the stand-in, edit
`lib/mock-api/seeds/shelves.ts`):

- **Add or remove a Giới book:** edit `GIOI_PICKS`. The id is the number in the product's sanhobooks.com admin.
- **The pages' words** are `SHELF_PAGES`: the "why", the meaning, the search descriptions, Giới's colours, the
  nautilus plate's labels and the octopus's topic for each book id. The first seven Bách khoa books get an arm
  each, labelled with their topic, or their title if they have none.
- **A new shelf:**
  - add its entry to `SHELVES` and its copy to `SHELF_PAGES` (or, with the real API, in its admin);
  - add a creature to `lib/motifs.ts` if it needs a new one;
  - add its art to `components/shelves/ShelfArt.tsx`;
  - add its colours under `[data-shelf="…"]`.

**Outside the shelf pages, a book wears its shelf's creature:**

- **Home page.**
  - The reef behind the 3D shelf is the creature of the book in front. It crossfades as you move along the
    shelf, and shows the coral for a book on no shelf.
  - The tour ("Sách mới & nổi bật") is a section per shelf. Each section's book is that shelf's highlight, and
    its artwork names the shelf at the top right, linked to the shelf. The nav says whose section it is
    ("[ SÁCH MỚI & NỔI BẬT · TỦ SÁCH GIỚI ]"; on the narrowest phones, the shelf's name alone).
  - Under "Tìm sách", "Tủ sách San Hô" lists the six shelves, a row each with its creature, count and line (see
    "The rest of the reef" above).
  - The nav links to the reef ("[ TỦ SÁCH ]"), and the footer lists every shelf.
- **Book pages.**
  - Under the author, a chip with the creature links to the book's shelf, or to the reef for a book on none.
  - A book without artwork shows its creature faintly on its plain panel.
  - In the colophon, the creature runs off a corner, as the coral runs off the endpaper. It is bottom right, or
    out of the way of the book's photos when it has them.

**The creatures** are drawn in `lib/motifs.ts` as strokes in the coral mark's unit square. They grow and sway as
the coral does (`components/marks/MotifMark.tsx`). Their numbers are rounded to 4 decimal places, because sine
and cosine can differ in the last digit between the server and the browser, which would break hydration.

**The 3D shelves** (`components/bookshelf/`):

- `BookShelf` is the home page's shelf for any list of books: the title strip, the row of spines with the chosen
  book cover-out (drag, scroll sideways, ←/→, Home/End; Enter opens it), the pills on its cover ("+ Xem chi tiết
  +", "+ Mở sách +"), the creature's reef behind it and the bottom bar ("[+]" into the cart, the price, "Đọc thử
  [+]", "Chi tiết [+]"). On the reef page each shelf gets a shorter one.
- Its scene is made as the shelf comes near the screen and let go once it is far, so a page of six keeps three or
  four. Each scene shows its frames on a canvas of its own, made with it and dropped with it. The page's scenes
  share one GPU context (see "Performance" below).
- Without WebGL (or JavaScript) the books are a grid of cards instead (`components/shelves/ShelfBooks.tsx`).
- `ShelfFilters` is "Tìm sách"'s form (search, category, availability, price, sorting), on the home page and the
  shelf pages alike. `ShelfBrowser` puts a `BookShelf` and the form together and keeps the filters in the page's
  URL, with the home page's parameters (`/tu-sach/van-hoc?tinh-trang=con-hang`). For another list of books (an
  author's, a series), give `ShelfBrowser` those books.
- A page sends the browser only what the shelf needs of each book (`lib/sanho/shelfBook.ts`).
- A category shelf shows its books newest first, Giới in the order of its picks.

**A book opened from a shelf's page** (`lib/shelfScope.ts`, `lib/returnTo.ts`, `lib/bookCarry.ts`):

- It opens as it does from the home page's shelf: the rest of the row sinks away, the artwork opens out of a
  horizontal slit and the book flies from its seat onto it. Each page draws with a scene of its own, and a View
  Transition only takes pictures of HTML, so the shelf's scene hands the book over: where it stands on the screen,
  and pictures of the shelf with it and without it. The book's page holds the first picture up where the shelf was
  until its own scene has the book's cover (4 s at most). Then the book flies from there while the second picture
  sinks. This happens only when the book stands cover-out on the screen and motion is welcome. Opened to read, in
  a new tab, or after more than 5 s, the page opens as it does from a link.
- The book's page is brand new, unlike the home page's (whose scene and pages are long made and already in the
  book's colours), so it does its setting up before the book flies or after it lands. Until it lands, its scene
  loads only that book's textures (`BookScene.hush`) and the stream holds just its page. The page takes the
  book's colours, which the shelf hands over too, as soon as the shelf is held up, in 0.35 s instead of 0.9 s.
  Easing them restyles the whole page every frame.
- Its URL says so: `/book/<slug>?tu-sach=gioi`, with the shelf's filters if any. Reading on goes through that
  shelf's books only, in its order and as filtered: the artwork's caption counts them (`[ 7/9 · … ]`), the URL keeps
  the shelf as it changes, and the nav reads "← [Esc] về Tủ sách Giới". Without the parameter, a book's page
  streams every book as before.
- Esc (or the back link) goes back to the shelf's page: the browser's Back when that page is the one before, else
  a link to it. There, the last book read is in front on the shelf and the page is scrolled as it was left.
- The cart opened from a shelf's page comes back to it the same way. The cart is kept in the browser
  (`lib/cartStorage.ts`), and the shelf pages' header counts it ("[ GIỎ HÀNG 2 ]").

**Rendering.**

- The shelf pages are prerendered (`generateStaticParams`).
- The page reads its `params` inside `<Suspense>`. With `partialPrefetching` on, reading the URL at the page's top
  level fails Next's instant-navigation check, even for prerendered params. The fallback is the shelf header, so
  a navigation shows it at once.
- They share the home page's smooth scroll, scrollbar and cursor (`components/shelves/ShelfScroll.tsx`).
- With Cache Components on, Next keeps a page that was left in the document, hidden (React's `<Activity>`), and
  shows it again on return. The shelf pages are kept as they were (filters, the chosen book, the scroll); their
  3D shelves make a new scene when shown again. The shop (`app/(store)`) is built to start from its URL, so it
  starts afresh instead (`components/home/FreshOnReturn.tsx`).

## Điểm sách (the blog)

San Hô's writing about its books (reviews, events, new releases, news: the sanhobooks.com posts) lives in the
deep sea, the reviews' night colours.

- **`/diem-sach`** is a contact sheet of frames, newest first: each frame shows the post's picture, its number on
  the sheet, what kind of post it is and when, its title and its opening. The sheet filters by kind. It is linked
  from the nav, the footer and the home page's reel ("Xem tất cả bài").
- **`/diem-sach/<slug>`** is one post: the headline and picture, the body set for reading (each block develops in,
  soft to sharp), the books it names (linked to their pages), and a reel to the newer and older posts. The home
  page's reel opens these too.
- **The body** comes from the API as blocks (`PostBlock` in `lib/api/contracts.ts`), rendered as React elements
  and never as HTML. The stand-in makes them from WordPress's HTML (`lib/mock-api/woo/postBody.ts`). It keeps
  paragraphs, headings, lists, quotes, pictures with their captions, and a recording. Anything else is dropped:
  - scripts, frames, styles and classes;
  - pictures from anywhere but sanhobooks.com's uploads;
  - links other than http(s) and mailto.

  Posts pasted in from Facebook or the press (with wrappers, emoji as pictures and ad beacons) come out as their
  text.
- **Links in a post** to San Hô pages that also exist here (a book, a shelf, another post, a policy, the home
  page) carry a `ref` from the API, and open here (`lib/sanho/postLinks.ts`). Other links open in a new tab.
- **Pictures.** WordPress gives some uploads with Vietnamese file names in decomposed Unicode (NFD), and those
  addresses 404. The composed form (NFC) loads, so the stand-in composes every upload address first
  (`composedUpload` in `lib/mock-api/woo/normalize.ts`).
- **Rendering.** Every post is prerendered and refreshed with the blog. Any other slug is a 404. The sitemap lists
  the blog and its posts, and the structured data makes them a Blog of BlogPostings, each with a breadcrumb.

## Performance

The page has to run smoothly on a strong laptop and on a weak, slow phone. What it costs, and what adapts:

- **Quality tiers** (`components/three/quality.ts`). The 3D scene guesses the device's tier from what the
  browser says (memory, cores, a phone's small dense screen, data saver) and a 6 ms measure of the processor's
  speed (a slow one holds back styles and layout whatever the GPU), then refines it by the GPU's name once
  its context exists (integrated graphics of a few years ago, entry-level phone GPUs and software renderers come
  down; Apple, NVIDIA, Radeon, Iris Xe, recent Adreno/Mali go up). Per tier: pixel ratio cap (2 / 1.5 / 1, 1.25
  on a low-end phone), anti-aliasing (off on low), shadow map (2048 / 1024 / 1024) and its filter taps (16 / 12 /
  8), anisotropy, and texture sizes (spines 1024 / 768 / 512 px tall, covers, sharp covers kept, typeset backs,
  reader pages). `?quality=low|mid|high` forces one. The tier is also set on `<html data-perf>`: weak devices
  get no backdrop blurs over the canvas and no filters on the big artwork, which the compositor would redo every
  frame, and they change page by a plain crossfade (see "Page transitions").
- **Start-up.** What a first visit to the home page waits for:
  - The first artwork and its title are in the page's HTML and paint with it, under the loading mark, not when
    the scene is ready. The largest paint came at ~5 s on a laptop and on a phone and now comes at ~3.2 s; with
    the CPU slowed four to six times, at 15–21 s and now at 5–8 s.
  - The scene's code is asked for as soon as the stage's script runs, not once the page has hydrated.
  - The room's light (three's `RoomEnvironment`, prefiltered) is baked by `scripts/bake-room-light.mjs` into
    `components/three/roomLight.ts` and uploaded as it is (`roomLightMap.ts`). Made in the browser, it compiled
    five shaders and drew some forty passes each time a scene started. Bake it again after upgrading three: the
    scene warns in development when the revisions differ.
  - The first frame's shaders compile in the background while the first pictures load, and no frame is drawn
    until they have: a frame that draws with a shader still compiling waits for it. The open book's own shaders
    compile when a book's page first shows.
  - The row's covers (some seventy) wait until the tour's books have arrived and the page has had a moment, or
    until the reader is half-way through the tour.

  On a laptop the page's waits on the GPU's process as the scene starts went from 1.4–1.6 s in most runs to
  ~0.7 s (what is left is the making of the WebGL context), and the scene is ready at ~3.9 s instead of ~4.8 s.
  With the CPU slowed four to six times the scene is ready no sooner: there the page's own script and layout
  come first.
- **Resolution governor** (`BookScene.govern`). While the scene animates, the gaps between frames say whether
  the device keeps up. Under ~48 fps it draws a fifth fewer pixels a side; if frames got no quicker (a display
  capped at 30 fps, a busy CPU) the step is undone and it stops trying. Keeping up for a while, it tries a little
  sharper again, never back to a ratio that proved too much.
- **Drawing only when something moves.** A still shelf costs nothing; the canvas isn't drawn once the stage has
  scrolled away.
- **Draw calls.** A board's four edges are one draw (not four), the page block drops its never-seen spine face
  and its endpapers aren't drawn while the book is shut, and closed books cast their shadows as plain boxes all
  in one instanced draw (a book's own parts cast only while it is open or its boards swing). The full shelf went
  from ~1140 draws a frame to ~295. A shut book is now one draw (`components/three/bookMesh.ts`): one mesh made
  of the parts' geometry, with one material that moves each part to its place (the boards still swing on their
  hinges) and picks each face's picture, tint and roughness in the shader. The parts themselves are drawn only
  while a book lies open or shows an edition's effect. A render of the moving shelf went from 149 draws to 16
  (in one traced run on a laptop, 58 → 90 fps), of the tour from 64 to 9, of the still tour from 14 to 3.
- **Shadows on the backdrop.** The soft filter first takes five samples (the middle and four round the rim);
  where they agree — wholly lit, as most of the backdrop is, or wholly in shadow — that's the answer, and the
  full filter runs only in the penumbrae.
- **Texture memory.** Only what is seen is made: the back cover once a book might be turned round (featured,
  near the selection, in hand, spun into the cart), the board insides and printed endpaper when it is first
  read. On a weak device only the tour's current book and its neighbours keep sharp covers. All 66 books' textures
  went from ~400 MB of GPU memory (plus ~300 MB of canvases) to ~80 MB on a strong device and ~40 MB on a weak one.
- **One GPU context for a page's shelves** (`components/three/sharedGl.ts`). The reef page has six shelves, each
  a scene. With a context each, every shelf scrolled to compiled its shaders again and made its own room light (a
  fifth of a second of stall each on a laptop), and browsers keep only a handful of contexts. Now the scenes take
  turns at one hidden WebGL canvas, and each copies its frame to a 2D canvas of its own. The GPU's name is asked
  for once a page, not once a scene: the answer comes from the GPU's process, which is busy just then.
- **Canvas textures** (`components/three/canvasUpload.ts`). Spines, typeset backs, page edges, endpapers, trimmed
  covers and reader pages are drawn on 2D canvases. Chrome fills an sRGB texture from such a canvas by reading it
  back to the CPU and converting it there, in the GPU's process, which holds up every frame meanwhile: 6 ms for a
  spine, ~30 ms for a 686×1024 cover, 123 ms for a 1365×2048 one. So the canvas goes into a plain texture (a
  copy on the GPU) and one pass draws that into the sRGB texture the material uses, converting in the shader.
  Mipmaps are made from it as before, and the texels are the same on every level, at 1–4 ms a texture (12 ms for
  the largest). Each is filled when its canvas is drawn, in the canvas work's own turn between frames (~1 ms of
  the page's thread), not in the frame that first shows it. Measured on a laptop:
  - Scrolling the reef's shelves in: 50–54 → 70 fps, longest frame ~360 → ~110 ms, frames over 50 ms 29–36 → 7–9.
  - The tour's hand-off to the shelf: longest frame 390–520 → 80–100 ms. Closing the first book opened: 430–770
    → ~95 ms.
  - With the CPU slowed six times (a weak phone, emulated) none of these came out better or worse beyond the
    runs' own spread. That emulation slows the page's thread only, not the GPU's process, where the cost was.
- **Downloads.** The scene's images (covers, backs, sample pages) go through Next's image optimizer and are
  decoded off the main thread. Each is resized to what its texture needs (a store PNG mockup of 0.8–5.5 MB comes
  down to tens of KB). The artwork, sharp covers, backs and sample pages are also re-encoded, as AVIF or as WebP
  where the browser doesn't take AVIF: the scene's requests say so, because the optimizer answers a script's
  plain request in the picture's own format. The row's small covers are re-encoded too. A book takes its case's,
  endpapers' and theme's colours from its cover where its design names none, and read off the picture as each
  browser got it, a re-encoding gave a few books another colour (as AVIF, one slate case came out red). So they
  are read once, by `scripts/bake-cover-colours.mjs`, and come with the book's design (`coverColors`). The
  browser reads them itself only for a cover that script hasn't seen (see "Book designs"). The display font is
  self-hosted and cut to the glyphs, weights and widths the site uses. A first visit to the home page went from
  ~13.6 MB to ~2 MB (images 12.1 → 1.2 MB, fonts 1.0 → 0.33 MB). Measured again in December 2026, with 71 books
  and until the row's covers are in: AVIF for the large pictures took it from 4.2 to 3.2 MB on a laptop and from
  3.9 to 3.0 MB on a phone, and AVIF for the row's 71 covers (1.7 → 0.75 MB) to 2.3 MB and 2.1 MB.
- **Large marks** (MotifMark's `whole`). A mark that draws itself stroke by stroke is repainted whole on every
  frame of its growth. A small one costs little. The footer's coral (1180 px wide) took 1.6 s of the GPU
  process's time each time it grew, and the other large marks 0.2–1.3 s each. So the eight large marks that sit
  behind a section (the corners' corals, the footer's, the blog's, the shelf's reef, the cart card's, a book
  page's two creatures) grow as one picture. The strokes are drawn once, into a layer of their own for as long
  as the growth lasts, and a circle opening from the mark's centre uncovers them. One growth now costs the GPU
  0.03–0.3 s.
  - On most devices the circle's edge is soft: a mask, which the page's own thread repaints each frame (about
    0.2 s over a growth, as the strokes took).
  - On a weak device (`data-perf="low"`), and for the blog's coral, which grows while its page starts, the edge
    is hard: a clip, which the compositor moves by itself whatever the page's thread is doing. With the CPU
    slowed six times, the page's thread painted about half as much while the footer's coral grew.
  - The small marks still draw stroke by stroke, each creature in its own order: the reef's ring and rows, the
    shelves' opening art, the loading coral. They cost 0.1–0.6 s of the GPU's time each, and a shelf page's
    opening creature about 1 s.
- **Robustness.** A WebGL context lost to memory pressure (phones, backgrounded tabs) comes back on its own and
  the scene redraws as it was: the room's light is uploaded again and every canvas texture filled again.

## Where things live

| Path | What |
| --- | --- |
| `app/(store)/layout.tsx` | The persistent shop experience (3D scene, tour, shelf, book pages). It stays mounted while the URL moves between `/` and `/book/[slug]`, so page changes animate instead of reloading. Come back to from the shelf pages, it starts afresh (`components/home/FreshOnReturn.tsx`). |
| `app/(store)/book/[slug]/page.tsx` | Book URLs: prerendered for every book (`generateStaticParams`), title/description/cover metadata, old store slugs redirected, 404 for unknown slugs. |
| `components/home/Catalog.tsx`, `lib/catalogFilter.ts` | "Tìm sách": the shelf's search, filters and sorting, kept in the URL (see "Tìm sách" below). The form is `components/bookshelf/ShelfFilters.tsx`, shared with the shelf pages. |
| `app/(legal)/*`, `components/legal/LegalDoc.tsx` | The policy pages (`/dieu-khoan`, `/bao-mat`, `/doi-tra`, `/van-chuyen`), see "Policies" below. |
| `components/three/pageReader.ts`, `readerPages.ts`, `lib/bookSound.ts`, `lib/paperSound.ts`, `lib/readingProgress.ts`, `components/home/ReaderBar.tsx` | Đọc thử: the 3D reader (pages, turning leaf), the pages (scans or typeset), the sounds (the paper's made sample by sample), where each book was left, the bar (see "Đọc thử" below). |
| `components/three/quality.ts`, `app/fonts/` | Performance: the device's quality tier for the 3D scene; the self-hosted, subsetted display font (see "Performance" above). |
| `components/three/bookMesh.ts`, `canvasUpload.ts`, `sharedGl.ts`, `roomLightMap.ts`, `roomLight.ts`, `scripts/bake-room-light.mjs` | Performance, in the scene: a shut book as one draw; canvases into textures without the read-back; one GPU context for a page's shelves; the baked room light, its data and the script that bakes it (see "Performance" above). |
| `components/home/CartView.tsx` | The cart page's column and card (`/cart`) and the "−1 / × Bỏ khỏi giỏ" control beside a book in the pile; the 3D pile is drawn by `BookScene` (see "Cart" below). `lib/cart.ts` turns the cart (one id per copy) into lines. |
| `components/home/ConfirmRemove.tsx`, `lib/cartFlight.ts`, `components/home/BuyControl.tsx` | The question before a book's copies all go out of the cart; the covers flying into the cart's button (and the count waiting for them); the bars' "[+]" with its quantity. |
| `components/home/DetailStream.tsx` | Every book's detail page, one after another in shelf order (see "Book pages" below). |
| `lib/api/endpoints.ts`, `lib/api/contracts.ts`, `docs/api.md` | Every API endpoint, in one place, and what each returns. See "Data: San Hô's API" above. |
| `lib/api/http.ts`, `lib/api/errors.ts`, `lib/api/cache.ts` | The server's client for the API (timeouts, retries, request ids, paging), its errors, and the cache's profiles and tags. |
| `lib/data/*` | The server's reads: one cached function per resource, and the books put together from their parts. |
| `lib/api/queryClient.ts`, `lib/api/browser.ts`, `components/providers/*` | The browser's side: the query cache, its calls to this site's routes, and the site's data every page gets. |
| `app/api/books/[id]/detail/route.ts`, `app/api/revalidate/route.ts` | A book's detail for the browser, and the backend's webhook. |
| `lib/mock-api/*` | The stand-in API, while `SANHO_API_URL` is unset: the store's products and posts (`source.ts`, `woo/`) and seeds for what the store doesn't hold (`seeds/`). |
| `lib/mock-api/seeds/links.ts` | Podcasts, recordings and events about a book that the site's posts don't cover, keyed by product id. See "Book links" below. |
| `lib/mock-api/seeds/designs.ts` | Each book's printed design (case, endpapers, page edges, artwork, theme colour, backdrop), keyed by product id. See "Book designs" below. |
| `lib/mock-api/seeds/coverColours.ts`, `scripts/bake-cover-colours.mjs` | The two colours read off each book's cover, for a design that names none, keyed by product id; and the script that reads them. See "Book designs" below. |
| `lib/mock-api/woo/normalize.ts` | Turns hand-written product copy ("Tác giả: …", "Khổ: 14,5 x 20,5 cm") into the API's records: title, author, size, pages → 3D dimensions, cover vs. gallery images, and the book page's sections ("Giới thiệu nội dung", "Sách phù hợp với ai?", "Trích …", "Về tác giả", print facts). |
| `components/home/Stage.tsx` | The scroll stage: featured artwork panels, sticky canvas + title strip, scroll glide between sections, the climb from the shelf, the sections in the address, selection (click, queued arrow/wheel steps, drag with fling), intro and autoplay. |
| `components/home/SmoothScroll.tsx`, `lib/homeSections.ts` | Lenis, for every page that glides (one per layout; it lets go when a link's page is placed; wheel and touch can be taken before it), and the home page's sections' names in the address (see "Sections in the address" below). |
| `components/home/TitleMarquee.tsx` | The title strip. Snaps to the active book and glides there; the active title crossfades from italic to upright. |
| `components/three/BookScene.ts` | The WebGL scene: the featured tour, the hand-off and the shelf row (see Motion below). |
| `lib/shelf.ts` | Left-to-right order of the shelf, arranged so the tour's last book starts in the middle. |
| `components/three/imageTools.ts` | Loads covers (sanhobooks.com sends `Access-Control-Allow-Origin: *`), trims mockup/letterbox borders and the white round a picture book's wide cover on the store's tall canvas (so the 3D book takes the cover's shape), samples spine colours. |
| `components/three/canvasTextures.ts` | Generated spines (author, title, coral mark), page edges, endpapers (the San Hô mark), and typeset back covers (blurb, publisher, price, EAN-13 barcode from the ISBN). |
| `components/home/*` | Nav (section label, cart, Sáng / Màu sách / Tối themes), custom cursor and scrollbar, marquee, bottom bar, "Đọc thử" sample-pages sheet, "Điểm sách" reviews carousel, footer. |
| `lib/copy.ts` | The interface's own words (Vietnamese). The shop's words (its name, policies, shelves' pages, the blog's page) come from the API. |
| `lib/palette.ts` | Page colours for the "Màu sách" theme, derived from a book's colour (and its endpaper, for the footer). |
| `lib/coralMark.ts`, `components/home/CoralMark.tsx`, `components/home/StageCoral.tsx` | The San Hô coral mark: its geometry (shared with the 3D endpapers), the SVG that grows and sways, the shelf's reef and the loading mark (see "Design concept" above). |
| `app/(shelves)/tu-sach/page.tsx`, `app/(shelves)/tu-sach/[slug]/page.tsx` | The reef (`/tu-sach`) and each shelf's page (see "Shelves" above). |
| `lib/sanho/shelves.ts`, `lib/sanho/shelfPages.ts` | Reading the shelves (creature, tagline, books) and their pages' copy, which come from the API. |
| `components/shelves/*` | The shelf pages' header (with the cart), art (one per creature), book grid (without WebGL), the rest of the reef (also on the home page), the meaning's ink-in, and their scroll, scrollbar and cursor. |
| `components/bookshelf/*`, `lib/sanho/shelfBook.ts` | The home page's 3D shelf, title strip and "Tìm sách" form for any list of books, as the shelf pages use them (see "Shelves" above). |
| `lib/shelfScope.ts`, `lib/returnTo.ts`, `lib/bookCarry.ts`, `lib/cartStorage.ts` | A book opened from a shelf's page (its stream, the way back, its flight there) and the cart kept in the browser. |
| `lib/motifs.ts`, `components/marks/MotifMark.tsx` | The reef's creatures (the coral among them) and the SVG that draws any of them. |
| `app/(deep)/diem-sach/*`, `components/deep/*`, `lib/sanho/postLinks.ts` | Điểm sách: the blog's contact sheet and each post's page, and a post's links to San Hô's pages here (see "Điểm sách" above). |
| `lib/pageTransition.ts`, `components/transitions/*` | Page transitions: planning and running each crossing. `PageLink` hands a link's navigation to it. `TransitionDriver`, in the root layout, reports arrivals and prepares the coral's masks. See "Page transitions" below. |

## Motion

- **Featured tour.** Six sections, one per shelf in the reef's order, each with that shelf's highlighted book (see
  "Curation" below); the title strip tags each with its section's shelf. Each book travels with its artwork panel. All books share one resting pose; on the way in a
  book lies on its side with the spine up, on the way out it tips over the other way. The turn follows the
  scroll (10%→80% of a section coming in, to 120% going out) with a short lag that fast scrolling shortens.
  When scrolling stops between two books, the page glides to the nearer one (biased towards the scroll direction).
- **Title strip.** Not scrubbed: it switches to the active title and glides there (0.5 s, ease-in-out) while the
  title swaps its italic for the upright cut with a skewed crossfade and its neighbours shift to make room.
- **Hand-off.** The last featured book (the seed: Bách khoa's as shipped) carries the tour into the shelf.
  The animation plays on its own clock, about 1.7 s in and 1.4 s out, however fast the page is scrolled. Coming
  down, it starts as soon as the page is heading that way (past the point where the scroll would glide on to the
  shelf): the tour's panel slides away and the row assembles on the shelf's own ground. Going back up, it runs
  the other way round: the row comes down on the shelf's ground first, then the page goes on up (*the climb*,
  below). If the scroll turns round mid-way, so does the animation. Each part eases in and out:
  - *In:* the seed drops from the tour, turns spine-out and settles into its place in the row. The rest of the
    catalogue rises in a wave outwards from the selected book. The row steps forward and the selected book
    turns cover-out.
  - *Out:* first the selected book turns back in where it stands. The row steps back and sinks in a wave
    towards the middle, and the seed lifts out of its place and floats back to the tour.
  - *A chosen book far along the row* (the seed's place near or past the edge of the screen): the seed goes in
    and comes out in the middle instead. Coming in, it seats in the middle of the rising row, then the row
    glides on to the chosen book, which turns out. Leaving, the chosen book turns in, the row glides back until
    the seed is in the middle, and only then does it lift out. The hand-off waits, row up, while the row glides
    (0.6–1.3 s, by distance). The title strip and the page's colours follow the book in the middle as it
    glides. A nearby choice skips the glide: the seed goes straight to or from its own place.
  - *The climb (going up).* A wheel step or a swipe up, ↑ or Page Up, with the page at the shelf: the page stays
    there while the row comes down (about 1.4 s, longer when the row first glides back to the seed), then glides
    up to the tour's last section in 0.3–0.65 s, the seed held in the middle as its panel slides in under it.
    Scrolling up from below (the catalogue), the page stops at the shelf first. Scrolling on up meanwhile waits;
    scrolling down brings the row back up; scrolling during the last glide hands the page back to the reader.
    The scrollbar, or a touch pan already moving the page, still takes the row down as the page goes. Not with
    reduced motion. (`components/home/Stage.tsx`, "leaving the shelf, upwards": wheel and touch reach it
    before Lenis through `useScrollGuard` in `components/home/SmoothScroll.tsx`.)
- **The shelf keeps its selection.** Scroll up to the tour and back down, open a book's page and come back, or
  reload the page in the same tab: the book last chosen on the shelf comes out again. It is kept in
  `sessionStorage`, so a new tab starts on the seed.
- **Shelf.** Every book has its own turn (0 = spine out, 1 = cover out); only the selected book's target is 1.
  The total is held at one book's worth, so as the new book turns out the old one turns in at the same rate,
  the row keeps its length, and the books in between only slide while the row glides over (no book in between
  opens). Arrow keys and horizontal wheel queue up to three steps, at most one every 150 ms.
- **Shelf arrival.** The row assembles standing a little further back, then steps forward as the book turns
  out; the first time it settles it nudges once towards the next book, to show it can be pulled. The row
  always brings the selected book to the middle, so there is open space before the first book and after the
  last one, and neither is ever cut off by the edge of the screen.
- **Pointer.** Books lean towards the mouse (about 9° of turn on the tour, a quarter of that on the shelf). A
  hovered spine eases forward with a slight overshoot; over the cover-out book two pills appear ("Chi tiết",
  "Đọc thử"). Spines show a grab cursor.
- **Drag.** The row follows the pointer, at least 56 px per book so thin picture books don't fly past; the
  book reaching the middle turns out as it arrives. On release a flick carries up to three books, and a pull of
  a quarter of the way to the next book is enough to move to it.
- **Hardcover model.** Every book is built as a hardcover: two boards and a rounded spine in the cover's own
  colour, a page block set inside them with the boards overhanging by 2.8 mm, and both boards hinged at the
  spine. Books thinner than 1 cm are drawn at 1 cm (the minimum for a cased book).
- **Endpapers and back covers.** Endpapers follow San Hô's printed sheet: paper in the book's colour (from its
  design entry, else what fills most of its cover). Inside the boards it is plain; the free leaf on the paper side (the first and last
  page) carries the San Hô mark, large, in the lower corner by the fore-edge and running off the edges, in a
  warm cream (a deeper tone of the paper on pale books). The mark is drawn as vector strokes, mirrored on the
  last leaf so it sits by the fore-edge at both ends. The back board shows the real back cover where
  sanhobooks.com has a photo of it ("bìa sau" in the gallery); otherwise a back cover is typeset from the
  store's data: title, blurb, author, publisher, cover price and, when the ISBN is a 13-digit one, its EAN-13
  barcode.
- **Boards follow the turn.** Whenever a book turns about its spine, the board on the leading side lifts away
  from the pages in proportion to how fast it turns, and settles back when the turn stops: turning one way
  opens the front board, turning the other way opens the back board (which swings a little more). This holds
  for spinning the featured book, the pointer lean, and books turning in and out on the shelf.
- **Turning the featured book.** Drag the book on the tour: sideways spins it, up/down tips it (mouse only,
  up to about 40°). Let go and it keeps turning, slowing down; two seconds later it tips upright again, and
  scrolling away turns it back to face front.
- **Shadows.** One soft key light casts onto a backdrop behind the books (soft PCF, up to 16 taps, instead of
  three's 5; see Performance). On the tour it comes from the upper left; on the shelf it moves almost frontal, above and left, so each
  book drops its own shadow just below and to its right. A hovered or selected book comes forward, so its
  shadow slides further and grows. Only the book in front casts on the tour.
- **Themes.** Sáng (sand and sea), Màu sách (book colour) and Tối (the sea at night), cycled from the nav (see
  "Design concept" above). In Màu sách the page
  takes the colours of the book it is about: a pale tint with dark ink for light covers, a deep shade with
  light ink for dark ones, easing over 0.9 s as the tour or the shelf moves to another book. The choice is
  saved and applied before first paint.
- **Book pages (Stripe Press's book page).** `/book/<slug>` is a stream of every book's page in shelf order
  (opened from a shelf's page, of that shelf's books: see "Shelves" above).
  The slug is the title alone (`/book/thu-quan-anh-trang`); of two books with one title, the newer adds the
  note in its product name (`thi-lo-chinh-danh-bia-deo`). The store's own product slugs redirect (308) to it.
  Each reads as a sticky artwork panel on the left (the 3D book stands on it) beside the copy on the right:
  "Tác phẩm + tác giả" (title, subtitle, "+ author +", translator), "Giới thiệu", the editions (below; then the
  store page and "+ Đọc thử +"), highlights, "Về tác giả" (the bio, then rows for the talks San Hô hosted,
  podcasts and articles about the book — see "Book links" below), "Sách dành cho"; then full
  width the quotations ("Trích dẫn") and "Thông tin xuất bản" (size, pages, weight, ISBN, year; binding and
  paper; author, translator, publisher, language, genre; gift) beside the store's photos of the book. The artwork panel's
  caption (`[ 38/62 · Khu Vườn Trên Mây ]`) is white over dark artwork and ink over light (the picture behind it
  is sampled when it loads). From one book's page to the next, the page's colours and the title strip are
  scrubbed by the scroll across the boundary (half before the line, half after), so they move together and can
  be held or turned back; clicking another title glides straight from this book's colours to that one's. In the
  cart, a book's row shows a quantity menu (`components/home/QtyMenu.tsx`, also in the cart page): the list
  takes the colours of where it opens (the dark row, the page), made solid even over a see-through tint (a line
  under the pointer) and a touch towards the ink, so it stands clear of what's under it. The bottom bar's
  "Đọc thử [+]" opens the book
  where it is while you are at its introduction; read past it (halfway, or the panel mostly gone), it asks:
  back up to "Giới thiệu" and open it there, or open it in the middle of the screen over a backdrop. The page
  takes the book's colours (in Tối, a dark page in the book's hue), and the title strip narrows to the artwork
  column with "← [Esc] về trang chủ / về tủ sách" over the copy.
  - *Opening from the tour* (click the book, or "Chi tiết"): the artwork panel's right edge sweeps left to the
    artwork column (0.64 s, ease-in-out) carrying the book with it, while the copy slides in from 5vw (0.6 s,
    `cubic-bezier(0.16, 1, 0.3, 1)`) and its parts fade in one by one (220 ms each, 45 ms apart).
  - *Opening from the shelf* (click the cover-out book, its "Chi tiết" pill, or Enter): the rest of the row
    sinks away, the artwork opens out of a horizontal slit and the book flies from its seat onto it (0.95 s).
    A book opened from a shelf's page opens the same way, from its seat there (see "Shelves" above).
  - *Opening from a link or a typed URL*: the page is already there and the book rises onto its panel.
  - *Reading*: as the copy beside it is read, the book turns from its resting pose to face the reader; when
    its panel scrolls away it tips over and leaves upwards. The next book's page slides up as a new sheet in
    its own colour, its book tumbling in on its panel; once it passes the middle of the screen the page
    colour, title strip, URL (replaced, not pushed) and tab title follow. ←/→ glide to the previous/next
    book. The book on its panel can be turned by dragging.
  - *Prices* (`components/home/Price.tsx`), on the home page and book pages alike, are set to be seen: the
    amount large and bold, the đ a size smaller, and a struck-out regular price before it, small and faint,
    when the book is on sale. In the bottom bar the price is a solid pill in the page's colours turned round
    (ink ground, paper figures), so it reads over the 3D books. In a book's edition rows it is 22 px.
  - *Editions* (Stripe Press's format rows): Bìa cứng — the edition San Hô sells — with its price, then Bìa
    mềm, Sách điện tử and Sách nói listed as "Chưa phát hành". Rows are divided by dotted rules; each row's
    suffix ("— thêm vào giỏ") types itself in (12 steps over 700 ms) once the row is 60% in view, rows 120 ms
    apart, and types again when the pointer comes onto it. Adding to the cart inverts the row into "Bìa cứng
    trong giỏ: [quantity]" with a remove button (its label fades in on hover).
  - *Editions on the 3D book*: pointing at (or focusing) a row shows that edition on the book: Bìa mềm turns
    the hardcover into a paperback (card covers flush with the pages, flat spine) with a seam of light
    running up the cover; Sách điện tử makes it a hologram (scanlines, a wave-shifted and chromatically split
    cover that follows the mouse, coarse grain, a breathing glow, a blue tint; 50 ms delay, fades in and out
    at 6/s); Sách nói shows only sound waves (no hologram static): rings from the cover's top-right corner that
    push the front board out like a speaker cone (about 1% of the book's height; the hinge stays put) and
    tilt the light across each crest (in at 20/s, out at 10/s). The canvas thins to 90% while an e-book or
    audiobook shows.
  - *Photos* (Stripe Press's production gallery): a 3:4 photo with numbered thumbnails underneath (others at
    55%). Swipe or drag across the photo, scroll sideways, or use ←/→ on it to step through: the next photo
    wipes in from the side it comes from, settling from 108% to full size, while the previous one drifts 4%
    the other way. The cursor says "Kéo" over it.
  - *Leaving* (Esc, the back link, browser back): the copy fades and the book flies up; then on the tour the
    artwork opens out of a slit and the book drops in from above, or on the shelf the row rises back with the
    book cover-out. A featured book reached from the tour or a link goes back to the tour, any other to the
    shelf.
- **Đọc thử (Stripe Press's look-inside).** Every book can be opened and read: on its detail page (click the
  book — "+ Mở sách +" rides by the pointer while it is on it — or the "+ Mở sách +" button by the editions),
  and on the home page (the cover-out book's pills "+ Xem chi tiết +" / "+ Mở sách +", or "Đọc thử [+]" in the
  bottom bar), where the book comes forward from the shelf, which sinks away meanwhile (on the featured tour the
  other books are off screen and stay where they are).
  - *Pages.* Where San Hô publishes "Trang đọc thử" in a product's description (scans of the printed book's
    first pages; the detail's `samplePages`, which the stand-in parses in `lib/mock-api/woo/normalize.ts` — after that heading, or, where the
    heading follows the pages, the images named for it, `…_doc-thu4…`), those are the pages, at full size,
    multiplied onto the paper's tone with a gutter shadow by the spine. Eight books have them, and each reaches
    the opening of its first chapter or story (Bệnh nhân người Anh's "Chương I — Căn biệt thự", Cõi sống của
    những con ma đói's "Chương 1", Cây's "Sự tái sinh của cây vân sam Ezo"); the magnifier (below) makes it
    readable. San Hô publishes no chapter text for the others, so their
    pages are typeset from their copy as a printer sets front matter: half-title, imprint, title page with the
    San Hô mark, then the introduction, the author's note and what the press said (justified, running heads and
    folios). Every sample ends on a right-hand page that says so ("Hết phần đọc thử", the printed book's page
    count), lying on the rest of the book. (`components/three/readerPages.ts`.)
  - *The open book.* It lies open as a hardcover does: the front board swings over on its joint and comes down
    level with the back one, the spine unrolling flat beneath the fold, so the two boards make one outline. The
    text block parts in two stacks from the book's own page count (half as many leaves): the leaves read so far
    on the left, every leaf still to come on the right — so at the end of the sample the right side still holds
    the rest of the book. Each stack's top page curves down into the fold, paper into the gutter (the spine's
    inside shows only at head and tail); the thicker the stack, the steeper the curve and the further its leaves
    fan back from the fore-edge, their edges showing (in the book's own edge colour when they are sprayed).
    Round the stacks each board shows its turn-in, the cover cloth folded over its edges, with the pastedown
    endpaper inside it (`drawPastedown`). Open stacks are drawn at 70% of their height, so a very thick book's
    pages don't loom past the boards in perspective.
  - *Opening.* The book straightens and comes to the reader until the open spread fills the reading area
    (corrected for perspective), opens as above, and the free endpaper turns over to the first pages. A book
    read before opens where it was left (a bookmark per book in this browser, `lib/readingProgress.ts`; a link's
    page comes first): it falls open there, the leaves read riding over with the cover. A gentle warm lamp (kept low enough that the paper never burns out white and takes the print with it) follows the
    pointer over the pages while the room dims a little. Closing, the board comes up and over first (its stack
    and all), then the book goes back, its parts as they were. The spine is fitted to the boards every frame —
    half a round from one board's outer edge to the other's — so it stays on the book as it opens, lies under
    the fold while it is open, and follows the boards when they flap as the book is turned.
  - *Legible pages.* Typeset pages are set for the screen, not for print. At the reading size a page is a few
    hundred pixels wide, so the text is large (about 16 px there), a weight heavier than book text and well
    leaded, in a measure of about 40 characters, with near-black ink and a dark grey for folios and running
    heads. Scanned pages get a little extra contrast as they're laid onto the paper, so their print stays dark.
  - *Turning.* Click (or tap) a page, use ←/→, or the bar's arrows; or take a page by hand and drag it across
    — over half way, or flicked, it goes the way it was flicked; otherwise it falls back. A page is taken where
    it is pressed (a key or the arrows take it low on the edge, never quite the same place twice), and the
    paper answers to that:
    - *By a corner* (the foot or the head), the leaf bends as a cone: its folds fan out from a point beyond
      that corner, so the corner held swings round towards the fold first while the far corner lies back
      longer.
    - *By the middle of the edge*, it rolls over as a cylinder, the whole edge alike.
    - *Pressed nearer the fold*, the edge leads less.

    The leaf is a flat sheet folded along straight lines (rulings), each strip between two of them flat, so it
    bends without ever stretching (checked: no two neighbouring points move apart). Its curl starts at the edge,
    a corner's tip turning over, and spreads in as it rises. The edge goes ahead of the fold on the way up and
    behind it coming down: the fold lands first, then the edge, still moving, slaps down. A spring bends the
    outer part back as it swings and lets it bounce a little once down (never into a stack). Let go, it falls the
    rest of the way, held back by the air.

    With the mouse, a page's edge lifts under the pointer as it comes near: a corner curls up at its tip, the
    middle of the edge lifts, and the lift follows the pointer along the edge. Pressing (a finger too) lifts it
    further, and a turn goes on from there. Not up close, and not with reduced motion. The room's light is soft,
    so the bend is shaded in as well: the page beneath darkens where the leaf hangs close over it (under a
    lifted corner, in the gutter, on the page it comes down on), and the leaf darkens a little as it turns from
    lying flat. (`components/three/pageReader.ts`.)
  - *Up close.* The bar's magnifier (or Z, +/−) brings the pages up until a page is about 900 px wide and its
    print can be read; the pointer moves the view over the spread (a press that travels pans, one that doesn't
    turns the page), and the canvas keeps to the reading area. Esc steps back out first.
  - *Sound* (synthesized, not recorded, as Stripe Press's recorded ones; `lib/bookSound.ts` plays them):
    - *The hardcover.* Opening: the spine's creak, the crack of its glue, the cover swishing over and the woody
      thud of the board laid down as the pages settle. Closing: the cover's rush of air and the clap of the
      boards. Both are timed to the cover's movement.
    - *The pages*, made sample by sample in `lib/paperSound.ts`:
      - the crisp tick and crackle of a page coming away from the one under it, crisper by a corner;
      - its swish through the air: crackling, fluttering paper whose level and brightness follow the leaf's
        speed every frame, so a page dragged by hand rustles only while it moves;
      - the soft slap of the air pushed out as it lands, harder the faster it comes down.

      Their energy sits where laptop and phone speakers play it, and a few takes of each are made while the
      cover opens, so no two turns sound quite alike.

    Silent until the first click, key or touch; the bar's speaker switches it off (remembered).
  - *Bar.* At the foot of the open book: which book, ← spread/last →, the magnifier, sound, "[ × ] Đóng sách"
    (or Esc). At the end of the sample "[ × ] Đóng sách" also sits on the book's last page itself, while it lies
    open there.
  - *Links.* The spread is in the URL (Stripe Press's /page/N): `/book/<slug>?trang=3`, and on the home page
    `/?doc-thu=<slug>&trang=3`; loading one opens the book there. Without WebGL the store's photos open in a
    sheet instead.
- **Cart (Stripe Press's cart page).** `/cart` opens over whichever page it came from (the nav's
  "[ GIỎ HÀNG n ]", inverted once something is in it). On the left, a card where the 3D scene piles up the
  chosen books: San Hô's endpaper (coral, deep teal at night) with its coral mark running off the bottom right
  corner, drawn anew each time the cart opens. On the right, the summary: each book with its price, quantity menu and ×,
  the subtotal, delivery (San Hô's flat rates: 20.000đ inside Hà Nội, 2–3 days; 40.000đ elsewhere, 2–5 days),
  payment (bank transfer or cash on delivery) and the total. Checkout isn't built yet (the button says so).
  The title stays at the top of the column and the totals and checkout at the bottom; the lines scroll between.
  - *The pile.* Every book lies on its back cover, spine to the reader, head to the left; each copy is its own
    book (clones sharing the textures), copies of one book on one another and the cart's first line on top. A
    pile is never quite square: each copy sits a little off and a little turned. The longest book spans about
    three quarters of the card; a tall pile shrinks a little, then pans (to the line pointed at, else with the
    mouse's height over the card). The canvas is cut to the card while the pile is up.
  - *Opening.* The page turns (the cart fades in over 0.42 s) as the books on screen slide away to the left,
    gathering speed. Then one copy after another drops in from above the card, the bottom of the pile first
    (each once its spine has loaded, or after 2.5 s): it falls as under gravity, tipped a little and levelling
    out, and lands with a small bounce. The pile keeps room for every copy from the start, so it doesn't move
    as it fills. The light throws each book's shadow down and to the right, so a book starts high enough
    that its shadow comes in over the card's top edge ahead of it, instead of appearing from nowhere.
  - *Adding and taking out.* A copy added drops onto its book's other copies. If other books lie above them,
    it comes down in front of the pile and slides back into a gap that opens for it. A copy taken out
    rises up and out of the card (top copy first), sliding out in front of the pile first if books lie on it;
    the books above drop into its place. Its shadow leaves with it.
  - *In the cart.* Pointing at a line (or a book in the pile) slides that book a little out of the pile;
    clicking a book or a title opens its page. Pointing at a book in the pile also shows "−1" (with more than
    one copy) and "× Bỏ khỏi giỏ" beside it.
  - *Taking a whole book out.* With more than one copy in the cart, its × (in the summary, in the pile or on
    the book's page) asks first, beside the × pressed: "Bỏ cả 3 cuốn “…” khỏi giỏ hàng?", with "Bỏ cả 3 cuốn"
    and "Giữ lại". "Giữ lại" has the focus, so Enter keeps the books. Esc or a click elsewhere closes the
    question and nothing else, and the focus goes back to the × (or, once the book is gone, to the heading or
    the book's row). A single copy goes out straight away (`components/home/ConfirmRemove.tsx`).
  - *Leaving* (Esc, the back link, browser back): the pile slides away to the left behind the card's edge,
    the page turns back and its own books slide back in, slowing to a stop.
  - *Putting a book in the cart* (on its page, from the bottom bar or on a shelf's page) turns it once round on
    the spot, the covers swinging out with the turn (0.9 s); taking one out turns it once back, quicker
    (0.45 s). As it turns, copies of its cover fly off it in an arc into "[ GIỎ HÀNG n ]", shrinking as they go
    (0.78 s, 0.11 s apart; three at most, the last standing for the rest). The count goes up as each one
    lands and the button bumps (`lib/cartFlight.ts`). The bottom bar's "[+]" has a quantity menu after it for
    more than one copy, and "✓ Đã thêm" shows in the price pill's own place, so the bar keeps its size
    (`components/home/BuyControl.tsx`). With reduced motion nothing flies and the pile simply appears.
- **Tìm sách (search and filters for the shelf).** Below the shelf: search by the Vietnamese title or the
  English one (`englishTitle`: the original, or the English edition's; the stand-in's are in
  `lib/mock-api/seeds/englishTitles.ts`), subtitle, author or
  translator, or the kind of book in either language ("thiếu nhi" or "children", "fiction", "non-fiction").
  Accents are optional, punctuation doesn't matter ("shibus tail"), and every word typed must start a word of
  the book's (so "pat" finds The English Patient and "fiction" doesn't find non-fiction). Filter by category (with counts), availability and
  price, and sort by newest, price either way or title A–Z. The section holds only the controls and the
  count: the 3D shelf above shows the result. Books left out sink out of the row, the rest close up (each
  spine gliding to its new place) in the chosen order, the selection moves to the row's middle if its book
  went, and the title strip and arrow keys follow the filtered row; the nav says "Tủ sách đã lọc · 21/62".
  "Xem trên tủ sách ↑" (or Enter in the search box) scrolls up to it. When nothing matches, there are no
  results: the row sinks out of sight, the shelf says "Không có kết quả" with a hint and "Bỏ lọc" to bring
  every book back, the nav and the search count read 0, and the title strip and bottom bar step aside. Everything is in the home page's URL (`/?q=cao&the-loai=thieu-nhi&tinh-trang=con-hang&gia=duoi-150k&sap-xep=gia-tang`),
  so a filtered shelf can be linked to and Back/Forward step through earlier filters (typing replaces the
  history entry instead of adding one per letter); coming back from a book page keeps the filters. The shelf
  pages use the same form and parameters (`components/bookshelf/ShelfFilters.tsx`).
- **Cursor.** With a mouse, a dot sits on the pointer and a ring trails it, stretching along fast moves. Over
  links and buttons the ring swells into a soft disc; over anything draggable (shelf, featured book, reviews
  reel) it becomes a solid disc labelled "Kéo" / "Xoay" that shrinks while dragging. It squeezes on press,
  hides over text fields (the system I-beam shows) and when the pointer leaves the window, and turns light
  over the dark reviews section. Touch devices keep their own behaviour. What the pointer is over comes with
  its own events; the page is asked only now and then, as a net (the question lays the page out in the middle
  of a frame, and was asked every frame), and nothing is written once the ring has caught up with the pointer.
- **Scrollbar.** With a mouse the native scrollbar is replaced by a thin thumb at the right edge that follows
  the smoothed scroll, shows while scrolling or when the pointer comes near, fades when idle, widens on hover,
  and can be dragged or clicked. Inner scroll areas get a thin native scrollbar in the same colour.
- Cursor and scrollbar use the accent colour: the ink in Sáng / Tối, the current book's own colour in Màu sách
  (`--accent` in `lib/palette.ts`), easing with the page when the book changes.
- **Điểm sách (reviews).** A reel like Stripe Press's Multimedia section: the active card centred (first and
  last flush to the edges), neighbours peeking in at 55% until hovered, a 560 ms glide; cards wipe in from the
  left on first sight and the details slide across when the card changes. Drag, click a neighbour, or use the
  arrow keys. A card opens its post's page (see "Page transitions" below).

## Sections in the address

Each section of the home page has its own `#` in the address (`lib/homeSections.ts`):

| Section | Address |
| --- | --- |
| The tour's sections, one per shelf | `/#tu-sach-gioi`, `/#tu-sach-van-hoc`, `/#tu-sach-phi-hu-cau`, `/#tu-sach-thieu-nhi`, `/#tu-sach-song-ngu`, `/#tu-sach-bach-khoa` (`tu-sach-` and the shelf's slug, from the API) |
| Toàn bộ tủ sách (the shelf) | `/#toan-bo-tu-sach` |
| Tìm sách | `/#tim-sach` |
| Điểm sách & tin tức | `/#diem-sach` |
| Chân trang | `/#chan-trang` |

- **Following the scroll.** The address names the section on screen, the one the nav's label names. It is
  replaced, not pushed, so scrolling adds no history entries, and only from the reader's first move on: a home
  page opened plain stays plain. The filters' and the reader's parts of the address (`?the-loai=`,
  `?doc-thu=`, `?trang=`) stay beside it.
- **Written past the router.** The address is changed with the history entry's own state, which Next's router
  passes over. A `replaceState` through the router counts as a navigation and cancels any under way: a link
  followed while the page still glides through the sections would be dropped.
- **Opening at a section.** An address with one opens the page there: the tour's sections and the shelf under
  the title strip, the others under the nav. The sections' elements carry these ids, so the browser has the page
  about there before the script runs; the stage then places it exactly and sets the scene as if scrolled there
  (the row up at the shelf and below it, rising into place at the shelf itself; no intro or autoplay, except at
  the first section). It keeps the section in place while the page above it settles (text as the fonts come in,
  pictures, the footer's real height), until the reader moves the page or it has kept still for 2.5 s.
- **Changing it.** A section typed into the address, Back and Forward between the page's own entries, and the
  skip link (`#diem-sach`) go to that section at once. The home page's links to a place on it jump rather than
  glide (Lenis's `anchors` is off there), so the browser and Lenis don't pull the page different ways.

## Page transitions

Each part of the site has its own way in (`lib/pageTransition.ts`, plus the CSS under "Page transitions" in
`app/globals.css`). Book pages and the cart already have their own transitions, so these leave them alone.

| Going | What happens | Length |
| --- | --- | --- |
| To the reef (`/tu-sach`) | The coral grows over the page from the click. The reef shows through its branches, which thicken and close, and the coral lands as the ring's centre coral. | 0.95 s |
| From the reef, by the site's links | The reverse: the coral draws back into the ring. | 0.75 s |
| To a shelf | The shelf's colour floods out from the click, then opens in its creature's way. The creature you clicked lifts and grows into the shelf's opening art. | 1.05 s |
| From shelf to shelf, by the tabs | The pages drift sideways in tab order. | 0.62 s |
| From a shelf back to the reef | The page closes into its creature. The creature takes on its colour in the ring, then flies back to its place there. | 0.9 s |
| From a shelf to anywhere else | The page closes into its art. | 0.72 s |
| To Điểm sách / back to a sand page | Diving: water with a wave edge and bubbles passes up the screen, and the deep page settles from below. Surfacing is the reverse. | 1.05 / 0.95 s |
| From the list to a review / back | The frame becomes the page: the picture grows into the hero, the title into the headline, and the rest slides off like film. Going back, the picture shrinks into its frame. | 0.68 / 0.62 s |
| From one review to the next | The reel advances. | 0.7 s |
| Anywhere else | A quiet fade: the page fades out, then the next fades in with a small rise, so their text never overlaps. | 0.4 s |

How each shelf opens:

- **Giới:** its stripes part like a banner.
- **Văn học:** a circle opens with a nacre sheen.
- **Phi hư cấu:** a spiral opens chamber by chamber.
- **Thiếu nhi:** a five-armed star grows.
- **Song ngữ:** the colour splits along the seam and the halves slide past each other.
- **Bách khoa:** ink billows, then clears.

**How it works:**

- **Starting.** A link that crosses this way is a `PageLink` (`components/transitions/PageLink.tsx`). It hands its
  navigation, the click's point and the link itself (its creature, picture and title) to `planTransition` and
  `runTransition`. Those start a view transition whose update is the router's push.
- **Waiting for the page.** `TransitionDriver` sits in the root layout and reports when the address has changed.
  The transition then also waits for the new page's own content when it streams in, for 2.4 s at most.
- **Where the new page opens.** At its top (or its `#section`), even when the page left was still gliding. Lenis
  ignores the browser's scroll events while it eases, so left alone it carried the new page on to where the old
  one was heading. Each layout's Lenis is made and taken down in the layout phase
  (`components/home/SmoothScroll.tsx`), so one left for another layout stops in the commit that places the new
  page; within a layout, Lenis lets go once the router has placed the page. Pages that place themselves (a
  book's page, a shelf's page come back to) are not affected.
- **Running.** The new page is then given its shared names (the review's picture and title) and the overlay of
  water or flood, and the crossing plays. The page animations are in CSS, keyed on `html[data-vt]`. The overlays
  are played from the script.
- **Rules.**
  - Between pages with the sticky bar (the reef, the shelves, Điểm sách, the policies), the bar stays put and its
    contents crossfade.
  - Clicks go through to the page that is coming.
  - With reduced motion, or on a weak device (the `low` tier, see "Performance"), every crossing is a plain 0.22 s
    crossfade.
  - Browsers without view transitions just change page.
- **Handing off the creature.** The page's own creature stays hidden while the travelling one flies to it. It is
  then shown fully drawn in the same place, size, colour, turn and line, so the hand-off doesn't show.
- **Speed.**
  - The 3D shelves (the home page's, the reef's and the shelf pages') make their scenes only after the crossing
    ends (`afterTransition()`), because a scene's first frames would stall it.
  - So do the title strips of shelves below the fold: measuring every title lays the page out again.
  - The bar's height (`--shelf-head-h`, `components/shelves/HeadHeight.tsx`) sits on `<html>`, where each change
    restyles the whole document. It is written only when it changes, and kept from one page's bar to the next
    instead of being cleared and set again mid-crossing.
  - The coral's growth masks are drawn once as 1024 px bitmaps while the browser is idle (`prepareTransitions`).
    As SVG masks, the browser re-rasterised them at every size, every frame.
  - The words that ink in (a shelf's meaning, the footer's manifesto) get their pale start written on them before
    their tweens are made. Left to read it, each tween asked the browser for its word's style just after the one
    before had written its own, and the page was restyled once a word: 76 times in a crossing to a shelf, now 16.
  - A weak device's crossfade is still a view transition: the page left stands still while the next is made.
    Changing page without one was tried and came out slower, because the old page's own frames took the time.

## Book designs

How the finished book looks is the API's design resource (`GET /store/books/designs`, `BookDesignDto` in
`lib/api/contracts.ts`, where the endpapers' logo is `coral` and plain endpapers are `"none"`). The stand-in
reads the catalogue (title, price, cover, copy) from sanhobooks.com and the designs from
`lib/mock-api/seeds/designs.ts`: one entry per book, keyed by WooCommerce product id (the number in the
product's edit link, `post.php?post=5921`). Every field is optional; anything left out is worked out from the
cover photo.
An entry with every field filled in looks like this (the real 5921 entry sets only `case`, `endpaper` and
`backdrop`, and these artwork files don't exist yet):

```ts
5921: {
  // Khi Cơ Thể Nói Không
  size: { width: 14, height: 20.5, spine: 2.4 },   // cm: trim size and spine width
  case: { color: "#eceae4", ink: "#3a2f22" },       // outside: spine and board edges; spine lettering
  endpaper: { color: "#f0a83e", logo: "#f7ddb0" },  // endpaper sheet and logo; logo: null = no logo
  pageEdges: "#f0a83e",                             // sprayed edges only
  art: {
    spine: "/books/khi-co-the-noi-khong/spine.jpg", // upright, letter tops towards the front cover
    back: "/books/khi-co-the-noi-khong/back.jpg",   // flat back cover
  },
  theme: "#f0a83e",                                 // page colour for the "Màu sách" theme
  backdrop: "/2.png",                               // featured books: which gallery image sits behind
},
```

| Field | Drives | When left out |
| --- | --- | --- |
| `size` | The 3D book's width, height and thickness | "Khổ" and "Số trang" from the product copy, else the cover's aspect ratio |
| `case.color` | Spine and board edges | Read from the cover's spine side |
| `case.ink` | Title, author and mark on the generated spine | Dark or light, whichever reads |
| `endpaper.color` | Plain paper inside both boards, and the free first and last leaves | The colour that fills most of the cover |
| `endpaper.logo` | The San Hô logo on the free leaves (`null` for none) | Cream, or a deeper tone of the paper on pale paper |
| `pageEdges` | Head, tail and fore-edge of the page block | Plain paper |
| `art.spine` | Replaces the generated spine | Generated from `case` |
| `art.back` | The back board | The store's "bìa sau" photo, else typeset from the copy |
| `theme` | "Màu sách" page colours | The colour that fills most of the cover |
| `backdrop` | Artwork behind a featured book | First landscape gallery image |

Colours are `#rrggbb`. Artwork goes in `public/books/<slug>/` at the printed aspect ratio (or can be an image
on sanhobooks.com). A malformed entry (a colour like `"red"`, a size out of range, a relative path) fails the
build with the book id and field; an entry whose id isn't in the store is reported as a warning (e.g. a book
that isn't published yet). The colours in the 5921 entry were sampled from the store's photos and should be
replaced with the print spec.

**Colours read from the cover.** Where the table says a colour is read from the cover, it is read once, not in
each visitor's browser. `lib/mock-api/seeds/coverColours.ts` holds two colours for each cover, beside the address
of the cover they were read from: `edge`, along its spine side, and `main`, what fills most of it. The API sends
them as the design's `coverColors`. `scripts/bake-cover-colours.mjs` writes that file. It reads every cover in a
browser, with the site's own code, off the picture the 3D scene used to read (the store's format, 384 px wide),
so the site has to be running:

```bash
node scripts/bake-cover-colours.mjs          # prints an address to open in a browser; the file is written when it has read every cover
CHROME="C:/Program Files/Google/Chrome/Application/chrome.exe" node scripts/bake-cover-colours.mjs   # opens Chrome itself, headless
```

The site is taken to be at `http://localhost:3000`; give another address as the argument. Run the script when the
store has a new book or a new cover. Until then that book's colours are read in the browser, as all of them were
before. That works, but a few covers give another colour from one browser to the next (2 in 71 as AVIF, 3 at a
weak phone's smaller size). To give a book a particular colour, set `case`, `endpaper` or `theme` in
`designs.ts`: those always win.

## SEO

- **Site address.** Set `NEXT_PUBLIC_SITE_URL` to the site's domain (e.g. `https://sach.example.vn`) where it's
  deployed. Canonical links, the sitemap, Open Graph and structured data all use it (`lib/site.ts`). On Vercel
  the production domain is used if it's unset; locally, `http://localhost:3000`.
- **Metadata.** Every page has a title ("Bệnh Nhân Người Anh — Michael Ondaatje — San Hô Books"), a
  description, a canonical URL (`/?q=…` filters point back to `/`), and Open Graph and Twitter cards (the book's
  cover; on the home page, the first highlighted book's). The cart is `noindex`.
- **`/sitemap.xml` and `/robots.txt`** (`app/sitemap.ts`, `app/robots.ts`). The sitemap lists the home page,
  the reef and each shelf (with four covers), every book with its cover (an image sitemap), the policy pages, and
  Điểm sách with each post, rebuilt with the catalogue. Robots allows
  everything but the cart and the site's API routes (`/api/`), including scripts, styles and images, so crawlers
  can render the pages.
- **Structured data** (`lib/structuredData.ts`, JSON-LD).
  - *Home page:* the shop (a BookStore), the site with its search (`/?q=`, so a search box can show in
    results), and the shelf's books in order.
  - *Each book:* a Book that is also a Product on sale. It carries its English and alternate titles, author,
    translator, ISBN (as `gtin13` when it has 13 digits), pages, format, publisher and year, and an Offer with
    the price in VND and whether it's in stock, coming soon or sold out. A breadcrumb goes with it: home, then the
    book's shelf, then the book.
  - *Shelves:* each shelf is a CollectionPage with its books as an ItemList and a breadcrumb (home, the reef, the
    shelf). The reef lists the six shelves.
  - *Điểm sách:* the blog is a Blog listing its posts. Each post is a BlogPosting: headline, description, dates,
    picture, section, reading time, San Hô as author, and the original on sanhobooks.com as `sameAs`. It has a
    breadcrumb (home, Điểm sách, the post).
- **Rendering.** The pages are prerendered, and their HTML holds the content, not an empty shell. The home page
  has an `h1`, and a book page's title is its `h1`. The book's artwork, the largest picture, is fetched first;
  other books' artwork loads as it comes near.

## Curation

- **Highlighted books** (the tour at the top of the home page, "Sách mới & nổi bật"): one for each shelf, each
  its shelf's section of the tour (`GET /store/home/featured`). The stand-in's are chosen in
  `lib/mock-api/seeds/featured.ts` by their book page's address
  (`/book/<slug>`). They appear in the order listed (the reef's), and the last one carries the tour on to the
  shelf.

  ```ts
  export const HIGHLIGHTS = [
    { shelf: "gioi", book: "bay-nguoi-chong-cua-evelyn-hugo" },
    { shelf: "van-hoc", book: "thu-quan-anh-trang" },
    { shelf: "phi-hu-cau", book: "khi-co-the-noi-khong" },
    { shelf: "thieu-nhi", book: "nay-loai-nguoi-mat-sap-mau-roi-nhe" },
    { shelf: "song-ngu", book: "monet-s-cat" },
    { shelf: "bach-khoa", book: "lich-su-am-nhac-cho-tre-em" },
  ];
  ```

  - **Empty or unusable choices.** A choice left `null` is filled by the newest book in stock that wears the
    shelf's creature. So is one that can't be highlighted: not in the store, sold out, not out yet, or not on
    that shelf. The server log says when. A shelf with nothing in stock has no section.
  - **What counts as on a shelf.** The same as the shelf's page: its category on sanhobooks.com, or for Giới
    its hand-picked list. A Giới book is on its category's shelf too, so it can be chosen there.
  - **When changes appear.** With the stand-in, the choice is part of the build: change the file and deploy.
    The featured books are cached for an hour, or until the backend's webhook sends `featured`; a book that
    has just sold out is replaced as its offer refreshes (five minutes).
- `backdrop` in a book's entry in `lib/mock-api/seeds/designs.ts` — which gallery image (matched by URL fragment) is
  the artwork behind a featured book; otherwise the first landscape image is used.
- Bundles and box sets ("Combo", "Boxset", "Bộ 8 cuốn") are kept off the shelf.

## Data notes

The page renders whatever the store returns. As of December 2026, 31 of the 62 single books have no
"Tác giả:" line in their description, so their spines show only the title; adding it in WooCommerce
fixes them automatically. Books without a "Khổ" (trim size, 36) take their width from the cover
image's aspect ratio, and books without "Số trang" (28) get a default thickness.

## Not wired up yet

The cart is local (saved in `localStorage`) and checkout is disabled; the newsletter form says it's coming
soon. Book pages link to the product on sanhobooks.com ("Xem trên sanhobooks.com") for buying until
checkout exists here.

## Book links

Under "Về tác giả" each book lists what has been said or done about it elsewhere, as rows in the editions' style
(kind · title · date, place ↗), as Stripe Press lists an author's podcast and website:

- **Matched automatically** from sanhobooks.com's posts (by the stand-in, `lib/mock-api/source.ts`; the API
  sends them as the detail's `links`): posts in "Sự kiện" (events
  San Hô hosted; the date and city are read from the post), "Điểm sách" and "News" that name the book's title
  (two words or more, matched whole, accents ignored) or link to its product page. Events come first, then
  newest first; at most six.
- **Added by hand** in `lib/mock-api/seeds/links.ts`, keyed by product id, for what lives elsewhere: a podcast episode,
  a recording of a launch, a Facebook event, the author's website. These are listed first.

When a book has no author bio but has links, the section is called "Sự kiện & bài viết".

## Policies

`/dieu-khoan` (terms of use), `/bao-mat` (privacy and personal data), `/doi-tra` (returns and refunds) and
`/van-chuyen` (payment and delivery) are static pages outside the 3D experience, linked from the footer and the
cart. Their text comes from the API (`GET /store/pages/{slug}`); the stand-in's is in
`lib/mock-api/seeds/legal.ts`. It builds on the policies published on sanhobooks.com, using San
Hô's own terms for returns, fees and delivery times, and is written to what Vietnamese law asks of a shop
that sells online:

- **Seller details:** name, tax code (MST), address and contacts (Nghị định 52/2013/NĐ-CP on e-commerce, as
  amended by Nghị định 85/2021/NĐ-CP).
- **Personal data:** what is processed and why, the legal basis, retention, who it's shared with, the
  data subject's rights and how to use them, security and breach notification, and children's data (Luật
  Bảo vệ dữ liệu cá nhân 91/2025/QH15).
- **Prohibited acts on the site** (Luật An ninh mạng 24/2018/QH14).
- **Consumer rights a policy can't waive,** including the complaint and dispute route (Luật Bảo vệ quyền
  lợi người tiêu dùng 19/2023/QH15).

Two of San Hô's original rules were softened to fit that last law: discounted books can still be returned
when faulty, and the 24-hour limit now only applies to wrong, missing or transport-damaged items. The pages
also say what this website itself stores: the cart, theme and delivery area stay in the browser.

Have San Hô's legal adviser review the text before relying on it. Update `LEGAL_UPDATED` when it changes.

