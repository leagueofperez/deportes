# Astro Remote Markdown SSR

A server-rendered, multi-page Astro 7 site for the Spanish-language sports
guide **Deportes en casa**. Remote Markdown is fetched, sliced, rendered, and
sanitized on the server for each request. The site has a landing page, guide
and platform pages, an error-help page, and dedicated pages for ad blockers,
VPNs, temporary email, and email aliases.

## Requirements

- Node.js 22.23.4 or newer (Astro 7 requirement)
- npm

## Setup

```bash
npm install
cp .env.example .env
```

Edit `.env` and set `REMOTE_SOURCES` to the JSON object of named Markdown
sources used by the pages. The committed `.env.example` points every page at a
sample Markdown document on a public gist; replace those URLs and selectors
with your own trusted content hosts.

Set `SITE_URL` to the public HTTP(S) origin of the site (for example,
`https://sports.example.com`). It is used to generate canonical, Open Graph,
JSON-LD, robots, and sitemap URLs; configure the production origin in the
deployment runtime.

## Run locally

```bash
npm run dev
```

Open [http://localhost:4321/](http://localhost:4321/).

## Site structure

The landing page at `/` links to the two main sections of the guide. Each
remote Markdown source is selected in the page frontmatter and passed to the
rendering components.

| Route                         | Purpose                                               | Remote source keys       |
| ----------------------------- | ----------------------------------------------------- | ------------------------ |
| `/`                           | Landing page with cards for the guide and platforms   | none                     |
| `/guia`                       | Device setup guide and link to the platforms page     | `sports_top`             |
| `/plataformas`                | Official sports platforms and link to the errors page | `sports_center`          |
| `/errores`                    | Common playback and streaming errors                  | `sports_bottom`          |
| `/adblocker`                  | Ad-blocker notes and beginner content                 | `adblocker`, `beginners` |
| `/vpn`                        | VPN guidance                                          | `vpn`                    |
| `/tempmail`                   | Temporary email guidance                              | `tempmail`               |
| `/emailaliasing`              | Email alias guidance                                  | `emailaliasing`          |
| `/health`                     | Lightweight JSON health check                         | none                     |
| `/robots.txt`, `/sitemap.xml` | SEO files generated from `SITE_URL`                   | none                     |

The `404.astro` page is rendered for unknown routes. All public content routes
are included in the generated sitemap.

## Development checks

```bash
npm run lint
npm run check
npm test
```

`npm run lint` applies automatic formatting and import-order fixes
(`eslint . --fix`). `npm run check` runs `astro check` for TypeScript and
Astro diagnostics. `npm test` runs the Vitest suite; use `npm run test:watch`
for watch mode.

## Components and request flow

- `src/layouts/Layout.astro` renders the shared Spanish page shell (header,
  main slot, and footer) and imports the global Tailwind stylesheet. Pages
  pass a `title` and `description` for their metadata.
- `src/components/SiteHead.astro` builds the document head: page metadata,
  canonical URL, Open Graph and Twitter tags, JSON-LD, favicons, manifest, and
  theme colors.
- `src/components/RemoteMarkdown.astro` renders a `{ html, error }` result. It
  no longer loads the document itself; pages resolve content first and pass it
  as the `content` prop.
- `src/components/TopSection.astro`, `src/components/CenterSection.astro`, and
  `src/components/BottomSection.astro` are thin wrappers around
  `RemoteMarkdown` for the guide sections. `TopSection` and `BottomSection`
  also keep commented examples for rendering local Markdown files from
  `src/docs`.
- `src/components/ContentSection.astro` is the navigation/CTA card added for
  the multi-page layout: a heading with an optional anchor link, a paragraph,
  and a button link.
- `src/components/LocalMarkdown.astro` renders Markdown text imported locally
  with `?raw`. Its optional `fromMarker` and `toMarker` props select a section;
  it does not fetch anything.

Pages load remote content in their frontmatter:

```astro
---
import Layout from '@layouts/Layout.astro'
import RemoteMarkdown from '@components/RemoteMarkdown.astro'
import { loadPageContent } from '@lib/remote-content.js'

const content = await loadPageContent('vpn', Astro)
---

<Layout title="VPN | Deportes en casa" description="...">
  <RemoteMarkdown content={content} />
</Layout>
```

`loadPageContent(source, Astro, { updateResponse })` resolves the named source,
fetches and slices the Markdown, renders sanitized HTML, and returns
`{ html, error }`. By default it also sets the page response status and
cache headers: `200` with `Cache-Control: public, max-age=0, s-maxage=60,
stale-while-revalidate=300` on success, or `503` with `Retry-After: 60` and
`Cache-Control: no-store` on failure. Pass `updateResponse: false` for
secondary sections so only the page's primary section owns the response
headers. For example, `/adblocker` loads `adblocker` as the primary section
and `beginners` as a secondary section.

`ContentSection` is used to link the pages together:

```astro
<ContentSection
  id="reproducir-contenido"
  title="Reproducir contenido"
  paragraph="Puedes usar alguna de las siguientes plataformas:"
  link={{ href: '/plataformas', label: 'Consultar plataformas' }}
/>
```

### Caching and rendering

- Raw Markdown is cached by URL, so sections and pages that share one document
  reuse a single fetch.
- Rendered HTML is cached by URL plus `start`, `end`, `after`, and `matchMode`,
  so different sections of the same document do not collide.
- Cache entries expire after `REMOTE_MARKDOWN_CACHE_TTL_MS` (default `60000`;
  `0` disables caching). If a refresh fails, the last known-good raw content
  and rendered HTML are served while the upstream is unavailable.
- `satteri` converts Markdown to HTML with HAST plugins. H1 headings are
  demoted to H2, every heading receives a unique slug and an SVG anchor link,
  external links open in a new tab, configured links are rewritten, and images
  are marked for lazy loading.
- `isomorphic-dompurify` sanitizes the result against an explicit allowlist.
  GFM tables and task lists, `<details>`/`<summary>`, and sanitized SVG heading
  anchors are supported; scripts, forms, and interactive controls are removed.
- `src/middleware.js` adds security headers (CSP, frame restrictions, referrer
  policy, and `X-Content-Type-Options`) to every response.
- If fetching or processing fails, the page layout stays available and an
  error message is rendered in place of the remote section.

## Configuring remote sources

Configure `REMOTE_SOURCES` as a JSON object keyed by source identifier. Each
value requires a `url`; the optional fields are `timeoutMs`, `start`, `end`,
`after`, and `matchMode`.

```env
REMOTE_SOURCES='{"sports_top":{"url":"https://sports.example/content.md","timeoutMs":8000,"start":"## 1.","end":"## 2.","after":"######","matchMode":"contains"},"news":{"url":"https://news.example/content.md"}}'
```

| Field       | Meaning                                                                                                                       |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `url`       | Required. HTTP(S) URL of the Markdown document.                                                                               |
| `timeoutMs` | Request timeout in milliseconds. Defaults to `10000`; unset, invalid, or non-positive values use the default.                 |
| `start`     | First marker line of the selected section. The line is included.                                                              |
| `end`       | First marker line after `start` that ends the section. The line is excluded.                                                  |
| `after`     | After the `start`/`end` slice is selected, discards everything up to and including the first matching line inside that slice. |
| `matchMode` | `"line"` (default) or `"contains"`. Selects how all three markers are matched.                                                |

Source identifiers must start with a letter and contain only letters, numbers,
or underscores. Pages resolve this configuration on the server; the component
does not accept a URL prop or serialize source URLs into the HTML.

A named source with no URL configured shows the not-configured message. If a
fetch or render fails, the generic unavailable message is shown instead. For
Docker Compose, put the JSON value in `.env`; `compose.yaml` passes it to the
server container. For hosted deployments, configure `REMOTE_SOURCES` in the
service's server-side environment settings.

### Section extraction: `start`, `end`, `after`, and `matchMode`

By default, markers are matched against whole lines: the trimmed line must
equal the trimmed marker. Matching is case-sensitive.

```env
REMOTE_SOURCES='{"sports":{"url":"https://sports.example/content.md","start":"# Start","end":"### End"}}'
```

The start marker line is included; the end marker line is excluded. You can set
only `start` to render to the end of the document, or only `end` to render from
the beginning up to that marker.

Set `matchMode: "contains"` when the marker is a substring rather than a
complete line, such as numbered headings or HTML comments. The first line that
contains the trimmed marker becomes the boundary. The mode applies to `start`,
`end`, and `after`.

```env
REMOTE_SOURCES='{"sports_top":{"url":"https://sports.example/content.md","start":"## 1.","end":"## 2.","matchMode":"contains"}}'
```

`after` skips content inside the already-selected section. It is useful for
dropping an intro or a known divider while keeping the `start`/`end` boundaries
unchanged. Everything up to and including the first matching line is removed.
For example, with this document:

```markdown
# Start

Intro text

---

Content to render

# End
```

a source with `start: "# Start"`, `end: "# End"`, and `after: "***"` renders
only `Content to render`. Use `matchMode: "contains"` if the marker appears
inside a larger line, such as `<!-- divider -->` or `## 3.` headings.

`after` can also be used without `start` or `end`; it then discards the
beginning of the document up to the marker. If a configured marker is not
found - or an `after` marker is only found outside the selected section - the
page shows the content error instead of rendering the wrong section.

Section selection happens after the whole document is downloaded and parsed.
It is not an HTTP byte-range request; ordinary Markdown URLs do not expose
heading-aware partial-download endpoints.

### Rewriting remote links

`REMOTE_LINK_REWRITES` is an optional JSON array of `{ "text", "url", "path" }`
objects. A remote link is rewritten to the site path only when its visible text
and URL both match an entry exactly (case-sensitive). Leave it unset to keep
remote links unchanged.

```env
REMOTE_LINK_REWRITES='[{"text":"VPN","url":"https://example.com/vpn","path":"/vpn"}]'
```

### Generating `REMOTE_SOURCES` from a JSON file

The `scripts/sync-env.js` helper keeps environment files in sync with a JSON
configuration file. It validates and minifies the JSON, updates
`.env.example`, and then updates `.env` (creating it from `.env.example` when
it does not exist):

```bash
node scripts/sync-env.js sources.json REMOTE_SOURCES
```

Apostrophes in JSON values are written as `\u0027` so the value survives
dotenv's single-quoted parsing, including strings that also contain `#`.

## Styling

All pages use Tailwind CSS v4 through the shared layout. `dark:` utilities and
the embedded Markdown styles follow the visitor's system color preference.
Remote Markdown headings expose hover/focus anchor links with an inline SVG
icon, and the landing page uses responsive link cards for the guide and
platform sections.

## Branding and metadata

The Spanish site shell describes a general guide to finding sports
retransmissions through official platforms on mobile, TV, or desktop. Remote
Markdown supplies the page bodies. The guide does not recommend specific
services because availability depends on each country's broadcast rights.

Each page passes its own `title` and `description` to `Layout`, which forwards
them to `SiteHead`. When `SITE_URL` is set, the page outputs canonical, Open
Graph, social-card, and JSON-LD URLs based on that origin rather than the
incoming request host. The JSON-LD block describes the site as a `WebSite`.
Leave `SITE_URL` as the local URL from `.env.example` during local development.

Set `TWITTER_SITE` to the site's `@handle` to include the optional
`twitter:site` attribution. It is omitted until a real account handle is
configured.

The original favicon and social-card artwork is maintained as SVG in `public/`.
Regenerate the PNG icons and social image after editing the SVG sources with:

```bash
npm run assets:generate
```

The generated browser assets include small favicons, an Apple touch icon,
Android manifest icons, and a Microsoft tile. `public/manifest.json` and
`public/browserconfig.xml` reference these files.

## Production

```bash
npm run build
npm run start
```

The Node adapter emits a standalone server in `dist/` (`output: 'server'`).
Set `REMOTE_SOURCES` in the production environment before starting the server.

## Deploy to Netlify

Connect this repository to Netlify and deploy from the repository root. The
included `netlify.toml` selects the Netlify SSR build
(`npm run build:netlify`) and publishes `dist/`; the Astro Netlify adapter
packages the server-rendered routes as Netlify Functions.

Set `SITE_URL` to the public site origin, optionally set `TWITTER_SITE` to the
site's `@handle`, and configure `REMOTE_SOURCES` and optional
`REMOTE_LINK_REWRITES` in Netlify's site settings with Functions access.
Runtime values take precedence; build-time values are used as a fallback.
Netlify applies environment changes to functions on the next deploy. Keep
source URLs server-side and trusted.

The Netlify build uses `astro.config.netlify.mjs`. `.nvmrc` selects Node.js
22.23.4, as required by Astro 7. The default `npm run build` and `npm run
start` continue to use the Node standalone adapter.

## Deploy to Vercel

Import the repository into Vercel and deploy from the repository root.
`vercel.json` selects `npm run build:vercel`, which builds with the Astro Vercel
adapter configured in `astro.config.vercel.mjs`.

Configure `SITE_URL`, `REMOTE_SOURCES`, and any optional
`REMOTE_LINK_REWRITES`, `TWITTER_SITE`, or `REMOTE_MARKDOWN_CACHE_TTL_MS`
values in Vercel's project environment settings for the environments you
deploy. They are read by the SSR function at request time.

## Deploy to Render

Create a Render Blueprint from this repository. `render.yaml` configures a
native Node web service using `npm ci && npm run build` and `npm run start`; it
does not require Docker. The Blueprint sets `HOST=0.0.0.0` so Render's port scan
can reach the Astro Node server; Render supplies `PORT`. Provide the prompted
`REMOTE_SOURCES` and optional `REMOTE_LINK_REWRITES` JSON values in Render. Each
source's optional `timeoutMs` defaults to `10000` ms, and the in-process
Markdown cache TTL defaults to `60000` ms (`REMOTE_MARKDOWN_CACHE_TTL_MS`).

Set the prompted `SITE_URL` to the public origin after creating the Render
service. The Blueprint uses Render's Free plan. Free web services spin down
after 15 minutes without inbound traffic and can take about a minute to start
again. They have an ephemeral filesystem, may restart at any time, and are
limited to one instance without persistent disks. Each workspace receives 750
free instance hours per calendar month; free services are suspended if those
hours run out. Outbound bandwidth and build pipeline usage also count against
workspace monthly allowances. Render recommends Free instances for hobby
projects and previews, not production. See
[Render's Free instance limits](https://render.com/docs/free#free-web-services)
for current details.

## Run with Docker Compose

The included `compose.yaml` builds the production image and passes the values
from `.env` into the container at runtime. Create `.env` from the template if
needed, set the Markdown sources, and start the stack:

```bash
cp .env.example .env
# Edit .env and set REMOTE_SOURCES.
docker compose up --build
```

Open [http://localhost:18765/](http://localhost:18765/). Stop the stack with
`docker compose down`.

The image includes a `HEALTHCHECK` that requests `GET /health`; inspect
container health with `docker compose ps`.

Shell environment values take precedence over `.env`; for example:

```bash
REMOTE_SOURCES='{"sports_top":{"url":"https://example.com/content.md"}}' docker compose up --build
```

## Run with Docker

To build and run the image directly instead of using Compose:

```bash
docker build -t deportes-web .
docker run --rm -p 4321:4321 \
  -e SITE_URL=https://sports.example.com \
  -e 'REMOTE_SOURCES={"sports_top":{"url":"https://example.com/content.md","start":"## 1.","end":"## 2.","matchMode":"contains"}}' \
  deportes-web
```

Set optional runtime values through Docker environment variables. Do not copy a
local `.env` file into the image; pass secrets only at runtime.

## Security notes

URLs in `REMOTE_SOURCES` are server-side configuration. Do not let visitors
supply them directly; doing so could introduce server-side request forgery
(SSRF). Prefer trusted, fixed content hosts. If a source is private, add
authentication to the fetch request using server-side environment variables.

Only HTTP and HTTPS sources are accepted, responses are limited to 2 MB, and
remote HTML is sanitized with DOMPurify before rendering. Source URLs are never
serialized into the page.

## Versions

- Astro: `^7.5.1`
- Node adapter: `^11.2.0`
- Netlify adapter: `^8.2.15`
- Vercel adapter: `^12.0.1`
- `isomorphic-dompurify`: `^4.10.0`
- Tailwind CSS: `^4.3.5`
- Vitest: `^5.1.2`

See `package.json` for the full dependency set and current ranges.
