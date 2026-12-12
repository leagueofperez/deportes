import { normalizePagePath } from './site-metadata.js'

const resolveSiteOrigin = (siteUrl) => {
  if (siteUrl == null || String(siteUrl).trim() === '') {
    return null
  }

  let parsedUrl

  try {
    parsedUrl = new URL(String(siteUrl).trim())
  } catch {
    return null
  }

  if (
    !['http:', 'https:'].includes(parsedUrl.protocol) ||
    parsedUrl.username !== '' ||
    parsedUrl.password !== '' ||
    !['', '/'].includes(parsedUrl.pathname) ||
    parsedUrl.search !== '' ||
    parsedUrl.hash !== ''
  ) {
    return null
  }

  return parsedUrl.origin
}

/**
 * Build robots.txt contents for the configured public origin.
 *
 * @param {string | null | undefined} siteUrl
 * @returns {string}
 */
export const buildRobotsTxt = (siteUrl) => {
  const origin = resolveSiteOrigin(siteUrl)
  const lines = ['User-agent: *', 'Allow: /']

  if (origin) {
    lines.push('', `Sitemap: ${new URL('/sitemap.xml', origin).href}`)
  }

  return `${lines.join('\n')}\n`
}

/** Public HTML routes included in the generated sitemap. */
export const SITEMAP_PATHS = Object.freeze([
  '/',
  '/guia',
  '/plataformas',
  '/errores',
  '/vpn',
  '/tempmail',
  '/emailaliasing',
  '/adblocker'
])

/**
 * Build a sitemap for the configured public paths.
 *
 * @param {string | null | undefined} siteUrl
 * @param {string[]} [paths]
 * @returns {string | null}
 */
export const buildSitemapXml = (siteUrl, paths = SITEMAP_PATHS) => {
  const origin = resolveSiteOrigin(siteUrl)

  if (!origin) {
    return null
  }

  const urls = paths
    .map((path) => normalizePagePath(path))
    .map(
      (path) => `  <url>
    <loc>${new URL(path, origin).href}</loc>
  </url>`
    )
    .join('\n')

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`
}

export const getRobotsTxtResponse = (
  siteUrl = process.env.SITE_URL ?? import.meta.env.SITE_URL
) =>
  new Response(buildRobotsTxt(siteUrl), {
    headers: {
      'Cache-Control': 'public, max-age=0, s-maxage=3600',
      'Content-Type': 'text/plain; charset=utf-8'
    }
  })

export const getSitemapXmlResponse = (
  siteUrl = process.env.SITE_URL ?? import.meta.env.SITE_URL
) => {
  const body = buildSitemapXml(siteUrl)

  if (!body) {
    return new Response('SITE_URL is not configured.', {
      status: 503,
      headers: {
        'Cache-Control': 'no-store',
        'Content-Type': 'text/plain; charset=utf-8'
      }
    })
  }

  return new Response(body, {
    headers: {
      'Cache-Control': 'public, max-age=0, s-maxage=3600',
      'Content-Type': 'application/xml; charset=utf-8'
    }
  })
}
