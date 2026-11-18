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

Edit `.env` and set `REMOTE_MARKDOWN_URL` to the raw URL of your Markdown document.

## Run locally

```bash
npm run dev
```

Open http://localhost:4321/.

## Styling

The page uses Tailwind CSS v4. Its `dark:` utilities and embedded Markdown styles follow the visitor's system color preference automatically.

## Production

```bash
npm run build
npm run start
```

The Node adapter emits a standalone server in `dist/`. Set `REMOTE_MARKDOWN_URL` in the production environment before starting the server.

## Deploy to Netlify

Connect this repository to Netlify and deploy from the repository root. The included `netlify.toml` selects the Netlify SSR build (`npm run build:netlify`) and publishes `dist/`; the Astro Netlify adapter packages the server-rendered route as a Netlify Function.

Set the environment variables in Netlify's site settings and make them available to Functions. Runtime values take precedence; build-time values are used as a fallback. Netlify applies environment changes to functions on the next deploy. Keep the Markdown URL server-side and trusted.

The Netlify build uses `astro.config.netlify.mjs`. `.nvmrc` selects Node.js 22.23.4, as required by Astro 7. The default `npm run build` and `npm run start` continue to use the Node standalone adapter.

## Request behavior

- The `/` page is rendered on the server (`prerender = false`).
- The Markdown source is fetched for each page request.
- `marked` converts Markdown to HTML.
- `sanitize-html` removes unsafe markup and attributes before HTML is inserted.
- If fetching or processing fails, the fixed page layout remains available and an error message is shown.

## Security notes

`REMOTE_MARKDOWN_URL` is a server-side configuration value. Do not let visitors supply it directly; doing so could introduce server-side request forgery (SSRF). Prefer a trusted, fixed content host. If the source is private, add authentication to the fetch request using server-side environment variables.

## Versions

- Astro: `^7.4.12`
- Node adapter: `^11.1.13`

These are the current stable versions used when this project bundle was prepared.

## Render only a Markdown section

Set optional `REMOTE_MARKDOWN_FROM` and `REMOTE_MARKDOWN_TO` values to exact
Markdown lines. The match ignores leading/trailing whitespace, is case-sensitive,
and includes both boundary lines in the rendered output.

For example, to render from `# Start` through `### step`:

```env
REMOTE_MARKDOWN_FROM="# Start"
REMOTE_MARKDOWN_TO="### step"
```

Quote marker values beginning with `#` in `.env` files; in Netlify's environment settings, enter the value without quotes.

You can set only `REMOTE_MARKDOWN_FROM` to render from that marker to the end,
or only `REMOTE_MARKDOWN_TO` to render from the beginning through that marker.
If a configured marker is not found, the page shows the existing content error
rather than silently rendering the wrong section.

This implementation downloads the remote Markdown document and extracts the
requested section on the server. It is section selection after fetch, not an
HTTP byte-range request; ordinary Markdown URLs generally do not expose
heading-aware partial-download endpoints.
