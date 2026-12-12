import {
  buildRobotsTxt,
  buildSitemapXml,
  getRobotsTxtResponse,
  getSitemapXmlResponse,
  SITEMAP_PATHS
} from '@lib/seo-files.js'
import { describe, expect, it } from 'vitest'

describe('seo files', () => {
  it('builds robots.txt with an optional sitemap link', () => {
    expect(buildRobotsTxt(undefined)).toBe('User-agent: *\nAllow: /\n')
    expect(buildRobotsTxt('https://sports.example.com')).toBe(
      'User-agent: *\nAllow: /\n\nSitemap: https://sports.example.com/sitemap.xml\n'
    )
  })

  it('builds a sitemap from the provided paths', () => {
    const origin = 'https://sports.example.com'
    const paths = ['/', '/example', '/another']
    const sitemap = buildSitemapXml(origin, paths)

    for (const path of paths) {
      expect(sitemap).toContain(`<loc>${new URL(path, origin).href}</loc>`)
    }

    expect(buildSitemapXml(undefined, paths)).toBeNull()
  })

  it('includes every configured sitemap path by default', () => {
    const origin = 'https://sports.example.com'
    const sitemap = buildSitemapXml(origin)

    expect(sitemap).not.toBeNull()
    expect(sitemap.match(/<loc>/g)).toHaveLength(SITEMAP_PATHS.length)

    for (const path of SITEMAP_PATHS) {
      expect(sitemap).toContain(`<loc>${new URL(path, origin).href}</loc>`)
    }
  })

  it('includes every public page in the default sitemap', () => {
    expect(SITEMAP_PATHS).toEqual(
      expect.arrayContaining([
        '/',
        '/guia',
        '/plataformas',
        '/errores',
        '/vpn',
        '/tempmail',
        '/emailaliasing',
        '/adblocker'
      ])
    )
  })

  it('serves robots.txt and sitemap responses', async () => {
    const robots = getRobotsTxtResponse('https://sports.example.com')
    expect(robots.status).toBe(200)
    expect(robots.headers.get('content-type')).toContain('text/plain')
    await expect(robots.text()).resolves.toContain('Sitemap:')

    const sitemap = getSitemapXmlResponse('https://sports.example.com')
    expect(sitemap.status).toBe(200)
    expect(sitemap.headers.get('content-type')).toContain('application/xml')
    await expect(sitemap.text()).resolves.toContain('<urlset')

    const missing = getSitemapXmlResponse('')
    expect(missing.status).toBe(503)
  })
})
