import {
  clearRemoteMarkdownCache,
  ERROR_MESSAGES,
  loadRemoteMarkdown,
  loadRemoteMarkdownSource
} from '@lib/remote-markdown.js'
import { resolveRemoteMarkdownConfig } from '@lib/remote-markdown-config.js'
import {
  DEFAULT_TIMEOUT_MS,
  fetchMarkdown,
  MAX_MARKDOWN_BYTES,
  parseTimeoutMs
} from '@lib/remote-markdown-fetch.js'
import { afterEach, describe, expect, it, vi } from 'vitest'

const createResponse = (
  body,
  { ok = true, status = 200, headers = {} } = {}
) => ({
  ok,
  status,
  body: new ReadableStream({
    start(controller) {
      const bytes = new TextEncoder().encode(body)
      if (bytes.byteLength > 0) controller.enqueue(bytes)
      controller.close()
    }
  }),
  headers: {
    get: (name) => headers[name.toLowerCase()] ?? null
  },
  arrayBuffer: async () => new TextEncoder().encode(body).buffer,
  text: async () => body
})

const createLogger = () => ({ error: vi.fn() })

afterEach(() => {
  vi.useRealTimers()
  clearRemoteMarkdownCache()
})

describe('resolveRemoteMarkdownConfig', () => {
  it('resolves a named source from the keyed REMOTE_SOURCES object', () => {
    expect(
      resolveRemoteMarkdownConfig('sports', {
        runtimeEnv: {
          REMOTE_SOURCES: JSON.stringify({
            sports: {
              url: 'https://sports.example/content.md',
              timeoutMs: 2500,
              start: '# Start',
              end: '# End'
            }
          })
        }
      })
    ).toEqual({
      url: 'https://sports.example/content.md',
      timeoutMs: 2500,
      fromMarker: '# Start',
      toMarker: '# End'
    })
  })

  it('resolves after and matchMode options for a named source', () => {
    expect(
      resolveRemoteMarkdownConfig('sports', {
        runtimeEnv: {
          REMOTE_SOURCES: JSON.stringify({
            sports: {
              url: 'https://sports.example/content.md',
              start: '## 1.',
              end: '## 2.',
              after: '###',
              matchMode: 'contains'
            }
          })
        }
      })
    ).toEqual({
      url: 'https://sports.example/content.md',
      timeoutMs: undefined,
      fromMarker: '## 1.',
      toMarker: '## 2.',
      afterMarker: '###',
      matchMode: 'contains'
    })
  })

  it('returns an empty configuration when REMOTE_SOURCES is unset', () => {
    expect(
      resolveRemoteMarkdownConfig('sports', { runtimeEnv: {} })
    ).toStrictEqual({
      url: undefined,
      timeoutMs: undefined,
      fromMarker: undefined,
      toMarker: undefined,
      afterMarker: undefined,
      matchMode: undefined
    })
  })

  it('prefers runtime REMOTE_SOURCES over build-time sources', () => {
    expect(
      resolveRemoteMarkdownConfig('sports', {
        runtimeEnv: {
          REMOTE_SOURCES: JSON.stringify({
            sports: { url: 'https://runtime.example/content.md' }
          })
        },
        buildEnv: {
          REMOTE_SOURCES: JSON.stringify({
            sports: { url: 'https://build.example/content.md' }
          })
        }
      })
    ).toMatchObject({ url: 'https://runtime.example/content.md' })
  })

  it('uses the from and to values to select the configured section', async () => {
    const config = resolveRemoteMarkdownConfig('sports', {
      runtimeEnv: {
        REMOTE_SOURCES: JSON.stringify({
          sports: {
            url: 'https://sports.example/content.md',
            start: '# Start',
            end: '# End'
          }
        })
      }
    })
    const result = await loadRemoteMarkdown({
      ...config,
      fetchImpl: vi.fn(async () =>
        createResponse('# Before\n\n# Start\n\nSelected\n\n# End\n\nAfter')
      ),
      logger: createLogger()
    })

    expect(result.error).toBe('')
    expect(result.html).toContain('<h2 id="start">')
    expect(result.html).toContain('href="#start"')
    expect(result.html).toContain('Selected')
    expect(result.html).not.toContain('<h2 id="end">')
    expect(result.html).not.toContain('After')
  })

  it('returns an unconfigured result for a missing named source', () => {
    expect(
      resolveRemoteMarkdownConfig('sports', {
        runtimeEnv: {
          REMOTE_SOURCES: JSON.stringify({
            news: { url: 'https://news.example/content.md' }
          })
        }
      })
    ).toEqual({
      url: undefined,
      timeoutMs: undefined,
      fromMarker: undefined,
      toMarker: undefined
    })
  })

  it('uses the build-time JSON configuration when runtime config is unset', () => {
    expect(
      resolveRemoteMarkdownConfig('sports', {
        buildEnv: {
          REMOTE_SOURCES: JSON.stringify({
            sports: { url: 'https://sports.example/content.md' }
          })
        }
      })
    ).toEqual({
      url: 'https://sports.example/content.md',
      timeoutMs: undefined,
      fromMarker: undefined,
      toMarker: undefined
    })
  })

  it('treats empty runtime strings as unset so Compose defaults can fall through', () => {
    expect(
      resolveRemoteMarkdownConfig('sports', {
        runtimeEnv: {
          REMOTE_SOURCES: ''
        },
        buildEnv: {
          REMOTE_SOURCES: JSON.stringify({
            sports: { url: 'https://sports.example/content.md' }
          })
        }
      })
    ).toEqual({
      url: 'https://sports.example/content.md',
      timeoutMs: undefined,
      fromMarker: undefined,
      toMarker: undefined
    })
  })

  it('rejects invalid source identifiers', () => {
    expect(() => resolveRemoteMarkdownConfig('../sports')).toThrow(
      'Remote Markdown source identifiers must begin with a letter and contain only letters, numbers, or underscores.'
    )
    expect(() => resolveRemoteMarkdownConfig(null)).toThrow(
      'Remote Markdown source identifiers must begin with a letter and contain only letters, numbers, or underscores.'
    )
  })

  it('rejects malformed JSON source configuration', () => {
    expect(() =>
      resolveRemoteMarkdownConfig('sports', {
        runtimeEnv: { REMOTE_SOURCES: '{' }
      })
    ).toThrow('REMOTE_SOURCES must contain valid JSON.')
  })

  it('rejects duplicate case-insensitive source keys', () => {
    expect(() =>
      resolveRemoteMarkdownConfig('sports', {
        runtimeEnv: {
          REMOTE_SOURCES: JSON.stringify({
            sports: { url: 'https://one.example/content.md' },
            SPORTS: { url: 'https://two.example/content.md' }
          })
        }
      })
    ).toThrow('Duplicate source in REMOTE_SOURCES: SPORTS')
  })

  it('rejects malformed keyed source values and duplicate case-insensitive keys', () => {
    expect(() =>
      resolveRemoteMarkdownConfig('sports', {
        runtimeEnv: { REMOTE_SOURCES: '{"sports":{"start":"# Start"}}' }
      })
    ).toThrow('Invalid REMOTE_SOURCES entry for source "sports"')

    expect(() =>
      resolveRemoteMarkdownConfig('sports', {
        runtimeEnv: {
          REMOTE_SOURCES: JSON.stringify({
            sports: { url: 'https://one.example/content.md' },
            SPORTS: { url: 'https://two.example/content.md' }
          })
        }
      })
    ).toThrow('Duplicate source in REMOTE_SOURCES: SPORTS')
  })

  it('rejects invalid after and matchMode values', () => {
    expect(() =>
      resolveRemoteMarkdownConfig('sports', {
        runtimeEnv: {
          REMOTE_SOURCES: JSON.stringify({
            sports: {
              url: 'https://example.com/content.md',
              after: 42
            }
          })
        }
      })
    ).toThrow('Invalid REMOTE_SOURCES entry for source "sports"')

    expect(() =>
      resolveRemoteMarkdownConfig('sports', {
        runtimeEnv: {
          REMOTE_SOURCES: JSON.stringify({
            sports: {
              url: 'https://example.com/content.md',
              matchMode: 'substring'
            }
          })
        }
      })
    ).toThrow('Invalid REMOTE_SOURCES entry for source "sports"')
  })

  it('requires REMOTE_SOURCES to use the keyed object schema', () => {
    expect(() =>
      resolveRemoteMarkdownConfig('sports', {
        runtimeEnv: { REMOTE_SOURCES: '[]' }
      })
    ).toThrow('REMOTE_SOURCES must be a JSON object.')
  })

  it('does not fall back to build-time sources when runtime sources are set', () => {
    expect(
      resolveRemoteMarkdownConfig('sports', {
        runtimeEnv: {
          REMOTE_SOURCES: JSON.stringify({
            news: { url: 'https://news.example/content.md' }
          })
        },
        buildEnv: {
          REMOTE_SOURCES: JSON.stringify({
            sports: { url: 'https://build.example/content.md' }
          })
        }
      })
    ).toEqual({
      url: undefined,
      timeoutMs: undefined,
      fromMarker: undefined,
      toMarker: undefined
    })
  })
})

describe('parseTimeoutMs', () => {
  it('defaults unset values', () => {
    expect(parseTimeoutMs()).toBe(DEFAULT_TIMEOUT_MS)
    expect(parseTimeoutMs('')).toBe(DEFAULT_TIMEOUT_MS)
    expect(parseTimeoutMs(null)).toBe(DEFAULT_TIMEOUT_MS)
  })

  it('parses positive number values', () => {
    expect(parseTimeoutMs('2500')).toBe(2500)
    expect(parseTimeoutMs(2500)).toBe(2500)
  })

  it('falls back for invalid or non-positive values', () => {
    expect(parseTimeoutMs('not-a-number')).toBe(DEFAULT_TIMEOUT_MS)
    expect(parseTimeoutMs('0')).toBe(DEFAULT_TIMEOUT_MS)
    expect(parseTimeoutMs(-100)).toBe(DEFAULT_TIMEOUT_MS)
  })
})

describe('fetchMarkdown', () => {
  it('requests Markdown with the expected headers', async () => {
    const fetchImpl = vi.fn(async () => createResponse('# Hello'))

    await expect(
      fetchMarkdown('https://example.com/content.md', { fetchImpl })
    ).resolves.toBe('# Hello')

    const [requestedUrl, options] = fetchImpl.mock.calls[0]

    expect(requestedUrl.toString()).toBe('https://example.com/content.md')
    expect(options.headers).toEqual({
      Accept: 'text/markdown, text/plain;q=0.9, */*;q=0.1'
    })
    expect(options.signal).toBeInstanceOf(AbortSignal)
  })

  it('rejects non-successful responses', async () => {
    const fetchImpl = vi.fn(async () =>
      createResponse('', { ok: false, status: 503 })
    )

    await expect(
      fetchMarkdown('https://example.com/content.md', { fetchImpl })
    ).rejects.toThrow('Markdown source returned HTTP 503.')
  })

  it('rejects non-HTTP sources before fetching', async () => {
    const fetchImpl = vi.fn()

    await expect(
      fetchMarkdown('file:///etc/passwd', { fetchImpl })
    ).rejects.toThrow('Only HTTP and HTTPS Markdown sources are supported.')
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('rejects unsupported content types', async () => {
    const fetchImpl = vi.fn(async () =>
      createResponse('{"ok":true}', {
        headers: { 'content-type': 'application/json' }
      })
    )

    await expect(
      fetchMarkdown('https://example.com/content.md', { fetchImpl })
    ).rejects.toThrow(
      'Markdown source returned unsupported content type: application/json.'
    )
  })

  it('accepts mixed-case content types', async () => {
    const fetchImpl = vi.fn(async () =>
      createResponse('# Hello', {
        headers: { 'content-type': 'Text/Markdown; charset=utf-8' }
      })
    )

    await expect(
      fetchMarkdown('https://example.com/content.md', { fetchImpl })
    ).resolves.toBe('# Hello')
  })

  it('rejects responses that exceed the maximum size', async () => {
    const fetchImpl = vi.fn(async () =>
      createResponse('x'.repeat(100), {
        headers: { 'content-length': String(MAX_MARKDOWN_BYTES + 1) }
      })
    )

    await expect(
      fetchMarkdown('https://example.com/huge.md', {
        fetchImpl,
        maxBytes: MAX_MARKDOWN_BYTES
      })
    ).rejects.toThrow(
      `Markdown source exceeds the maximum allowed size of ${MAX_MARKDOWN_BYTES} bytes.`
    )
  })

  it('aborts requests that exceed the timeout', async () => {
    vi.useFakeTimers()

    const fetchImpl = vi.fn(
      (_url, { signal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => {
            reject(new Error('Aborted'))
          })
        })
    )
    const request = fetchMarkdown('https://example.com/slow.md', {
      timeoutMs: 25,
      fetchImpl
    })
    const expectation = expect(request).rejects.toThrow('Aborted')

    await vi.advanceTimersByTimeAsync(25)
    await expectation
  })

  it('aborts body reads that exceed the timeout', async () => {
    vi.useFakeTimers()

    const fetchImpl = vi.fn(async (_url, { signal }) => ({
      ok: true,
      status: 200,
      headers: { get: () => null },
      // arrayBuffer stalls until the signal fires
      arrayBuffer: () =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => {
            reject(new Error('Aborted during body read'))
          })
        })
    }))

    const request = fetchMarkdown('https://example.com/slow-body.md', {
      timeoutMs: 25,
      fetchImpl
    })
    const expectation = expect(request).rejects.toThrow(
      'Aborted during body read'
    )

    await vi.advanceTimersByTimeAsync(25)
    await expectation
  })

  it('rejects oversized bodies even when Content-Length is absent', async () => {
    let canceled = false
    let chunkIndex = 0
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      headers: { get: () => null },
      body: new ReadableStream({
        pull(controller) {
          if (chunkIndex === 0) {
            controller.enqueue(new Uint8Array(MAX_MARKDOWN_BYTES))
          } else {
            controller.enqueue(new Uint8Array(1))
          }
          chunkIndex += 1
        },
        cancel() {
          canceled = true
        }
      })
    }))

    await expect(
      fetchMarkdown('https://example.com/huge.md', {
        fetchImpl,
        maxBytes: MAX_MARKDOWN_BYTES
      })
    ).rejects.toThrow(
      `Markdown source exceeds the maximum allowed size of ${MAX_MARKDOWN_BYTES} bytes.`
    )
    expect(canceled).toBe(true)
  })
})

describe('loadRemoteMarkdown', () => {
  it('reports invalid link rewrites as not configured', async () => {
    const fetchImpl = vi.fn()
    const logger = createLogger()

    await expect(
      loadRemoteMarkdownSource('sports', {
        runtimeEnv: {
          REMOTE_SOURCES: JSON.stringify({
            sports: { url: 'https://example.com/content.md' }
          }),
          REMOTE_LINK_REWRITES: '{'
        },
        fetchImpl,
        logger
      })
    ).resolves.toEqual({
      html: '',
      error: ERROR_MESSAGES.notConfigured
    })
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(logger.error).toHaveBeenCalled()
  })

  it('returns the not-configured error without fetching', async () => {
    const fetchImpl = vi.fn()
    const logger = createLogger()

    await expect(loadRemoteMarkdown({ fetchImpl, logger })).resolves.toEqual({
      html: '',
      error: ERROR_MESSAGES.notConfigured
    })
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(logger.error).not.toHaveBeenCalled()
  })

  it('renders fetched Markdown and applies the configured section', async () => {
    const fetchImpl = vi.fn(async () =>
      createResponse('# Intro\n\n# Start\n\n**Selected**\n\n# End\n\nIgnored')
    )

    const result = await loadRemoteMarkdown({
      url: 'https://example.com/content.md',
      fromMarker: '# Start',
      toMarker: '# End',
      fetchImpl,
      logger: createLogger()
    })

    expect(result.error).toBe('')
    expect(result.html).toContain('<h2 id="start">')
    expect(result.html).toContain('href="#start"')
    expect(result.html).toContain('<strong>Selected</strong>')
    expect(result.html).not.toContain('<h2 id="end">')
    expect(result.html).not.toContain('Ignored')
  })

  it('returns a generic error and logs fetch failures', async () => {
    const fetchImpl = vi.fn(async () =>
      createResponse('', { ok: false, status: 500 })
    )
    const logger = createLogger()

    const result = await loadRemoteMarkdown({
      url: 'https://example.com/content.md',
      fetchImpl,
      logger
    })

    expect(result).toEqual({
      html: '',
      error: ERROR_MESSAGES.unavailable
    })
    expect(logger.error).toHaveBeenCalledWith(
      'Unable to load remote Markdown:',
      expect.any(Error)
    )
  })

  it('returns the generic error for unsupported protocols', async () => {
    const fetchImpl = vi.fn()
    const logger = createLogger()

    const result = await loadRemoteMarkdown({
      url: 'file:///etc/passwd',
      fetchImpl,
      logger
    })

    expect(result).toEqual({
      html: '',
      error: ERROR_MESSAGES.unavailable
    })
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(logger.error).toHaveBeenCalled()
  })

  it('fetches a shared Markdown URL once for multiple section requests', async () => {
    const fetchImpl = vi.fn(async () =>
      createResponse('# Top\n\nA\n\n# Center\n\nB\n\n# Bottom\n\nC')
    )

    const [top, center, bottom] = await Promise.all([
      loadRemoteMarkdown({
        url: 'https://example.com/shared.md',
        fromMarker: '# Top',
        toMarker: '# Center',
        cacheTtlMs: 60_000,
        fetchImpl,
        logger: createLogger()
      }),
      loadRemoteMarkdown({
        url: 'https://example.com/shared.md',
        fromMarker: '# Center',
        toMarker: '# Bottom',
        cacheTtlMs: 60_000,
        fetchImpl,
        logger: createLogger()
      }),
      loadRemoteMarkdown({
        url: 'https://example.com/shared.md',
        fromMarker: '# Bottom',
        cacheTtlMs: 60_000,
        fetchImpl,
        logger: createLogger()
      })
    ])

    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(top.html).toContain('>A</')
    expect(center.html).toContain('>B</')
    expect(bottom.html).toContain('>C</')
  })

  it('separates rendered cache entries by after marker', async () => {
    const fetchImpl = vi.fn(async () =>
      createResponse('# Start\n\nIntro\n\n***\n\nTop\n\n# End\n\nIgnored')
    )
    const logger = createLogger()
    const opts = {
      url: 'https://example.com/shared.md',
      fromMarker: '# Start',
      toMarker: '# End',
      cacheTtlMs: 60_000,
      fetchImpl,
      logger
    }

    const full = await loadRemoteMarkdown(opts)
    const after = await loadRemoteMarkdown({ ...opts, afterMarker: '***' })

    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(full.html).toContain('Intro')
    expect(full.html).toContain('Top')
    expect(after.html).not.toContain('Intro')
    expect(after.html).toContain('Top')
  })

  it('separates rendered cache entries by matchMode', async () => {
    const fetchImpl = vi.fn(async () =>
      createResponse(
        '# Start extra\n\nIntro\n\n# Start\n\nBody\n\n# End\n\nIgnored'
      )
    )
    const logger = createLogger()
    const opts = {
      url: 'https://example.com/shared.md',
      fromMarker: '# Start',
      toMarker: '# End',
      cacheTtlMs: 60_000,
      fetchImpl,
      logger
    }

    const line = await loadRemoteMarkdown(opts)
    const contains = await loadRemoteMarkdown({
      ...opts,
      matchMode: 'contains'
    })

    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(line.html).toContain('Body')
    expect(line.html).not.toContain('Intro')
    expect(contains.html).toContain('Intro')
    expect(contains.html).toContain('Body')
  })

  it('retries the fetch after a previous request failed', async () => {
    const fetchImpl = vi
      .fn()
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValueOnce(createResponse('# Hello'))

    const logger = createLogger()
    const opts = {
      url: 'https://example.com/content.md',
      fetchImpl,
      logger
    }

    // First call: fetch fails → returns unavailable error.
    const first = await loadRemoteMarkdown(opts)
    expect(first).toEqual({ html: '', error: ERROR_MESSAGES.unavailable })

    // Second call: should retry (not return the cached rejection).
    const second = await loadRemoteMarkdown(opts)
    expect(second.error).toBe('')
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('serves stale content when a cache refresh fails', async () => {
    // First call succeeds and populates both caches.
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(createResponse('# Hello\n\nContent'))
      .mockRejectedValueOnce(new Error('Upstream down'))

    const logger = createLogger()
    const opts = {
      url: 'https://example.com/stale.md',
      cacheTtlMs: 0,
      fetchImpl,
      logger
    }

    const first = await loadRemoteMarkdown(opts)
    expect(first.error).toBe('')

    // Second call: TTL=0 means expired; refresh fails → stale HTML is served.
    const second = await loadRemoteMarkdown(opts)
    expect(second.error).toBe('')
    expect(second.html).toBe(first.html)
    expect(logger.error).toHaveBeenCalledWith(
      'Serving stale content after refresh failure:',
      expect.any(Error)
    )
  })

  it('does not mask section errors with stale rendered content', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(createResponse('# Start\n\nContent'))
      .mockResolvedValueOnce(createResponse('# Changed\n\nNew content'))
    const logger = createLogger()
    const opts = {
      url: 'https://example.com/section.md',
      fromMarker: '# Start',
      cacheTtlMs: 0,
      fetchImpl,
      logger
    }

    const first = await loadRemoteMarkdown(opts)
    expect(first.error).toBe('')

    const second = await loadRemoteMarkdown(opts)
    expect(second).toEqual({ html: '', error: ERROR_MESSAGES.unavailable })
    expect(logger.error).toHaveBeenLastCalledWith(
      'Unable to load remote Markdown:',
      expect.any(Error)
    )
  })

  it('skips fetch and render on a rendered-cache hit', async () => {
    const fetchImpl = vi.fn(async () => createResponse('# Hello\n\nContent'))
    const logger = createLogger()
    const opts = {
      url: 'https://example.com/cached.md',
      cacheTtlMs: 60_000,
      fetchImpl,
      logger
    }

    const first = await loadRemoteMarkdown(opts)
    const second = await loadRemoteMarkdown(opts)

    // Fetch was called only once; second result came from the rendered cache.
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(second.html).toBe(first.html)
  })
})
