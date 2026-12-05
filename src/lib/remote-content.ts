import type { RenderedContent } from '@app-types/types'
import { resolveRemoteLinkRewrites } from '@lib/remote-link-rewrites.js'
import { ERROR_MESSAGES, loadRemoteMarkdown } from '@lib/remote-markdown.js'
import { resolveRemoteMarkdownConfig } from '@lib/remote-markdown-config.js'

const SUCCESS_CACHE_CONTROL =
  'public, max-age=0, s-maxage=60, stale-while-revalidate=300'
const ERROR_CACHE_CONTROL = 'no-store'
const RETRY_AFTER_SECONDS = '60'
const DEFAULT_CACHE_TTL_MS = 60_000

/**
 * Parse REMOTE_MARKDOWN_CACHE_TTL_MS from the environment.
 * Unlike request timeouts, 0 is a valid value here (disables caching).
 * Falls back to DEFAULT_CACHE_TTL_MS for unset, empty, or non-numeric values.
 */
const parseCacheTtlMs = (raw: string | undefined): number => {
  if (!raw) return DEFAULT_CACHE_TTL_MS
  const n = Number(raw)
  return Number.isFinite(n) && n >= 0 ? n : DEFAULT_CACHE_TTL_MS
}

interface AstroResponseContext {
  response: {
    status?: number
    headers: Headers
  }
}

interface LoadPageContentOptions {
  /**
   * When false, the Astro response status and Cache-Control headers are not
   * mutated. Use for secondary sections on a page where the primary call
   * already owns the response.
   */
  updateResponse?: boolean
  buildEnv?: Record<string, string | undefined>
}

/**
 * Load rendered HTML for a named remote Markdown source, applying HTTP
 * response headers appropriate for CDN caching.
 *
 * On success: sets Cache-Control for public caching.
 * On failure: sets 503, Retry-After and no-store Cache-Control.
 */
export const loadPageContent = async (
  source: string,
  Astro: AstroResponseContext,
  {
    updateResponse = true,
    buildEnv = import.meta.env
  }: LoadPageContentOptions = {}
): Promise<RenderedContent> => {
  let config
  try {
    config = resolveRemoteMarkdownConfig(source, { buildEnv })
    resolveRemoteLinkRewrites({ buildEnv })
  } catch (err) {
    console.error('Remote Markdown configuration error:', err)
    if (updateResponse) {
      Astro.response.status = 503
      Astro.response.headers.set('Cache-Control', ERROR_CACHE_CONTROL)
    }
    return { html: '', error: ERROR_MESSAGES.notConfigured }
  }

  const content = await loadRemoteMarkdown({
    ...config,
    cacheTtlMs: parseCacheTtlMs(process.env.REMOTE_MARKDOWN_CACHE_TTL_MS)
  })

  if (!updateResponse) return content

  if (content.error) {
    Astro.response.status = 503
    Astro.response.headers.set('Retry-After', RETRY_AFTER_SECONDS)
    Astro.response.headers.set('Cache-Control', ERROR_CACHE_CONTROL)
  } else {
    Astro.response.status = 200
    Astro.response.headers.set('Cache-Control', SUCCESS_CACHE_CONTROL)
  }

  return content
}
