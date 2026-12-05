# Astro Remote Markdown SSR

An Astro 7 server-rendered page at `/` with fixed header/footer content and remote Markdown fetched and converted to sanitized HTML on each request.

## Requirements

- Node.js 22.23.4 or newer (Astro 7 requirement)
- npm

## Setup

```bash
npm install
cp .env.example .env
```

Edit `.env` and set `REMOTE_SOURCES` to the JSON object of named Markdown
sources used by the page sections. Set `SITE_URL` to the public HTTP(S) origin
of the site (for example, `https://sports.example.com`). It is used to generate
canonical, Open Graph, JSON-LD, robots, and sitemap URLs; configure the
production origin in the deployment runtime.

## Run locally

```bash
npm run dev
```

Open [http://localhost:4321/](http://localhost:4321/).

## Development checks

```bash
npm run lint
npm test
```

`npm run lint` already applies automatic formatting and import-order fixes (`eslint . --fix`). Use `npm run test:watch` to run Vitest in watch mode.

## Styling

The page uses Tailwind CSS v4. Its `dark:` utilities and embedded Markdown styles follow the visitor's system color preference automatically.

## Branding and metadata

The Spanish page shell describes a general guide to finding sports
retransmissions through official platforms on mobile, TV, or desktop. The
remote Markdown remains the page body. The guide does not recommend specific
services because availability depends on each country's broadcast rights.

Set `SITE_URL` to the public site origin in production. When set, the page
outputs canonical, Open Graph, social-card, and JSON-LD URLs based on that
origin rather than the incoming request host. Leave it as the local URL from
`.env.example` during local development.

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

The Node adapter emits a standalone server in `dist/`. Set
`REMOTE_SOURCES` in the production environment before starting the
server.

## Deploy to Netlify

Connect this repository to Netlify and deploy from the repository root. The included `netlify.toml` selects the Netlify SSR build (`npm run build:netlify`) and publishes `dist/`; the Astro Netlify adapter packages the server-rendered route as a Netlify Function.

Set `SITE_URL` to the public site origin, and optionally set `TWITTER_SITE` to the site's `@handle`; also set the remote Markdown variables in Netlify's site settings, making them available to Functions. Runtime values take precedence; build-time values are used as a fallback. Netlify applies environment changes to functions on the next deploy. Keep the Markdown URL server-side and trusted.

The Netlify build uses `astro.config.netlify.mjs`. `.nvmrc` selects Node.js 22.23.4, as required by Astro 7. The default `npm run build` and `npm run start` continue to use the Node standalone adapter.

## Deploy to Vercel

Import the repository into Vercel and deploy from the repository root. `vercel.json` selects `npm run build:vercel`, which builds with the Astro Vercel adapter configured in `astro.config.vercel.mjs`.

Configure `SITE_URL`, `REMOTE_SOURCES`, and any optional `REMOTE_LINK_REWRITES`, `TWITTER_SITE`, or `REMOTE_MARKDOWN_CACHE_TTL_MS` values in Vercel's project environment settings for the environments you deploy. They are read by the SSR function at request time.

## Deploy to Render

Create a Render Blueprint from this repository. `render.yaml` configures a native Node web service using `npm ci && npm run build` and `npm run start`; it does not require Docker. The Blueprint sets `HOST=0.0.0.0` so Render's port scan can reach the Astro Node server; Render supplies `PORT`. Provide the prompted `REMOTE_SOURCES` and optional `REMOTE_LINK_REWRITES` JSON values in Render. The optional timeout defaults to `8000` ms and the in-process Markdown cache TTL defaults to `60000` ms.

Set the prompted `SITE_URL` to the public origin after creating the Render service. The Blueprint uses Render's Free plan. Free web services spin down after 15 minutes without inbound traffic and can take about a minute to start again. They have an ephemeral filesystem, may restart at any time, and are limited to one instance without persistent disks. Each workspace receives 750 free instance hours per calendar month; free services are suspended if those hours run out. Outbound bandwidth and build pipeline usage also count against workspace monthly allowances. Render recommends Free instances for hobby projects and previews, not production. See [Render's Free instance limits](https://render.com/docs/free#free-web-services) for current details.

## Run with Docker Compose

The included `compose.yaml` builds the production image and passes the values from `.env` into the container at runtime. Create `.env` from the template if needed, set the Markdown source, and start the stack:

```bash
cp .env.example .env
# Edit .env and set REMOTE_SOURCES.
docker compose up --build
```

Open [http://localhost:4321/](http://localhost:4321/). Stop the stack with `docker compose down`.

The image includes a `HEALTHCHECK` that requests `GET /health`; inspect container health with `docker compose ps`.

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
  -e 'REMOTE_SOURCES={"sports_top":{"url":"https://example.com/content.md","start":"# Start","end":"# End"}}' \
  deportes-web
```

Set optional runtime values through Docker environment variables. Do not copy a local `.env` file into the image; pass secrets only at runtime.

## Request behavior

The reusable `src/components/RemoteMarkdown.astro` component reads the remote
Markdown configuration, loads the document, and renders the content section.
`src/components/LocalMarkdown.astro` renders Markdown text imported locally
with `?raw`; its optional `fromMarker` and `toMarker` props select a section.
Remote source configuration is resolved in `src/lib/remote-markdown-config.js`;
HTTP fetching and timeouts are handled in `src/lib/remote-markdown-fetch.js`.
Orchestration and loader errors live in `src/lib/remote-markdown.js`; section
extraction, rendering, and sanitization live in `src/lib/markdown.js`.

- The `/` page is rendered on the server (`prerender = false`).
- The `/health` route returns a lightweight, uncached JSON response for container health checks.
- `/robots.txt` and `/sitemap.xml` are generated from `SITE_URL`.
- Named page sections that share a Markdown URL reuse one raw fetch; rendered HTML is cached per section.
- On Netlify and Vercel, the short in-memory cache helps little across cold starts; the `s-maxage` Cache-Control headers are what the CDN uses.
- `marked` converts Markdown to HTML.
- `isomorphic-dompurify` removes unsafe markup and attributes before HTML is inserted. `<details>` and `<summary>` are supported, including the `open` attribute.
- If fetching or processing fails, the fixed page layout remains available and an error message is shown.

### Render multiple remote sources

Render the component more than once and assign each instance a source identifier:

```astro
<RemoteMarkdown source="sports" title="Deportes" />
<RemoteMarkdown source="news" title="Noticias" />
```

Configure `REMOTE_SOURCES` as a JSON object keyed by source identifier. Each
value requires a `url`; optional fields are `timeoutMs`, `start`, and `end`.
The section start is included and the end is excluded:

```env
REMOTE_SOURCES='{"sports":{"url":"https://sports.example/content.md","timeoutMs":8000,"start":"# Start","end":"# End"},"news":{"url":"https://news.example/content.md"}}'
```

Source identifiers must start with a letter and contain only letters, numbers,
or underscores. The component reads this configuration on the server; it does
not accept a URL prop or serialize source URLs into the HTML.

Without a `source` prop, the existing `REMOTE_MARKDOWN_URL` and related
variables remain in use. A named source with no URL configured shows the
existing not-configured message instead of falling back to the legacy source.
For Docker Compose, put the JSON value in `.env`; `compose.yaml` passes it to
the server container. For hosted deployments, configure `REMOTE_SOURCES` in
the service's server-side environment settings. Existing deployments may
continue using the legacy `REMOTE_MARKDOWN_SOURCES` array during migration;
`REMOTE_SOURCES` takes precedence when both variables are set at runtime.

`REMOTE_LINK_REWRITES` is an optional JSON array of `{ "text", "url", "path" }`
objects. A remote link is rewritten to the site path only when its visible text
and URL both match an entry exactly. Leave it unset to keep remote links unchanged.

```env
REMOTE_LINK_REWRITES='[{"text":"VPN","url":"https://example.com/vpn","path":"/vpn"}]'
```

## Security notes

`REMOTE_MARKDOWN_URL` and URLs in `REMOTE_SOURCES` or the legacy
`REMOTE_MARKDOWN_SOURCES` are server-side configuration. Do not let visitors
supply them directly; doing so could
introduce server-side request forgery (SSRF). Prefer trusted, fixed content
hosts. If a source is private, add authentication to the fetch request using
server-side environment variables.

## Versions

- Astro: `^7.4.13`
- Node adapter: `^11.1.14`

These are the current stable versions used when this project bundle was prepared.

## Render only a Markdown section

Set optional `REMOTE_MARKDOWN_FROM` and `REMOTE_MARKDOWN_TO` values to exact
Markdown lines. The match ignores leading/trailing whitespace and is
case-sensitive. The start marker line is included; the end marker line is
excluded.

For example, to render from `# Start` up to (but not including) `### step`:

```env
REMOTE_MARKDOWN_FROM="# Start"
REMOTE_MARKDOWN_TO="### step"
```

Quote marker values beginning with `#` in `.env` files; in Netlify's environment settings, enter the value without quotes.

You can set only `REMOTE_MARKDOWN_FROM` to render from that marker to the end,
or only `REMOTE_MARKDOWN_TO` to render from the beginning up to (but not
including) that marker.
If a configured marker is not found, the page shows the existing content error
rather than silently rendering the wrong section.

This implementation downloads the remote Markdown document and extracts the
requested section on the server. It is section selection after fetch, not an
HTTP byte-range request; ordinary Markdown URLs generally do not expose
heading-aware partial-download endpoints.
