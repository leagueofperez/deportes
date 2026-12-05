export const DEFAULT_TIMEOUT_MS = 10_000
export const MAX_MARKDOWN_BYTES = 2 * 1024 * 1024 // 2 MB

const ACCEPTED_CONTENT_TYPES = [
  'text/markdown',
  'text/plain',
  'text/',
  'application/octet-stream'
]

interface FetchMarkdownOptions {
  timeoutMs?: number
  maxBytes?: number
  fetchImpl?: typeof fetch
}

/**
 * Parse a timeout value from env or config, falling back to DEFAULT_TIMEOUT_MS
 * for unset, empty, non-numeric, or non-positive values.
 */
export const parseTimeoutMs = (value?: string | number | null): number => {
  if (value === undefined || value === null || value === '')
    return DEFAULT_TIMEOUT_MS
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_TIMEOUT_MS
  return n
}

/**
 * Fetch a remote Markdown file with timeout, protocol, content-type and size
 * validation.
 *
 * - Only HTTP and HTTPS sources are accepted.
 * - Requests carry an Accept header that prefers text/markdown.
 * - Rejects non-2xx responses, unsupported content types, and payloads whose
 *   actual body exceeds maxBytes (checked on the real buffer, not Content-Length).
 * - The AbortController is kept alive through the body read so the timeout
 *   covers the full transfer, not just the connection + headers phase.
 */
export const fetchMarkdown = async (
  url: string,
  {
    timeoutMs = DEFAULT_TIMEOUT_MS,
    maxBytes = MAX_MARKDOWN_BYTES,
    fetchImpl = fetch
  }: FetchMarkdownOptions = {}
): Promise<string> => {
  const parsed = new URL(url)
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only HTTP and HTTPS Markdown sources are supported.')
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  let response: Awaited<ReturnType<typeof fetch>>
  try {
    response = await fetchImpl(parsed, {
      headers: { Accept: 'text/markdown, text/plain;q=0.9, */*;q=0.1' },
      signal: controller.signal
    })

    if (!response.ok) {
      throw new Error(`Markdown source returned HTTP ${response.status}.`)
    }

    const contentType = response.headers.get('content-type') ?? ''
    const baseType = contentType.split(';')[0].trim().toLowerCase()
    if (
      baseType &&
      !ACCEPTED_CONTENT_TYPES.some((t) => baseType.startsWith(t))
    ) {
      throw new Error(
        `Markdown source returned unsupported content type: ${baseType}.`
      )
    }

    // Reject up-front when Content-Length is present and already over the limit.
    const contentLength = response.headers.get('content-length')
    if (contentLength !== null && parseInt(contentLength, 10) > maxBytes) {
      throw new Error(
        `Markdown source exceeds the maximum allowed size of ${maxBytes} bytes.`
      )
    }

    const reader = response.body?.getReader()
    if (!reader) {
      const buffer = new Uint8Array(await response.arrayBuffer())
      if (buffer.byteLength > maxBytes) {
        throw new Error(
          `Markdown source exceeds the maximum allowed size of ${maxBytes} bytes.`
        )
      }
      return new TextDecoder().decode(buffer)
    }

    const chunks: Uint8Array[] = []
    let receivedBytes = 0
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        receivedBytes += value.byteLength
        if (receivedBytes > maxBytes) {
          await reader.cancel()
          throw new Error(
            `Markdown source exceeds the maximum allowed size of ${maxBytes} bytes.`
          )
        }
        chunks.push(value)
      }
    } finally {
      reader.releaseLock()
    }

    const buffer = new Uint8Array(receivedBytes)
    let offset = 0
    for (const chunk of chunks) {
      buffer.set(chunk, offset)
      offset += chunk.byteLength
    }

    return new TextDecoder().decode(buffer)
  } finally {
    clearTimeout(timer)
  }
}
