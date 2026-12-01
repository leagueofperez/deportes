import { loadRemoteMarkdownSource } from './remote-markdown.js'

const SUCCESS_CACHE_CONTROL =
  'public, max-age=0, s-maxage=60, stale-while-revalidate=300'

/**
 * Load a configured remote Markdown source for a page and set the response
 * status and caching headers accordingly. Call it from a page's frontmatter
 * (not from a child component): Astro streams the response, so headers and
 * status can't be changed once rendering has moved into components.
 *
 * @param {string} source Source identifier from REMOTE_MARKDOWN_SOURCES.
 * @param {{ response: ResponseInit & { readonly headers: Headers } }} Astro
 *   The Astro global of the page.
 * @param {{ cacheControl?: string | false, updateResponse?: boolean }} [options]
 *   cacheControl: override the success Cache-Control header, or false to omit it.
 *   updateResponse: set status and headers on the Astro response (default true).
 * @returns {Promise<{ html: string, error: string }>}
 */
export const loadPageContent = async (
  source,
  Astro,
  { cacheControl = SUCCESS_CACHE_CONTROL, updateResponse = true } = {}
) => {
  const env = import.meta.env ?? {}

  const content = await loadRemoteMarkdownSource(source, {
    runtimeEnv: process.env,
    buildEnv: {
      REMOTE_MARKDOWN_URL: env.REMOTE_MARKDOWN_URL,
      REMOTE_MARKDOWN_TIMEOUT_MS: env.REMOTE_MARKDOWN_TIMEOUT_MS,
      REMOTE_MARKDOWN_FROM: env.REMOTE_MARKDOWN_FROM,
      REMOTE_MARKDOWN_TO: env.REMOTE_MARKDOWN_TO,
      REMOTE_MARKDOWN_SOURCES: env.REMOTE_MARKDOWN_SOURCES,
      REMOTE_MARKDOWN_CACHE_TTL_MS: env.REMOTE_MARKDOWN_CACHE_TTL_MS,
      REMOTE_LINK_REWRITES: env.REMOTE_LINK_REWRITES
    }
  })

  if (!updateResponse) {
    return content
  }

  if (content.error) {
    Astro.response.status = 503
    Astro.response.headers.set('Retry-After', '60')
    Astro.response.headers.set('Cache-Control', 'no-store')
  } else if (cacheControl) {
    Astro.response.headers.set('Cache-Control', cacheControl)
  }

  return content
}
