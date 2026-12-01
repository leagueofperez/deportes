import {
  resolveRemoteLinkHref,
  resolveRemoteLinkRewrites
} from '@lib/remote-link-rewrites.js'
import { describe, expect, it } from 'vitest'

const rules = [
  { text: 'vpn', url: 'https://example.net', path: '/vpn' },
  {
    text: 'adblocker',
    url: 'https://example.net/adblocker',
    path: '/adblocker'
  }
]

describe('resolveRemoteLinkHref', () => {
  it('rewrites when text and url match exactly', () => {
    expect(resolveRemoteLinkHref('vpn', 'https://example.net', rules)).toBe(
      '/vpn'
    )
  })

  it('keeps the original href when the url differs', () => {
    expect(resolveRemoteLinkHref('vpn', 'https://otra.url', rules)).toBe(
      'https://otra.url'
    )
  })

  it('keeps the original href when the text differs', () => {
    expect(resolveRemoteLinkHref('VPN', 'https://example.net', rules)).toBe(
      'https://example.net'
    )
  })

  it('keeps the original href when there is no matching rule', () => {
    expect(
      resolveRemoteLinkHref('tempmail', 'https://example.net', rules)
    ).toBe('https://example.net')
  })
})

describe('resolveRemoteLinkRewrites', () => {
  it('returns no rules when the variable is unset', () => {
    expect(resolveRemoteLinkRewrites({ runtimeEnv: {}, buildEnv: {} })).toEqual(
      []
    )
  })

  it('prefers a runtime value over a build-time value', () => {
    expect(
      resolveRemoteLinkRewrites({
        runtimeEnv: {
          REMOTE_LINK_REWRITES: JSON.stringify([
            { text: 'VPN', url: 'https://example.com/vpn', path: '/vpn' }
          ])
        },
        buildEnv: {
          REMOTE_LINK_REWRITES: JSON.stringify([
            {
              text: 'AdBlocker',
              url: 'https://example.com/adblocker',
              path: '/adblocker'
            }
          ])
        }
      })
    ).toEqual([{ text: 'VPN', url: 'https://example.com/vpn', path: '/vpn' }])
  })

  it('falls through an empty runtime value to the build-time value', () => {
    expect(
      resolveRemoteLinkRewrites({
        runtimeEnv: { REMOTE_LINK_REWRITES: '' },
        buildEnv: {
          REMOTE_LINK_REWRITES: JSON.stringify([
            {
              text: 'Temporary Email',
              url: 'https://example.com/tempmail',
              path: '/tempmail'
            }
          ])
        }
      })
    ).toEqual([
      {
        text: 'Temporary Email',
        url: 'https://example.com/tempmail',
        path: '/tempmail'
      }
    ])
  })

  it('rejects invalid JSON', () => {
    expect(() =>
      resolveRemoteLinkRewrites({
        runtimeEnv: { REMOTE_LINK_REWRITES: '{' }
      })
    ).toThrow('REMOTE_LINK_REWRITES must contain valid JSON.')
  })

  it('rejects a JSON value that is not an array', () => {
    expect(() =>
      resolveRemoteLinkRewrites({
        runtimeEnv: { REMOTE_LINK_REWRITES: '{}' }
      })
    ).toThrow('REMOTE_LINK_REWRITES must be a JSON array.')
  })

  it('rejects an entry without a local path', () => {
    expect(() =>
      resolveRemoteLinkRewrites({
        runtimeEnv: {
          REMOTE_LINK_REWRITES: JSON.stringify([
            { text: 'VPN', url: 'https://example.com/vpn', path: 'vpn' }
          ])
        }
      })
    ).toThrow(
      'Invalid REMOTE_LINK_REWRITES entry at index 0: text, url, and a local path are required.'
    )
  })

  it('rejects duplicate text and url pairs', () => {
    const rule = { text: 'VPN', url: 'https://example.com/vpn', path: '/vpn' }

    expect(() =>
      resolveRemoteLinkRewrites({
        runtimeEnv: {
          REMOTE_LINK_REWRITES: JSON.stringify([rule, rule])
        }
      })
    ).toThrow(
      'Duplicate rewrite in REMOTE_LINK_REWRITES: VPN https://example.com/vpn'
    )
  })
})
