# Copilot Instructions

## Repository overview

This is a small Astro 7 server-rendered application. The main application route is `src/pages/index.astro`, and it renders fixed header/footer markup around Markdown fetched from server-configured remote sources. `src/pages/health.js` provides a lightweight `GET /health` endpoint for container health checks. Request-time logic is split between `src/lib/remote-markdown-config.js` (source configuration), `src/lib/remote-markdown-fetch.js` (HTTP fetching and timeouts), `src/lib/remote-markdown.js` (orchestration and errors), and `src/lib/markdown.js` (section extraction, rendering, and sanitization). Tailwind CSS v4 is processed by the Vite plugin in all Astro configs.

The default production server is configured in `astro.config.mjs` with `output: "server"` and the Node standalone adapter. Builds emit `dist/server/entry.mjs`; `npm run start` runs that entrypoint. Netlify SSR deployment uses `astro.config.netlify.mjs`, the `@astrojs/netlify` adapter, and `netlify.toml`; its build command is `npm run build:netlify`. Vercel SSR deployment uses `astro.config.vercel.mjs`, the `@astrojs/vercel` adapter, and `vercel.json`; its build command is `npm run build:vercel`. Render uses the standalone Node adapter via `render.yaml`; `Dockerfile` and `compose.yaml` run the same standalone server.

## Setup and commands

- Requirements: Node.js 22.23.4 or newer and npm.
- Install dependencies: `npm install` (or `npm ci` for a clean dependency state from `package-lock.json`).
- Copy the environment template before local development: `cp .env.example .env`.
- Start the development server: `npm run dev`
  - Binds to `0.0.0.0`.
  - Astro's local URL is normally `http://localhost:4321/`.
- Create a production build: `npm run build`
- Create a Netlify SSR build: `npm run build:netlify`
- Create a Vercel SSR build: `npm run build:vercel`
- Run linting and auto-fixes: `npm run lint` (`eslint . --fix`)
- Run the Vitest suite: `npm test`
- Run tests in watch mode: `npm run test:watch`
- Build the production Docker image: `docker build -t deportes-web .`
  - The image defines a `HEALTHCHECK` against `GET /health`.
- Start the Docker Compose stack: `docker compose up --build`
- Stop the Docker Compose stack: `docker compose down`
- Preview a build with Astro: `npm run preview`
- Run the built standalone server: `npm run start`

Use `npm run lint`, `npm test`, and `npm run build` for validation. Test files live in `tests/`.

## Runtime configuration

Environment values are read from `process.env` at request time in `src/pages/index.astro`, with `import.meta.env` as a build-time fallback, then passed to `loadRemoteMarkdown()`:

- `REMOTE_MARKDOWN_URL`: required trusted HTTP(S) URL for the Markdown source.
- `REMOTE_MARKDOWN_TIMEOUT_MS`: fetch timeout in milliseconds; defaults to `8000`.
- `REMOTE_MARKDOWN_FROM`: optional exact Markdown line where rendering starts (included).
- `REMOTE_MARKDOWN_TO`: optional exact Markdown line where rendering ends (excluded).
- `REMOTE_LINK_REWRITES`: optional JSON array of `{ text, url, path }` rules. A remote Markdown link is rewritten to `path` only when its text and URL both match exactly.

Keep `REMOTE_MARKDOWN_URL` under server-side control. Do not accept it from visitors or request parameters because that creates an SSRF risk. Set production values before starting the server.

For Netlify, configure these variables in the site's environment settings with Functions access. Runtime values override any build-time values; deploy again after changing Netlify environment settings. The Netlify deployment uses the Netlify adapter config; the default build remains on the Node adapter.

For Vercel and Render, configure these variables in the project's runtime environment settings. The `render.yaml` Blueprint marks the Markdown URL and section markers for manual configuration. Docker deployments should pass configuration at container runtime. `compose.yaml` reads `.env` for interpolation and passes the `REMOTE_MARKDOWN_*` values into the container; shell environment values take precedence over `.env`.

The Astro Node standalone server binds to `localhost` by default. `render.yaml` sets `HOST=0.0.0.0` so Render can detect the port, and `Dockerfile` sets the same value for containers. Keep that binding for any native Node deployment that scans for open ports.

Quote marker values beginning with `#` in `.env` files (for example, `REMOTE_MARKDOWN_FROM="# Start"`). In Netlify settings, enter marker values without surrounding quotes.

`REMOTE_MARKDOWN_FROM` and `REMOTE_MARKDOWN_TO` are exact, trimmed, case-sensitive line matches. The start marker line is included, and the end marker line is excluded. One boundary may be omitted to select through the end or from the beginning. Marker selection happens after the complete remote document is downloaded; it is not an HTTP range request.

## Request-time data flow

`src/pages/index.astro` is explicitly server rendered with `export const prerender = false`.

For each request:

1. `src/components/RemoteMarkdown.astro` resolves the selected server-side source configuration and calls `loadRemoteMarkdown()`.
2. `src/lib/remote-markdown-fetch.js` validates the URL and fetches it with an `AbortController` timeout.
3. Accept only successful HTTP responses.
4. Optionally extract the requested line-delimited section in `src/lib/markdown.js`.
5. Convert Markdown to HTML with `marked` using GFM and no line-break conversion.
6. Sanitize generated HTML with `isomorphic-dompurify` before injecting it into the page.
7. Preserve the fixed layout and show a status error if configuration, fetching, extraction, or processing fails.

Logging and user-facing error text intentionally differ: unexpected fetch/process failures are logged to the server console, while the page renders a generic availability message.

`GET /health` in `src/pages/health.js` returns `{ "status": "ok" }` with `Cache-Control: no-store`. It is independent of the remote Markdown source and exists for the Docker health check.

## Rendering and styling conventions

- The application markup is in `src/pages/index.astro`; shared Tailwind and generated-Markdown styles are in `src/styles/global.css`.
- Tailwind CSS v4 is imported from `src/styles/global.css` and enabled with `@tailwindcss/vite` in all Astro configs.
- Use Tailwind `dark:` utilities for the shell. They follow `prefers-color-scheme`; global Markdown selectors in `src/styles/global.css` must also cover the corresponding dark palette because remote generated elements have no Tailwind classes.
- Render sanitized Markdown only through the `set:html` directive on the `<article>`.
- Preserve the existing Markdown allowlist and attribute allowlist in `src/lib/markdown.js`. External links are transformed to `target="_blank"` with `rel="noopener noreferrer"` via a DOMPurify `afterSanitizeAttributes` hook registered at module load. `<details>` (with the `open` attribute) and `<summary>` are allowed tags.
- Exact remote link rewrites are parsed from `REMOTE_LINK_REWRITES` in `src/lib/remote-link-rewrites.js` as `{ text, url, path }` entries. The `marked` link renderer rewrites an href only when both the link text and remote URL match exactly; otherwise the original href is kept. Rewritten local paths do not get `target="_blank"`.
- `isomorphic-dompurify` is ESM-compatible and uses `jsdom` server-side. DOMPurify serializes boolean attributes as `attr=""` and void elements without a self-closing slash (standard HTML5). Keep remote HTML restricted to allowed HTTP(S)/mailto schemes.
- The sticky header, flexible main panel, and footer are part of the fixed shell around the remote content.
- Astro scoped styles apply by default; use `:global()` for selectors that need to target elements inside globally supplied Markdown HTML.

## Change considerations

- Source configuration belongs in `src/lib/remote-markdown-config.js`, HTTP fetching and timeout logic in `src/lib/remote-markdown-fetch.js`, and loader orchestration/errors in `src/lib/remote-markdown.js`. Section extraction, rendering, and sanitization belong in `src/lib/markdown.js`. Exact link rewrite rules belong in `src/lib/remote-link-rewrites.js`.
- Keep SSR behavior and per-request fetching intact unless a route is intentionally moved to static/prerendered output.
- Preserve marker validation: missing start/end markers and an end marker before the start marker must remain explicit errors rather than silently shifting the rendered section.
- Add or update Vitest coverage in `tests/` for behavior changes, then run `npm run lint` and `npm test`.
- Keep `GET /health` lightweight and independent of the remote Markdown source; the Docker `HEALTHCHECK` depends on it.
- Keep Docker and Compose runtime configuration aligned with `.env.example`; do not bake secrets into the image.
- Build and start the standalone output after environment-sensitive changes.
