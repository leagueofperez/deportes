import { extractMarkdownSection, renderMarkdown } from './markdown.js'
import { resolveRemoteLinkRewrites } from './remote-link-rewrites.js'
import { resolveRemoteMarkdownConfig } from './remote-markdown-config.js'
import { fetchMarkdown } from './remote-markdown-fetch.js'

export const ERROR_MESSAGES = Object.freeze({
  notConfigured: 'Remote Markdown source is not configured.',
  unavailable:
    'The remote content is temporarily unavailable. Please try again later.'
})

export const DEFAULT_CACHE_TTL_MS = 60_000

// When a refresh fails and stale content is served, retry after this long
// (capped at the TTL) instead of hammering the remote on every request.
const STALE_RETRY_MS = 10_000

const rawCache = new Map() // url -> { markdown, at }
const rawInflight = new Map() // url -> Promise<string>
const htmlCache = new Map() // key -> { html, at }
const htmlInflight = new Map() // key -> Promise<string>

/** Clear the in-memory cache (useful for tests). */
export const clearRemoteMarkdownCache = () => {
  rawCache.clear()
  rawInflight.clear()
  htmlCache.clear()
  htmlInflight.clear()
}

/**
 * Parse a cache TTL. Unlike timeouts, 0 is valid and disables caching.
 *
 * @param {string | number | null | undefined} value
 * @param {number} [fallback]
 * @returns {number}
 */
export const parseCacheTtlMs = (value, fallback = DEFAULT_CACHE_TTL_MS) => {
  if (value === undefined || value === null || value === '') {
    return fallback
  }

  const parsed = Number(value)

  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback
}

const rememberStaleEntry = (cache, key, entry, ttl) => {
  cache.set(key, {
    ...entry,
    at: Date.now() - ttl + Math.min(ttl, STALE_RETRY_MS)
  })
}

/**
 * Fetch raw Markdown once per URL and share it across section extractors.
 *
 * @param {string} url
 * @param {{
 *   timeoutMs?: number | string,
 *   cacheTtlMs?: number,
 *   fetchImpl?: typeof fetch
 * }} options
 * @returns {Promise<string>}
 */
const loadRawMarkdown = async (
  url,
  { timeoutMs, cacheTtlMs = 0, fetchImpl = fetch }
) => {
  const ttl = parseCacheTtlMs(cacheTtlMs, 0)
  const cached = ttl > 0 ? rawCache.get(url) : undefined

  if (cached && Date.now() - cached.at < ttl) {
    return cached.markdown
  }

  let pending = ttl > 0 ? rawInflight.get(url) : undefined

  if (!pending) {
    pending = fetchMarkdown(url, { timeoutMs, fetchImpl }).then((markdown) => {
      if (ttl > 0) {
        rawCache.set(url, { markdown, at: Date.now() })
      }

      return markdown
    })

    if (ttl > 0) {
      rawInflight.set(url, pending)
      const cleanup = () => {
        if (rawInflight.get(url) === pending) rawInflight.delete(url)
      }
      pending.then(cleanup, cleanup)
    }
  }

  try {
    return await pending
  } catch (error) {
    if (cached) {
      rememberStaleEntry(rawCache, url, cached, ttl)
      return cached.markdown
    }

    throw error
  }
}

/**
 * Fetch, select, render, and sanitize the remote Markdown document.
 *
 * Caching is opt-in at this level (cacheTtlMs defaults to 0). When enabled,
 * raw Markdown is cached by URL so multiple section requests share one fetch,
 * and rendered HTML is cached per section key. Concurrent requests share work,
 * and a failed refresh falls back to the last good content.
 *
 * @param {{
 *   url?: string,
 *   timeoutMs?: number | string,
 *   fromMarker?: string,
 *   toMarker?: string,
 *   cacheTtlMs?: number | string,
 *   fetchImpl?: typeof fetch,
 *   logger?: { error: (...args: unknown[]) => void }
 * }} [options]
 * @returns {Promise<{ html: string, error: string }>}
 */
export const loadRemoteMarkdown = async ({
  url,
  timeoutMs,
  fromMarker,
  toMarker,
  cacheTtlMs = 0,
  fetchImpl = fetch,
  logger = console
} = {}) => {
  if (!url) {
    return { html: '', error: ERROR_MESSAGES.notConfigured }
  }

  const ttl = parseCacheTtlMs(cacheTtlMs, 0)
  const key = JSON.stringify([url, fromMarker ?? '', toMarker ?? ''])
  const cached = ttl > 0 ? htmlCache.get(key) : undefined

  if (cached && Date.now() - cached.at < ttl) {
    return { html: cached.html, error: '' }
  }

  const fetchAndRender = async () => {
    const sourceMarkdown = await loadRawMarkdown(url, {
      timeoutMs,
      cacheTtlMs: ttl,
      fetchImpl
    })
    const markdown = extractMarkdownSection(sourceMarkdown, {
      fromMarker,
      toMarker
    })

    return renderMarkdown(markdown)
  }

  try {
    let pending = ttl > 0 ? htmlInflight.get(key) : undefined

    if (!pending) {
      pending = fetchAndRender()

      if (ttl > 0) {
        htmlInflight.set(key, pending)
        const cleanup = () => {
          if (htmlInflight.get(key) === pending) htmlInflight.delete(key)
        }
        pending.then(cleanup, cleanup)
      }
    }

    const html = await pending

    if (ttl > 0) {
      htmlCache.set(key, { html, at: Date.now() })
    }

    return { html, error: '' }
  } catch (error) {
    logger.error('Unable to load remote Markdown:', error)

    if (cached) {
      // Serve stale content and back off before the next refresh attempt.
      rememberStaleEntry(htmlCache, key, cached, ttl)
      return { html: cached.html, error: '' }
    }

    return { html: '', error: ERROR_MESSAGES.unavailable }
  }
}

/**
 * Resolve config for a named source and load it. Configuration problems
 * (e.g. invalid REMOTE_MARKDOWN_SOURCES or REMOTE_LINK_REWRITES JSON) are
 * logged and reported as "not configured" rather than crashing the page.
 *
 * @param {string} [source]
 * @param {{
 *   runtimeEnv?: Record<string, string | undefined>,
 *   buildEnv?: Record<string, string | undefined>,
 *   fetchImpl?: typeof fetch,
 *   logger?: { error: (...args: unknown[]) => void }
 * }} [options]
 * @returns {Promise<{ html: string, error: string }>}
 */
export const loadRemoteMarkdownSource = async (
  source,
  { runtimeEnv = {}, buildEnv = {}, fetchImpl, logger = console } = {}
) => {
  let config

  try {
    config = resolveRemoteMarkdownConfig(source, { runtimeEnv, buildEnv })
    resolveRemoteLinkRewrites({ runtimeEnv, buildEnv })
  } catch (error) {
    logger.error('Invalid remote Markdown configuration:', error)
    return { html: '', error: ERROR_MESSAGES.notConfigured }
  }

  const cacheTtlMs = parseCacheTtlMs(
    runtimeEnv.REMOTE_MARKDOWN_CACHE_TTL_MS ||
      buildEnv.REMOTE_MARKDOWN_CACHE_TTL_MS
  )

  return loadRemoteMarkdown({ ...config, cacheTtlMs, fetchImpl, logger })
}

export { resolveRemoteMarkdownConfig } from './remote-markdown-config.js'
export {
  DEFAULT_TIMEOUT_MS,
  fetchMarkdown,
  MAX_MARKDOWN_BYTES,
  parseTimeoutMs
} from './remote-markdown-fetch.js'
