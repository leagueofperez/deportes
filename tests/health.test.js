import { GET } from '@pages/health.js'
import { describe, expect, it } from 'vitest'

describe('GET /health', () => {
  it('returns an uncached OK response', async () => {
    const response = GET()

    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(response.headers.get('content-type')).toBe('application/json')
    await expect(response.json()).resolves.toEqual({ status: 'ok' })
  })
})
