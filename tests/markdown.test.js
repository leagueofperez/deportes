import { describe, expect, it } from 'vitest'

import { extractMarkdownSection, renderMarkdown } from '../src/lib/markdown.js'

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
})

describe('renderMarkdown', () => {
  it('renders remote H1 headings as subordinate H2 sections', async () => {
    const html = await renderMarkdown('# Remote heading')

    expect(html).toContain('<h2>Remote heading</h2>')
    expect(html).not.toContain('<h1>')
  })

  it('renders GFM tables and task lists', async () => {
    const html = await renderMarkdown(
      '- [x] shipped\n\n| Name | Value |\n| --- | --- |\n| one | two |'
    )

    expect(html).toContain('<input checked disabled type="checkbox" />')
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
      '<img src="https://example.com/pic.png" alt="pic" />'
    )
  })

  it('opens links safely in a new tab', async () => {
    const html = await renderMarkdown('[Example](https://example.com)')

    expect(html).toContain('href="https://example.com"')
    expect(html).toContain('target="_blank"')
    expect(html).toContain('rel="noopener noreferrer"')
  })
})
