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

/** Clear the cache (used in tests). */
export const clearRemoteMarkdownCache = (): void => {
  cache.clear()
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
    // Remove the failed entry so the next caller retries instead of receiving
    // the same rejected promise for the lifetime of the process.
    cache.delete(url)
    throw err
  }

  cache.set(url, { raw, expiresAt: now + ttlMs })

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
  cacheTtlMs?: number
  fetchImpl?: typeof fetch
  logger?: { error: (...args: unknown[]) => void }
}

/**
 * Fetch, cache, section-slice and render a remote Markdown source.
 *
 * Returns `{ html, error }`. On success `error` is an empty string; on
 * failure `html` is empty and `error` carries the user-facing message.
 */
export const loadRemoteMarkdown = async ({
  url,
  timeoutMs,
  fromMarker,
  toMarker,
  cacheTtlMs = 60_000,
  fetchImpl = fetch,
  logger = console
}: LoadRemoteMarkdownOptions = {}): Promise<RenderedContent> => {
  if (!url) {
    return { html: '', error: ERROR_MESSAGES.notConfigured }
  }

  try {
    const raw = await fetchWithCache(url, cacheTtlMs, {
      timeoutMs: parseTimeoutMs(timeoutMs),
      fetchImpl
    })
    const section = extractMarkdownSection(raw, { fromMarker, toMarker })
    const html = await renderMarkdown(section)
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
