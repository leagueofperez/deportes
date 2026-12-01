import { resolveRemoteLinkHref } from '@lib/remote-link-rewrites.js'
import { marked, Renderer } from 'marked'
import { gfmHeadingId } from 'marked-gfm-heading-id'
import sanitizeHtml from 'sanitize-html'

// Registrar extensión de headings
const headingIds = gfmHeadingId()
marked.use(headingIds)

const renderHeadingWithId = headingIds.renderer.heading
const renderDefaultLink = Renderer.prototype.link

// Los encabezados remotos son secciones bajo el H1 fijo de la página y
// enlazan a su propia sección. Enlaces remotos solo se reescriben a rutas
// locales cuando texto + URL coinciden exactamente con el mapa.
marked.use({
  renderer: {
    heading(token) {
      const html = renderHeadingWithId.call(this, token)
      const match = /^<h\d id="([^"]+)">([\s\S]*)<\/h\d>\n$/.exec(html)

      if (!match) {
        return html
      }

      const [, id, content] = match
      const level = token.depth === 1 ? 2 : token.depth
      const anchor = `<a class="heading-anchor" href="#${id}" aria-label="Enlace a esta sección">#</a>`

      return `<h${level} id="${id}">${anchor}${content}</h${level}>\n`
    },
    link(token) {
      const href = resolveRemoteLinkHref(token.text, token.href ?? '')

      return renderDefaultLink.call(this, { ...token, href })
    }
  }
})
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
    a: ['href', 'name', 'target', 'rel', 'class', 'aria-label'],
    img: ['src', 'alt', 'title', 'width', 'height', 'loading', 'decoding'],
    input: ['type', 'checked', 'disabled'],
    h1: ['id'],
    h2: ['id'],
    h3: ['id'],
    h4: ['id'],
    h5: ['id'],
    h6: ['id']
  },
  allowedSchemes: ['http', 'https', 'mailto'],
  transformTags: {
    a: (tagName, attribs) =>
      /^(?:https?:|mailto:)/i.test(attribs.href ?? '')
        ? {
            tagName,
            attribs: {
              ...attribs,
              target: '_blank',
              rel: 'noopener noreferrer'
            }
          }
        : { tagName, attribs },
    img: (tagName, attribs) => ({
      tagName,
      attribs: {
        ...attribs,
        loading: 'lazy',
        decoding: 'async'
      }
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

  return sanitizeHtml(html, SANITIZE_OPTIONS)
}
