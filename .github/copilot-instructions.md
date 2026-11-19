# Copilot Instructions

## Repository overview

This is a small Astro 7 server-rendered application. The only application route is `src/pages/index.astro`, and it renders fixed header/footer markup around Markdown fetched from a server-configured remote URL. Tailwind CSS v4 is processed by the Vite plugin in both deployment configs.

The default production server is configured in `astro.config.mjs` with `output: "server"` and the Node standalone adapter. Builds emit `dist/server/entry.mjs`; `npm run start` runs that entrypoint. Netlify SSR deployment uses `astro.config.netlify.mjs`, the `@astrojs/netlify` adapter, and `netlify.toml`; its build command is `npm run build:netlify`. Vercel SSR deployment uses `astro.config.vercel.mjs`, the `@astrojs/vercel` adapter, and `vercel.json`; its build command is `npm run build:vercel`. Render uses the standalone Node adapter via `render.yaml`; the Docker image also runs this standalone server.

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
- Build the production Docker image: `docker build -t astro-remote-markdown-ssr .`
- Preview a build with Astro: `npm run preview`
- Run the built standalone server: `npm run start`

There is currently no test runner or lint/format script in `package.json`, and no test, lint, or CI configuration in the repository. Do not invent or document a test command; use `npm run build`, `npm run build:netlify`, and `npm run build:vercel` for build validation. If test tooling is added, run individual tests through that tool's file or name filter rather than adding a package script only for the full suite.

## Runtime configuration

Environment variables are read from `process.env` at request time, with `import.meta.env` as a build-time fallback:

- `REMOTE_MARKDOWN_URL`: required trusted HTTP(S) URL for the Markdown source.
- `REMOTE_MARKDOWN_TIMEOUT_MS`: fetch timeout in milliseconds; defaults to `8000`.
- `REMOTE_MARKDOWN_FROM`: optional exact Markdown line where rendering starts.
- `REMOTE_MARKDOWN_TO`: optional exact Markdown line where rendering ends.

Keep `REMOTE_MARKDOWN_URL` under server-side control. Do not accept it from visitors or request parameters because that creates an SSRF risk. Set production values before starting the server.

For Netlify, configure these variables in the site's environment settings with Functions access. Runtime values override any build-time values; deploy again after changing Netlify environment settings. The Netlify deployment uses the Netlify adapter config; the default build remains on the Node adapter.

For Vercel and Render, configure these variables in the project's runtime environment settings. The `render.yaml` Blueprint marks the Markdown URL and section markers for manual configuration. Docker deployments should pass configuration at container runtime.

Quote marker values beginning with `#` in `.env` files (for example, `REMOTE_MARKDOWN_FROM="# Start"`). In Netlify settings, enter marker values without surrounding quotes.

`REMOTE_MARKDOWN_FROM` and `REMOTE_MARKDOWN_TO` are exact, trimmed, case-sensitive line matches. The start marker line is included, and the end marker line is excluded. One boundary may be omitted to select through the end or from the beginning. Marker selection happens after the complete remote document is downloaded; it is not an HTTP range request.

## Request-time data flow

`src/pages/index.astro` is explicitly server rendered with `export const prerender = false`.

For each request:

1. Read and validate `REMOTE_MARKDOWN_URL`.
2. Fetch the document with an `AbortController` timeout.
3. Accept only successful HTTP responses.
4. Optionally extract the requested line-delimited section.
5. Convert Markdown to HTML with `marked` using GFM and no line-break conversion.
6. Sanitize generated HTML with `sanitize-html` before injecting it into the page.
7. Preserve the fixed layout and show a status error if configuration, fetching, extraction, or processing fails.

Logging and user-facing error text intentionally differ: unexpected fetch/process failures are logged to the server console, while the page renders a generic availability message.

## Rendering and styling conventions

- The application markup is in `src/pages/index.astro`; shared Tailwind and generated-Markdown styles are in `src/styles/global.css`.
- Tailwind CSS v4 is imported from `src/styles/global.css` and enabled with `@tailwindcss/vite` in both Astro configs.
- Use Tailwind `dark:` utilities for the shell. They follow `prefers-color-scheme`; global Markdown selectors in `src/styles/global.css` must also cover the corresponding dark palette because remote generated elements have no Tailwind classes.
- Render sanitized Markdown only through the `set:html` directive on the `<article>`.
- Preserve the existing Markdown allowlist and attribute allowlist in `sanitizeHtml` configuration when changing supported HTML. External links are transformed to `target="_blank"` with `rel="noopener noreferrer"`.
- `sanitize-html` is CommonJS; the npm override keeps `htmlparser2` on its CommonJS-capable 10.x line. Verify sanitizer compatibility before changing or removing that override.
- Keep remote HTML restricted to allowed HTTP(S)/mailto schemes.
- The sticky header, flexible main panel, and footer are part of the fixed shell around the remote content.
- Astro scoped styles apply by default; use `:global()` for selectors that need to target elements inside globally supplied Markdown HTML.

## Change considerations

- Changes to remote fetching belong in `src/pages/index.astro`, at the top frontmatter block before the markup.
- Keep SSR behavior and per-request fetching intact unless a route is intentionally moved to static/prerendered output.
- Preserve marker validation: missing start/end markers and an end marker before the start marker must remain explicit errors rather than silently shifting the rendered section.
- Build and start the standalone output after environment-sensitive changes.
