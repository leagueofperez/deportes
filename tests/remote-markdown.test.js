import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  DEFAULT_TIMEOUT_MS,
  ERROR_MESSAGES,
  fetchMarkdown,
  loadRemoteMarkdown,
  parseTimeoutMs
} from '../src/lib/remote-markdown.js'

const createResponse = (body, { ok = true, status = 200 } = {}) => ({
  ok,
  status,
  text: async () => body
})

const createLogger = () => ({ error: vi.fn() })

afterEach(() => {
  vi.useRealTimers()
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
})

describe('loadRemoteMarkdown', () => {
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
    expect(result.html).toContain('<h1>Start</h1>')
    expect(result.html).toContain('<strong>Selected</strong>')
    expect(result.html).not.toContain('<h1>End</h1>')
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
})
