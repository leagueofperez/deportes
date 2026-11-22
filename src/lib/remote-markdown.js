import { extractMarkdownSection, renderMarkdown } from './markdown.js'
import { fetchMarkdown } from './remote-markdown-fetch.js'

export const ERROR_MESSAGES = Object.freeze({
  notConfigured: 'Remote Markdown source is not configured.',
  unavailable:
    'The remote content is temporarily unavailable. Please try again later.'
})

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
  timeoutMs,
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

export { resolveRemoteMarkdownConfig } from './remote-markdown-config.js'
export {
  DEFAULT_TIMEOUT_MS,
  fetchMarkdown,
  parseTimeoutMs
} from './remote-markdown-fetch.js'
