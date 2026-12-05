import DOMPurify from 'isomorphic-dompurify'
import {
  defineHastPlugin,
  type HastPluginDefinition,
  markdownToHtml,
  type MarkdownToHtmlResult
} from 'satteri'

export interface ExtractOptions {
  fromMarker?: string
  toMarker?: string
}

/**
 * Slice a Markdown string between two heading/line markers.
 *
 * - Returns the full string when no markers are configured.
 * - Throws when a configured marker is not found.
 * - Throws when the end marker appears before the start marker.
 * - Normalises CRLF to LF before scanning.
 * - Matches markers after trimming surrounding whitespace.
 */
export const extractMarkdownSection = (
  md: string,
  { fromMarker, toMarker }: ExtractOptions = {}
): string => {
  const normalised = md.replace(/\r\n/g, '\n')

  if (!fromMarker && !toMarker) return normalised

  const lines = normalised.split('\n')

  let startIndex = 0
  if (fromMarker) {
    const idx = lines.findIndex((line) => line.trim() === fromMarker.trim())
    if (idx === -1) throw new Error(`Start marker not found: ${fromMarker}`)
    startIndex = idx
  }

  let endIndex = lines.length
  if (toMarker) {
    // Confirm the marker exists anywhere first to distinguish "not found" from
    // "found but before the start marker".
    const anyIdx = lines.findIndex((line) => line.trim() === toMarker.trim())
    if (anyIdx === -1) throw new Error(`End marker not found: ${toMarker}`)

    const afterStart = lines.findIndex(
      (line, i) => i > startIndex && line.trim() === toMarker.trim()
    )
    if (afterStart === -1)
      throw new Error('End marker occurs before start marker.')
    endIndex = afterStart
  }

  return lines.slice(startIndex, endIndex).join('\n')
}

// ---------------------------------------------------------------------------
// Satteri HAST plugins
// ---------------------------------------------------------------------------

/**
 * Demote H1 to H2, add a unique slug id, and prepend an anchor link to every
 * heading. Anchors use same-tab navigation (no target="_blank").
 */
const makeHeadingPlugin = (
  slugCounters: Map<string, number>
): HastPluginDefinition =>
  defineHastPlugin({
    name: 'heading-anchors',
    element: {
      filter: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'],
      visit(node, ctx) {
        const text = ctx.textContent(node)
        const id = slugify(text, slugCounters)
        const level = parseInt(node.tagName[1], 10)
        const newLevel = level === 1 ? 2 : level

        ctx.setField(node, 'tagName', `h${newLevel}`)
        ctx.setProperty(node, 'id', id)
        ctx.prependChild(node, {
          type: 'element',
          tagName: 'a',
          properties: {
            href: `#${id}`,
            className: ['heading-anchor'],
            ariaLabel: 'Enlace a esta sección'
          },
          children: [{ type: 'text', value: '#' }]
        })
      }
    }
  })

/**
 * Open external links in a new tab; rewrite exact text+url pairs to local
 * paths (same-tab). Fragment links (#...) are left unchanged.
 */
const makeLinkPlugin = (rewrites: RewriteRule[]): HastPluginDefinition =>
  defineHastPlugin({
    name: 'links',
    element: {
      filter: ['a'],
      visit(node, ctx) {
        const href = (node.properties?.href as string | undefined) ?? ''

        // Fragment and local links: leave as-is.
        if (href.startsWith('#') || href.startsWith('/')) return

        // Check for a configured rewrite rule (exact text + url match).
        const text = ctx.textContent(node)
        const rule = rewrites.find((r) => r.text === text && r.url === href)
        if (rule) {
          ctx.setProperty(node, 'href', rule.path)
          return
        }

        // External link: open safely in a new tab.
        ctx.setProperty(node, 'target', '_blank')
        ctx.setProperty(node, 'rel', 'noopener noreferrer')
      }
    }
  })

/**
 * Mark all markdown-sourced images for lazy loading.
 * Inline HTML images are covered by the DOMPurify afterSanitizeAttributes hook.
 */
const imgPlugin: HastPluginDefinition = defineHastPlugin({
  name: 'images',
  element: {
    filter: ['img'],
    visit(node, ctx) {
      ctx.setProperty(node, 'loading', 'lazy')
      ctx.setProperty(node, 'decoding', 'async')
    }
  }
})

// ---------------------------------------------------------------------------
// Public render function
// ---------------------------------------------------------------------------

/**
 * Render a Markdown string to sanitised HTML using satteri.
 *
 * Rules applied:
 * - H1 headings are demoted to H2 (remote content is subordinate).
 * - Every heading receives a unique anchor link (same-tab navigation).
 * - External links open in a new tab with rel="noopener noreferrer".
 * - Exact text+url pairs matching REMOTE_LINK_REWRITES are rewritten to local paths.
 * - Images are marked for lazy decoding (both Markdown and inline HTML).
 * - Unsafe markup and attributes (scripts, javascript: hrefs, event handlers)
 *   are stripped by DOMPurify.
 * - GFM tables and task lists are enabled.
 * - details/summary elements are allowed through.
 */
export const renderMarkdown = async (markdown: string): Promise<string> => {
  const slugCounters = new Map<string, number>()
  const rewrites = loadLinkRewrites()

  const { html: raw } = markdownToHtml(markdown, {
    hastPlugins: [
      makeHeadingPlugin(slugCounters),
      makeLinkPlugin(rewrites),
      imgPlugin
    ]
  }) as MarkdownToHtmlResult

  // Apply DOMPurify after satteri to strip any unsafe raw HTML in the source.
  // The afterSanitizeAttributes hook adds loading/decoding to inline <img> tags
  // that weren't processed by the satteri img plugin.
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'IMG') {
      node.setAttribute('loading', 'lazy')
      node.setAttribute('decoding', 'async')
    }
  })

  const clean = DOMPurify.sanitize(raw, {
    ADD_TAGS: ['details', 'summary'],
    ADD_ATTR: ['open', 'loading', 'decoding', 'target', 'rel', 'aria-label'],
    FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover'],
    ALLOW_DATA_ATTR: false
  })

  DOMPurify.removeHook('afterSanitizeAttributes')

  return clean
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

const slugify = (text: string, counters: Map<string, number>): string => {
  const base = text
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')

  const count = counters.get(base) ?? 0
  counters.set(base, count + 1)
  return count === 0 ? base : `${base}-${count}`
}

interface RewriteRule {
  text: string
  url: string
  path: string
}

const loadLinkRewrites = (): RewriteRule[] => {
  const raw =
    (typeof process !== 'undefined' && process.env?.REMOTE_LINK_REWRITES) || ''
  if (!raw) return []
  try {
    return JSON.parse(raw) as RewriteRule[]
  } catch {
    return []
  }
}
