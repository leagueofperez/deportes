import { extractMarkdownSection, renderMarkdown } from './markdown.js'

export const DEFAULT_TIMEOUT_MS = 8000

export const ERROR_MESSAGES = Object.freeze({
  notConfigured: 'Remote Markdown source is not configured.',
  unavailable:
    'The remote content is temporarily unavailable. Please try again later.'
})

const SUPPORTED_PROTOCOLS = ['http:', 'https:']

/**
 * Parse a timeout value, falling back for missing or invalid values.
 *
 * @param {string | number | null | undefined} value
 * @param {number} [fallback]
 * @returns {number}
 */
export const parseTimeoutMs = (value, fallback = DEFAULT_TIMEOUT_MS) => {
  if (value === undefined || value === null || value === '') {
    return fallback
  }

  const parsed = Number(value)

  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback
  }

  return parsed
}

const parseMarkdownUrl = (value) => {
  const url = new URL(value)

  if (!SUPPORTED_PROTOCOLS.includes(url.protocol)) {
    throw new Error('Only HTTP and HTTPS Markdown sources are supported.')
  }

  return url
}

/**
 * Fetch Markdown from an HTTP(S) URL with a timeout.
 *
 * @param {string} sourceUrl
 * @param {{ timeoutMs?: number | string, fetchImpl?: typeof fetch }} [options]
 * @returns {Promise<string>}
 */
export const fetchMarkdown = async (
  sourceUrl,
  { timeoutMs = DEFAULT_TIMEOUT_MS, fetchImpl = fetch } = {}
) => {
  const url = parseMarkdownUrl(sourceUrl)
  const controller = new AbortController()
  const timeout = setTimeout(
    () => controller.abort(),
    parseTimeoutMs(timeoutMs)
  )

  try {
    const response = await fetchImpl(url, {
      signal: controller.signal,
      headers: {
        Accept: 'text/markdown, text/plain;q=0.9, */*;q=0.1'
      }
    })

    if (!response.ok) {
      throw new Error(`Markdown source returned HTTP ${response.status}.`)
    }

    return await response.text()
  } finally {
    clearTimeout(timeout)
  }
}

/**
 * Fetch, select, render, and sanitize the remote Markdown document.
 *
 * @param {{
 *   url?: string,
 *   timeoutMs?: number | string,
 *   fromMarker?: string,
 *   toMarker?: string,
 *   fetchImpl?: typeof fetch,
 *   logger?: { error: (...args: unknown[]) => void }
 * }} [options]
 * @returns {Promise<{ html: string, error: string }>}
 */
export const loadRemoteMarkdown = async ({
  url,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  fromMarker,
  toMarker,
  fetchImpl = fetch,
  logger = console
} = {}) => {
  if (!url) {
    return { html: '', error: ERROR_MESSAGES.notConfigured }
  }

  try {
    const sourceMarkdown = await fetchMarkdown(url, {
      timeoutMs,
      fetchImpl
    })
    const markdown = extractMarkdownSection(sourceMarkdown, {
      fromMarker,
      toMarker
    })

    return { html: await renderMarkdown(markdown), error: '' }
  } catch (error) {
    logger.error('Unable to load remote Markdown:', error)
    return { html: '', error: ERROR_MESSAGES.unavailable }
  }
}
