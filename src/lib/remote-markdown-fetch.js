export const DEFAULT_TIMEOUT_MS = 8000
export const MAX_MARKDOWN_BYTES = 1_500_000

const SUPPORTED_PROTOCOLS = ['http:', 'https:']
const ALLOWED_CONTENT_TYPES = [
  'text/markdown',
  'text/plain',
  'text/x-markdown',
  'application/octet-stream'
]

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
 * Accept common Markdown content types, including responses without a type.
 *
 * @param {string | null} contentType
 * @returns {boolean}
 */
export const isAllowedMarkdownContentType = (contentType) => {
  if (contentType == null || contentType.trim() === '') {
    return true
  }

  const mediaType = contentType.split(';', 1)[0].trim().toLowerCase()

  return (
    ALLOWED_CONTENT_TYPES.includes(mediaType) || mediaType.startsWith('text/')
  )
}

/**
 * Fetch Markdown from an HTTP(S) URL with a timeout and size limit.
 *
 * @param {string} sourceUrl
 * @param {{
 *   timeoutMs?: number | string,
 *   maxBytes?: number,
 *   fetchImpl?: typeof fetch
 * }} [options]
 * @returns {Promise<string>}
 */
export const fetchMarkdown = async (
  sourceUrl,
  {
    timeoutMs = DEFAULT_TIMEOUT_MS,
    maxBytes = MAX_MARKDOWN_BYTES,
    fetchImpl = fetch
  } = {}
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

    if (
      !isAllowedMarkdownContentType(response.headers?.get?.('content-type'))
    ) {
      throw new Error(
        `Markdown source returned unsupported content type: ${response.headers.get('content-type')}.`
      )
    }

    const contentLength = response.headers?.get?.('content-length')
    const declaredLength = contentLength == null ? NaN : Number(contentLength)

    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      throw new Error(
        `Markdown source exceeds the maximum allowed size of ${maxBytes} bytes.`
      )
    }

    const markdown = await response.text()
    const byteLength = Buffer.byteLength(markdown, 'utf8')

    if (byteLength > maxBytes) {
      throw new Error(
        `Markdown source exceeds the maximum allowed size of ${maxBytes} bytes.`
      )
    }

    return markdown
  } finally {
    clearTimeout(timeout)
  }
}
