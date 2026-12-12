import type { RenderedContent } from '@app-types/types'
import { extractMarkdownSection, renderMarkdown } from '@lib/markdown.js'
import { resolveRemoteLinkRewrites } from '@lib/remote-link-rewrites.js'
import { resolveRemoteMarkdownConfig } from '@lib/remote-markdown-config.js'
import { fetchMarkdown, parseTimeoutMs } from '@lib/remote-markdown-fetch.js'

export const ERROR_MESSAGES = {
  notConfigured: 'Remote Markdown is not configured.',
  unavailable: 'Remote content is temporarily unavailable.'
} as const

// ---------------------------------------------------------------------------
// Raw-markdown cache (keyed by URL, invalidated by TTL)
// ---------------------------------------------------------------------------

interface CacheEntry {
  raw: string
  expiresAt: number
  // Coalesce concurrent requests for the same URL.
  inflight?: Promise<string>
}

const cache = new Map<string, CacheEntry>()

// ---------------------------------------------------------------------------
// Rendered-HTML cache (keyed by URL + section markers, invalidated by TTL)
// ---------------------------------------------------------------------------

interface RenderedEntry {
  html: string
  expiresAt: number
}

const renderedCache = new Map<string, RenderedEntry>()

// Avoid retrying a failed upstream refresh on every visitor request.
const RETRY_BACKOFF_MS = 5_000

const renderedKey = (
  url: string,
  fromMarker: string | undefined,
  toMarker: string | undefined,
  afterMarker: string | undefined,
  matchMode: string | undefined
): string =>
  `${url}\0${fromMarker ?? ''}\0${toMarker ?? ''}\0${afterMarker ?? ''}\0${matchMode ?? ''}`

/** Clear both caches (used in tests). */
export const clearRemoteMarkdownCache = (): void => {
  cache.clear()
  renderedCache.clear()
}

// ---------------------------------------------------------------------------
// Core fetch-with-cache
// ---------------------------------------------------------------------------

const fetchWithCache = async (
  url: string,
  ttlMs: number,
  options: { timeoutMs?: number; fetchImpl?: typeof fetch }
): Promise<string> => {
  const now = Date.now()
  const hit = cache.get(url)

  if (hit) {
    if (now < hit.expiresAt) return hit.raw
    if (hit.inflight) return hit.inflight
  }

  const request = fetchMarkdown(url, {
    timeoutMs: options.timeoutMs,
    fetchImpl: options.fetchImpl
  })

  // Store the in-flight promise so concurrent callers share it.
  const entry: CacheEntry = {
    raw: hit?.raw ?? '',
    expiresAt: hit?.expiresAt ?? 0,
    inflight: request
  }
  cache.set(url, entry)

  let raw: string
  try {
    raw = await request
  } catch (err) {
    // On failure: clear the inflight field so the next caller retries, but
    // keep hit.raw (the last known-good content) so stale content can be
    // served while the upstream is unavailable.
    const stale = cache.get(url)
    if (stale?.raw) {
      cache.set(url, {
        raw: stale.raw,
        expiresAt: Date.now() + RETRY_BACKOFF_MS
      })
    } else {
      cache.delete(url)
    }
    throw err
  }

  cache.set(url, { raw, expiresAt: Date.now() + ttlMs })

  return raw
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

interface LoadRemoteMarkdownOptions {
  url?: string
  timeoutMs?: number | string
  fromMarker?: string
  toMarker?: string
  afterMarker?: string
  matchMode?: 'line' | 'contains'
  cacheTtlMs?: number
  fetchImpl?: typeof fetch
  logger?: { error: (...args: unknown[]) => void }
}

/**
 * Fetch, cache, section-slice and render a remote Markdown source.
 *
 * Returns `{ html, error }`. On success `error` is an empty string; on
 * failure `html` is empty and `error` carries the user-facing message.
 *
 * Both raw Markdown (keyed by URL) and rendered HTML (keyed by URL + section
 * markers) are cached for the configured TTL, so repeated SSR requests avoid
 * redundant parsing and sanitisation work.
 *
 * On a failed refresh, the last known-good raw content is preserved so that
 * stale content can be served while the upstream is temporarily unavailable.
 */
export const loadRemoteMarkdown = async ({
  url,
  timeoutMs,
  fromMarker,
  toMarker,
  afterMarker,
  matchMode,
  cacheTtlMs = 60_000,
  fetchImpl = fetch,
  logger = console
}: LoadRemoteMarkdownOptions = {}): Promise<RenderedContent> => {
  if (!url) {
    return { html: '', error: ERROR_MESSAGES.notConfigured }
  }

  // Check the rendered-HTML cache first to skip parsing and sanitisation.
  const rKey = renderedKey(url, fromMarker, toMarker, afterMarker, matchMode)
  const rHit = renderedCache.get(rKey)
  if (rHit && Date.now() < rHit.expiresAt) {
    return { html: rHit.html, error: '' }
  }

  try {
    let raw: string
    try {
      raw = await fetchWithCache(url, cacheTtlMs, {
        timeoutMs: parseTimeoutMs(timeoutMs),
        fetchImpl
      })
    } catch (err) {
      const staleRendered = renderedCache.get(rKey)
      if (staleRendered?.html) {
        logger.error('Serving stale content after refresh failure:', err)
        return { html: staleRendered.html, error: '' }
      }
      throw err
    }

    const section = extractMarkdownSection(raw, {
      fromMarker,
      toMarker,
      afterMarker,
      matchMode
    })
    const html = await renderMarkdown(section)

    // Cache the rendered result for the same TTL as the raw content.
    renderedCache.set(rKey, { html, expiresAt: Date.now() + cacheTtlMs })

    return { html, error: '' }
  } catch (err) {
    logger.error('Unable to load remote Markdown:', err)
    return { html: '', error: ERROR_MESSAGES.unavailable }
  }
}

/**
 * Resolve configuration for a named source from the environment and load it.
 */
export const loadRemoteMarkdownSource = async (
  source: string,
  {
    runtimeEnv = process.env as Record<string, string | undefined>,
    buildEnv = {} as Record<string, string | undefined>,
    fetchImpl = fetch,
    logger = console
  }: {
    runtimeEnv?: Record<string, string | undefined>
    buildEnv?: Record<string, string | undefined>
    fetchImpl?: typeof fetch
    logger?: { error: (...args: unknown[]) => void }
  } = {}
): Promise<RenderedContent> => {
  let config
  try {
    config = resolveRemoteMarkdownConfig(source, { runtimeEnv, buildEnv })
    // Validate link rewrites early so a bad config is caught before fetching.
    resolveRemoteLinkRewrites({ runtimeEnv, buildEnv })
  } catch (err) {
    logger.error('Remote Markdown configuration error:', err)
    return { html: '', error: ERROR_MESSAGES.notConfigured }
  }

  return loadRemoteMarkdown({ ...config, fetchImpl, logger })
}
