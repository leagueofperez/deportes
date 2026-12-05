import { loadPageContent } from '@lib/remote-content.js'
import { ERROR_MESSAGES } from '@lib/remote-markdown.js'
import { clearRemoteMarkdownCache } from '@lib/remote-markdown.js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const createResponse = (
  body,
  { ok = true, status = 200, headers = {} } = {}
) => ({
  ok,
  status,
  headers: {
    get: (name) => headers[name.toLowerCase()] ?? null
  },
  arrayBuffer: async () => new TextEncoder().encode(body).buffer,
  text: async () => body
})

const createAstro = () => ({
  response: {
    status: 200,
    headers: new Headers()
  }
})

beforeEach(() => {
  clearRemoteMarkdownCache()
  vi.stubEnv(
    'REMOTE_MARKDOWN_SOURCES',
    JSON.stringify([
      {
        source: 'sports_center',
        url: 'https://example.com/content.md',
        from: '# Lists',
        to: '# Tables'
      }
    ])
  )
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  clearRemoteMarkdownCache()
})

describe('loadPageContent', () => {
  it('sets success caching headers when content loads', async () => {
    const fetchImpl = vi.fn(async () =>
      createResponse('# Lists\n\nitem\n\n# Tables\n\nafter')
    )
    vi.stubGlobal('fetch', fetchImpl)

    const Astro = createAstro()
    const content = await loadPageContent('sports_center', Astro)

    expect(content.error).toBe('')
    expect(content.html).toContain('item')
    expect(Astro.response.status).toBe(200)
    expect(Astro.response.headers.get('Cache-Control')).toBe(
      'public, max-age=0, s-maxage=60, stale-while-revalidate=300'
    )
    expect(Astro.response.headers.get('Retry-After')).toBeNull()
  })

  it('returns 503 with no-store when the source is unavailable', async () => {
    const fetchImpl = vi.fn(async () =>
      createResponse('', { ok: false, status: 500 })
    )
    vi.stubGlobal('fetch', fetchImpl)

    const Astro = createAstro()
    const content = await loadPageContent('sports_center', Astro)

    expect(content).toEqual({
      html: '',
      error: ERROR_MESSAGES.unavailable
    })
    expect(Astro.response.status).toBe(503)
    expect(Astro.response.headers.get('Retry-After')).toBe('60')
    expect(Astro.response.headers.get('Cache-Control')).toBe('no-store')
  })

  it('returns 503 when the named source is not configured', async () => {
    vi.stubEnv('REMOTE_MARKDOWN_SOURCES', '[]')

    const Astro = createAstro()
    const content = await loadPageContent('sports_center', Astro)

    expect(content).toEqual({
      html: '',
      error: ERROR_MESSAGES.notConfigured
    })
    expect(Astro.response.status).toBe(503)
    expect(Astro.response.headers.get('Cache-Control')).toBe('no-store')
  })

  it('can skip response mutation for secondary page sections', async () => {
    const fetchImpl = vi.fn(async () =>
      createResponse('# Lists\n\nitem\n\n# Tables\n\nafter')
    )
    vi.stubGlobal('fetch', fetchImpl)

    const Astro = createAstro()
    const content = await loadPageContent('sports_center', Astro, {
      updateResponse: false
    })

    expect(content.error).toBe('')
    expect(Astro.response.status).toBe(200)
    expect(Astro.response.headers.get('Cache-Control')).toBeNull()
  })

  it('passes REMOTE_MARKDOWN_CACHE_TTL_MS to the cache layer', async () => {
    // With TTL=0 the cache expires immediately, forcing a fetch on every call.
    vi.stubEnv('REMOTE_MARKDOWN_CACHE_TTL_MS', '0')

    const fetchImpl = vi.fn(async () =>
      createResponse('# Lists\n\nitem\n\n# Tables\n\nafter')
    )
    vi.stubGlobal('fetch', fetchImpl)

    const Astro = createAstro()
    await loadPageContent('sports_center', Astro)
    await loadPageContent('sports_center', createAstro())

    // With TTL=0 each call must fetch again.
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('uses the build-time source configuration when runtime is unset', async () => {
    vi.stubEnv('REMOTE_MARKDOWN_SOURCES', '')
    const fetchImpl = vi.fn(async () =>
      createResponse('# Build source\n\nAvailable')
    )
    vi.stubGlobal('fetch', fetchImpl)

    const content = await loadPageContent('build_only', createAstro(), {
      buildEnv: {
        REMOTE_MARKDOWN_SOURCES: JSON.stringify([
          {
            source: 'build_only',
            url: 'https://example.com/build.md'
          }
        ])
      }
    })

    expect(content.error).toBe('')
    expect(content.html).toContain('Available')
    expect(fetchImpl).toHaveBeenCalledWith(
      new URL('https://example.com/build.md'),
      expect.any(Object)
    )
  })
})
