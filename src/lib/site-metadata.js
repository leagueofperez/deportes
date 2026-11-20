export const SITE_NAME = 'Deportes en casa'

export const SITE_DESCRIPTION =
  'Guía para ver deportes en plataformas oficiales desde el móvil, la televisión o el ordenador. La oferta varía según el país y los derechos de emisión.'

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

export const getSiteMetadata = (siteUrl) => {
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

  const pageUrl = new URL('/', parsedUrl.origin).href
  const imageUrl = new URL('/social-card.png', parsedUrl.origin).href

  return {
    description: SITE_DESCRIPTION,
    imageUrl,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      description: SITE_DESCRIPTION,
      name: SITE_NAME,
      url: pageUrl
    },
    pageUrl,
    siteName: SITE_NAME
  }
}
