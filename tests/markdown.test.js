import { extractMarkdownSection, renderMarkdown } from '@lib/markdown.js'
import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllEnvs()
})

const withRewriteRule = async (rule, run) => {
  vi.stubEnv('REMOTE_LINK_REWRITES', JSON.stringify([rule]))

  return run()
}
const source = [
  '# Intro',
  'Intro text',
  '# Start',
  'Selected text',
  '### End',
  'Ignored text'
].join('\n')

describe('extractMarkdownSection', () => {
  it('returns the full source when no markers are configured', () => {
    expect(extractMarkdownSection(source)).toBe(source)
  })

  it('includes the start line and excludes the end line', () => {
    expect(
      extractMarkdownSection(source, {
        fromMarker: '# Start',
        toMarker: '### End'
      })
    ).toBe('# Start\nSelected text')
  })

  it('excludes the next section heading', () => {
    const sections = [
      '# Lists',
      '- one',
      '- two',
      '',
      '# Task lists',
      '- [x] done'
    ].join('\n')

    expect(
      extractMarkdownSection(sections, {
        fromMarker: '# Lists',
        toMarker: '# Task lists'
      })
    ).toBe('# Lists\n- one\n- two\n')
  })

  it('renders from the start marker to the end', () => {
    expect(extractMarkdownSection(source, { fromMarker: '# Start' })).toBe(
      '# Start\nSelected text\n### End\nIgnored text'
    )
  })

  it('renders from the beginning up to the end marker', () => {
    expect(extractMarkdownSection(source, { toMarker: '### End' })).toBe(
      '# Intro\nIntro text\n# Start\nSelected text'
    )
  })

  it('matches markers after trimming whitespace', () => {
    const padded = '  # Start  \nbody\n  ### End  '

    expect(
      extractMarkdownSection(padded, {
        fromMarker: '# Start',
        toMarker: '### End'
      })
    ).toBe('  # Start  \nbody')
  })

  it('matches markers case-sensitively', () => {
    expect(() =>
      extractMarkdownSection(source, { fromMarker: '# start' })
    ).toThrow('Start marker not found: # start')
  })

  it('normalizes CRLF line endings', () => {
    expect(
      extractMarkdownSection('# Start\r\nbody\r\n### End', {
        fromMarker: '# Start',
        toMarker: '### End'
      })
    ).toBe('# Start\nbody')
  })

  it('throws when the start marker is missing', () => {
    expect(() =>
      extractMarkdownSection(source, { fromMarker: '# Missing' })
    ).toThrow('Start marker not found: # Missing')
  })

  it('throws when the end marker is missing', () => {
    expect(() =>
      extractMarkdownSection(source, {
        fromMarker: '# Start',
        toMarker: '# Missing'
      })
    ).toThrow('End marker not found: # Missing')
  })

  it('throws when the end marker occurs before the start marker', () => {
    const reversed = '# End\nintro\n# Start\nbody'

    expect(() =>
      extractMarkdownSection(reversed, {
        fromMarker: '# Start',
        toMarker: '# End'
      })
    ).toThrow('End marker occurs before start marker.')
  })

  it('uses the first end marker after the start marker', () => {
    const repeated = '# End\nbody\n# Start\ncontent\n# End\ntail'

    expect(
      extractMarkdownSection(repeated, {
        fromMarker: '# Start',
        toMarker: '# End'
      })
    ).toBe('# Start\ncontent')
  })

  it('honors an end marker on the first line when no start marker is set', () => {
    expect(
      extractMarkdownSection('# End\nbody\nmore', { toMarker: '# End' })
    ).toBe('')
  })
})

describe('renderMarkdown', () => {
  it('renders remote H1 headings as subordinate H2 sections', async () => {
    const html = await renderMarkdown('# Remote heading')

    expect(html).toContain('<h2 id="remote-heading">')
    expect(html).toContain(
      '<a href="#remote-heading" class="heading-anchor" aria-label="Enlace a esta sección">#</a>Remote heading'
    )
    expect(html).not.toContain('<h1')
  })

  it('adds unique anchor links to duplicate headings', async () => {
    const html = await renderMarkdown('# Same\n\n## Same')

    expect(html).toContain('href="#same"')
    expect(html).toContain('href="#same-1"')
  })

  it('keeps heading anchors in the same tab', async () => {
    const html = await renderMarkdown('## Section')

    expect(html).toContain('href="#section"')
    expect(html).not.toContain('target="_blank"')
  })

  it('adds anchors to deep headings', async () => {
    const html = await renderMarkdown('##### Deep\n\n###### Deeper')

    expect(html).toContain('<h5 id="deep">')
    expect(html).toContain('href="#deep"')
    expect(html).toContain('<h6 id="deeper">')
    expect(html).toContain('href="#deeper"')
  })

  it('renders GFM tables and task lists', async () => {
    const html = await renderMarkdown(
      '- [x] shipped\n\n| Name | Value |\n| --- | --- |\n| one | two |'
    )

    expect(html).toContain('<input type="checkbox" checked="" disabled="">')
    expect(html).toContain('<table>')
    expect(html).toContain('<td>one</td>')
  })

  it('removes unsafe markup and attributes', async () => {
    const html = await renderMarkdown(
      [
        '<script>alert("xss")</script>',
        '',
        '[bad](javascript:alert(1))',
        '',
        '<img src="https://example.com/pic.png" alt="pic" onerror="alert(1)">'
      ].join('\n')
    )

    expect(html).not.toContain('<script')
    expect(html).not.toContain('alert("xss")')
    expect(html).not.toContain('javascript:')
    expect(html).not.toContain('onerror')
    expect(html).toContain(
      '<img src="https://example.com/pic.png" alt="pic" loading="lazy" decoding="async">'
    )
  })

  it('marks remote images for lazy loading', async () => {
    const html = await renderMarkdown(
      '![stadium](https://example.com/stadium.png)'
    )

    expect(html).toContain('loading="lazy"')
    expect(html).toContain('decoding="async"')
  })

  it('opens links safely in a new tab', async () => {
    const html = await renderMarkdown('[Example](https://example.com)')

    expect(html).toContain('href="https://example.com"')
    expect(html).toContain('target="_blank"')
    expect(html).toContain('rel="noopener noreferrer"')
  })

  it('rewrites exact text and url matches to local paths', async () => {
    await withRewriteRule(
      { text: 'vpn', url: 'https://example.net', path: '/vpn' },
      async () => {
        const html = await renderMarkdown('[vpn](https://example.net)')

        expect(html).toContain('href="/vpn"')
        expect(html).toContain('>vpn</a>')
        expect(html).not.toContain('https://example.net')
        expect(html).not.toContain('target="_blank"')
      }
    )
  })

  it('keeps the original link when only the text matches', async () => {
    await withRewriteRule(
      { text: 'vpn', url: 'https://example.net', path: '/vpn' },
      async () => {
        const html = await renderMarkdown('[vpn](https://otra.url)')

        expect(html).toContain('href="https://otra.url"')
        expect(html).toContain('target="_blank"')
        expect(html).not.toContain('href="/vpn"')
      }
    )
  })

  it('keeps the original link when only the url matches', async () => {
    await withRewriteRule(
      { text: 'vpn', url: 'https://example.net', path: '/vpn' },
      async () => {
        const html = await renderMarkdown('[VPN](https://example.net)')

        expect(html).toContain('href="https://example.net"')
        expect(html).toContain('target="_blank"')
        expect(html).not.toContain('href="/vpn"')
      }
    )
  })

  it('renders details and summary elements', async () => {
    const html = await renderMarkdown(
      '<details open><summary>Title</summary>Body text</details>'
    )

    expect(html).toContain('<details open="">')
    expect(html).toContain('<summary>Title</summary>')
    expect(html).toContain('Body text')
  })

  it('preserves details without open attribute', async () => {
    const html = await renderMarkdown(
      '<details><summary>Title</summary>Body</details>'
    )

    expect(html).toContain('<details>')
    expect(html).not.toContain('open')
  })

  it('keeps relative links in the same tab', async () => {
    const html = await renderMarkdown('[Guide](./guide)')

    expect(html).toContain('href="./guide"')
    expect(html).not.toContain('target="_blank"')
  })

  it('strips interactive raw HTML elements (forms, buttons)', async () => {
    const html = await renderMarkdown(
      '<form action="http://evil.com"><input type="text"><button>Submit</button></form>'
    )

    expect(html).not.toContain('<form')
    expect(html).not.toContain('<button')
  })

  it('forces rel="noopener noreferrer" on raw HTML external links', async () => {
    const html = await renderMarkdown(
      '<a href="HTTPS://evil.com" target="_blank" rel="opener">click</a>'
    )

    expect(html).toContain('rel="noopener noreferrer"')
    expect(html).not.toContain('rel="opener"')
  })

  it('generates Unicode-aware slugs for accented headings', async () => {
    const html = await renderMarkdown('## Información')

    expect(html).toContain('id="información"')
    expect(html).toContain('href="#información"')
  })

  it('uses rewrite rules from the Astro build environment', async () => {
    const rule = {
      text: 'VPN',
      url: 'https://example.com/vpn',
      path: '/vpn'
    }

    const html = await renderMarkdown('[VPN](https://example.com/vpn)', {
      runtimeEnv: {},
      buildEnv: {
        REMOTE_LINK_REWRITES: JSON.stringify([rule])
      }
    })

    expect(html).toContain('href="/vpn"')
    expect(html).not.toContain('target="_blank"')
  })

  it('opens mailto links in a new tab', async () => {
    const html = await renderMarkdown('[Email](mailto:hello@example.com)')

    expect(html).toContain('target="_blank"')
    expect(html).toContain('rel="noopener noreferrer"')
  })
})
