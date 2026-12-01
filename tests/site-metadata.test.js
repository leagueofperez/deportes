import { readFile } from 'node:fs/promises'

import {
  getSiteMetadata,
  getTwitterSite,
  normalizePagePath,
  SITE_DESCRIPTION,
  SITE_NAME
} from '@lib/site-metadata.js'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

const publicDirectory = new URL('../public/', import.meta.url)

describe('getSiteMetadata', () => {
  it('keeps the description within the recommended length', () => {
    expect(SITE_DESCRIPTION.length).toBeLessThanOrEqual(160)
  })

  it('uses the configured public origin for canonical, social, and JSON-LD URLs', () => {
    const metadata = getSiteMetadata('https://sports.example.com/')

    expect(metadata).toMatchObject({
      description: SITE_DESCRIPTION,
      imageUrl: 'https://sports.example.com/social-card.png',
      pageUrl: 'https://sports.example.com/',
      siteName: SITE_NAME,
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        name: SITE_NAME,
        url: 'https://sports.example.com/'
      }
    })
  })

  it('builds canonical and og URLs from the current pathname', () => {
    const metadata = getSiteMetadata('https://sports.example.com', '/404')

    expect(metadata.pageUrl).toBe('https://sports.example.com/404')
    expect(metadata.jsonLd.url).toBe('https://sports.example.com/')
  })

  it('normalizes page paths for absolute URLs', () => {
    expect(normalizePagePath()).toBe('/')
    expect(normalizePagePath('about')).toBe('/about')
    expect(normalizePagePath('/about/')).toBe('/about')
  })

  it('omits absolute-site metadata when no public origin is configured', () => {
    expect(getSiteMetadata(undefined)).toBeNull()
    expect(getSiteMetadata('')).toBeNull()
  })

  it('rejects non-origin and non-HTTP(S) values', () => {
    for (const value of [
      'not a URL',
      'ftp://sports.example.com',
      'https://sports.example.com/path',
      'https://user:password@sports.example.com'
    ]) {
      expect(() => getSiteMetadata(value)).toThrow(
        'SITE_URL must be an absolute HTTP(S) origin.'
      )
    }
  })
})

describe('getTwitterSite', () => {
  it('normalizes a configured handle for the twitter:site meta tag', () => {
    expect(getTwitterSite(' @sports_guide ')).toBe('@sports_guide')
    expect(getTwitterSite(undefined)).toBeNull()
    expect(getTwitterSite('')).toBeNull()
  })

  it('rejects values that are not valid X/Twitter handles', () => {
    expect(() => getTwitterSite('sports')).toThrow(
      'TWITTER_SITE must be an @-prefixed X/Twitter handle.'
    )
    expect(() => getTwitterSite('@more-than-fifteen-characters')).toThrow(
      'TWITTER_SITE must be an @-prefixed X/Twitter handle.'
    )
  })
})

describe('public branding assets', () => {
  it('provides PNG icons matching the manifest declarations', async () => {
    const manifest = JSON.parse(
      await readFile(new URL('manifest.json', publicDirectory), 'utf8')
    )

    expect(manifest.name).toBe(SITE_NAME)

    for (const icon of manifest.icons) {
      const image = await readFile(new URL(icon.src.slice(1), publicDirectory))
      const dimensions = await sharp(image).metadata()

      expect(dimensions.width).toBe(Number.parseInt(icon.sizes, 10))
      expect(dimensions.height).toBe(Number.parseInt(icon.sizes, 10))
      expect(dimensions.format).toBe('png')
    }
  })

  it('provides favicon, touch, and tile PNGs at the expected sizes', async () => {
    const icons = [
      ['favicon-16x16.png', 16],
      ['favicon-32x32.png', 32],
      ['apple-touch-icon.png', 180],
      ['mstile-150x150.png', 150]
    ]

    for (const [fileName, size] of icons) {
      const image = await readFile(new URL(fileName, publicDirectory))
      const dimensions = await sharp(image).metadata()

      expect(dimensions.width).toBe(size)
      expect(dimensions.height).toBe(size)
      expect(dimensions.format).toBe('png')
    }

    const browserConfig = await readFile(
      new URL('browserconfig.xml', publicDirectory),
      'utf8'
    )
    expect(browserConfig).toContain('/mstile-150x150.png')
    await expect(
      readFile(new URL('favicon.svg', publicDirectory))
    ).resolves.toBeTruthy()
  })

  it('provides the social card at the declared Open Graph dimensions', async () => {
    const image = await readFile(new URL('social-card.png', publicDirectory))
    const dimensions = await sharp(image).metadata()

    expect(dimensions.width).toBe(1200)
    expect(dimensions.height).toBe(630)
    expect(dimensions.format).toBe('png')
  })
})
