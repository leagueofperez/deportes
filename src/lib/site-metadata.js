export const SITE_NAME = 'Deportes en casa'

export const SITE_DESCRIPTION =
  'Guía para ver deportes en plataformas oficiales desde el móvil, la televisión o el ordenador. La oferta varía según el país y los derechos de emisión.'

export const DEFAULT_PAGE_TITLE = `${SITE_NAME} | Retransmisiones deportivas oficiales`

/**
 * Normalize a pathname for absolute page URLs.
 *
 * @param {string} [pathname]
 * @returns {string}
 */
export const normalizePagePath = (pathname = '/') => {
  if (pathname == null || pathname.trim() === '') {
    return '/'
  }

  const trimmed = pathname.trim()
  const withLeadingSlash = trimmed.startsWith('/') ? trimmed : `/${trimmed}`

  if (withLeadingSlash.length > 1 && withLeadingSlash.endsWith('/')) {
    return withLeadingSlash.slice(0, -1)
  }

  return withLeadingSlash
}

export const getTwitterSite = (handle) => {
  if (handle == null || handle.trim() === '') {
    return null
  }

  const normalizedHandle = handle.trim()

  if (!/^@[A-Za-z0-9_]{1,15}$/.test(normalizedHandle)) {
    throw new Error('TWITTER_SITE must be an @-prefixed X/Twitter handle.')
  }

  return normalizedHandle
}

/**
 * Build absolute site metadata for the current page path.
 *
 * @param {string | null | undefined} siteUrl
 * @param {string} [pathname]
 * @returns {{
 *   description: string,
 *   imageUrl: string,
 *   jsonLd: Record<string, string>,
 *   pageUrl: string,
 *   siteName: string
 * } | null}
 */
export const getSiteMetadata = (siteUrl, pathname = '/') => {
  if (siteUrl == null || siteUrl.trim() === '') {
    return null
  }

  let parsedUrl

  try {
    parsedUrl = new URL(siteUrl)
  } catch {
    throw new Error('SITE_URL must be an absolute HTTP(S) origin.')
  }

  if (
    !['http:', 'https:'].includes(parsedUrl.protocol) ||
    parsedUrl.username !== '' ||
    parsedUrl.password !== '' ||
    !['', '/'].includes(parsedUrl.pathname) ||
    parsedUrl.search !== '' ||
    parsedUrl.hash !== ''
  ) {
    throw new Error('SITE_URL must be an absolute HTTP(S) origin.')
  }

  const pagePath = normalizePagePath(pathname)
  const homeUrl = new URL('/', parsedUrl.origin).href
  const pageUrl = new URL(pagePath, parsedUrl.origin).href
  const imageUrl = new URL('/social-card.png', parsedUrl.origin).href

  return {
    description: SITE_DESCRIPTION,
    imageUrl,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      description: SITE_DESCRIPTION,
      name: SITE_NAME,
      url: homeUrl
    },
    pageUrl,
    siteName: SITE_NAME
  }
}
