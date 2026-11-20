import { marked } from 'marked'
import sanitizeHtml from 'sanitize-html'

const ALLOWED_TAGS = sanitizeHtml.defaults.allowedTags.concat([
  'img',
  'h1',
  'h2',
  'h3',
  'h4',
  'del',
  'input'
])

const SANITIZE_OPTIONS = {
  allowedTags: ALLOWED_TAGS,
  allowedAttributes: {
    a: ['href', 'name', 'target', 'rel'],
    img: ['src', 'alt', 'title', 'width', 'height'],
    input: ['type', 'checked', 'disabled']
  },
  allowedSchemes: ['http', 'https', 'mailto'],
  transformTags: {
    a: sanitizeHtml.simpleTransform('a', {
      target: '_blank',
      rel: 'noopener noreferrer'
    })
  }
}

/**
 * Select an exact-line section from Markdown source.
 * The start marker line is included; the end marker line is excluded.
 *
 * @param {string} source
 * @param {{ fromMarker?: string, toMarker?: string }} [options]
 * @returns {string}
 */
export const extractMarkdownSection = (
  source,
  { fromMarker, toMarker } = {}
) => {
  if (!fromMarker && !toMarker) {
    return source
  }

  const lines = source.split(/\r?\n/)
  const matches = (line, marker) => line.trim() === marker.trim()
  const fromIndex = fromMarker
    ? lines.findIndex((line) => matches(line, fromMarker))
    : 0

  if (fromMarker && fromIndex === -1) {
    throw new Error(`Start marker not found: ${fromMarker}`)
  }

  if (!toMarker) {
    return lines.slice(fromIndex).join('\n')
  }

  const relativeToIndex = lines
    .slice(fromIndex)
    .findIndex((line) => matches(line, toMarker))

  if (relativeToIndex !== -1) {
    return lines.slice(fromIndex, fromIndex + relativeToIndex).join('\n')
  }

  const anyToIndex = lines.findIndex((line) => matches(line, toMarker))

  if (anyToIndex !== -1) {
    throw new Error('End marker occurs before start marker.')
  }

  throw new Error(`End marker not found: ${toMarker}`)
}

/**
 * Render Markdown to sanitized HTML.
 *
 * @param {string} markdown
 * @returns {Promise<string>}
 */
export const renderMarkdown = async (markdown) => {
  const html = await marked.parse(markdown, {
    gfm: true,
    breaks: false
  })

  const sanitizedHtml = sanitizeHtml(html, SANITIZE_OPTIONS)

  // Remote Markdown headings are sections beneath the fixed page-level H1.
  return sanitizedHtml.replaceAll('<h1>', '<h2>').replaceAll('</h1>', '</h2>')
}
