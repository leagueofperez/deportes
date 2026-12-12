import { resolveRemoteLinkRewrites } from '@lib/remote-link-rewrites.js'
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
  afterMarker?: string
  matchMode?: 'line' | 'contains'
}

/**
 * Slice a Markdown string between two markers, with an optional inner offset.
 *
 * - Returns the full string when no markers are configured.
 * - Throws when a configured marker is not found.
 * - Throws when the end marker appears before the start marker.
 * - Throws when afterMarker is set but not found within the extracted slice.
 * - Normalises CRLF to LF before scanning.
 * - matchMode 'line' (default): the full trimmed line must equal the trimmed
 *   marker — matches headings and other whole-line delimiters.
 * - matchMode 'contains': the marker is treated as a plain substring; the
 *   first line that contains it (after trimming both sides) is used — matches
 *   arbitrary strings that may appear inside a line.
 * - afterMarker: once the from/to slice is resolved, discards everything up to
 *   and including the first line that matches it. Use this to skip a known
 *   sub-section or divider (e.g. '***') inside a section whose boundaries are
 *   already fixed by fromMarker/toMarker.
 * - When only toMarker is set, index 0 is a valid end boundary.
 */
export const extractMarkdownSection = (
  md: string,
  { fromMarker, toMarker, afterMarker, matchMode = 'line' }: ExtractOptions = {}
): string => {
  const normalised = md.replace(/\r\n/g, '\n')

  if (!fromMarker && !toMarker && !afterMarker) return normalised

  const lines = normalised.split('\n')

  const matches = (line: string, marker: string): boolean =>
    matchMode === 'contains'
      ? line.trim().includes(marker.trim())
      : line.trim() === marker.trim()

  let startIndex = 0
  if (fromMarker) {
    const idx = lines.findIndex((line) => matches(line, fromMarker))
    if (idx === -1) throw new Error(`Start marker not found: ${fromMarker}`)
    startIndex = idx
  }

  let endIndex = lines.length
  if (toMarker) {
    // Confirm the marker exists anywhere first to distinguish "not found" from
    // "found but before the start marker".
    const anyIdx = lines.findIndex((line) => matches(line, toMarker))
    if (anyIdx === -1) throw new Error(`End marker not found: ${toMarker}`)

    // When fromMarker is set, the end must come after the start.
    // When only toMarker is set, index 0 is a valid end boundary (startIndex is 0
    // and we must use >= rather than > to allow the first line as a boundary).
    const searchPredicate = fromMarker
      ? (line: string, i: number) => i > startIndex && matches(line, toMarker)
      : (line: string, i: number) => i >= startIndex && matches(line, toMarker)

    const afterStart = lines.findIndex(searchPredicate)
    if (afterStart === -1)
      throw new Error('End marker occurs before start marker.')
    endIndex = afterStart
  }

  const slice = lines.slice(startIndex, endIndex)

  if (afterMarker) {
    const idx = slice.findIndex((line) => matches(line, afterMarker))
    if (idx === -1)
      throw new Error(`After marker not found within section: ${afterMarker}`)
    return slice.slice(idx + 1).join('\n')
  }

  return slice.join('\n')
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
          children: [
            {
              type: 'element',
              tagName: 'svg',
              properties: {
                xmlns: 'http://www.w3.org/2000/svg',
                width: '16',
                height: '16',
                viewBox: '0 0 16 16',
                className: ['heading-anchor-icon'],
                ariaHidden: 'true'
              },
              children: [
                {
                  type: 'element',
                  tagName: 'path',
                  properties: {
                    d: 'm7.775 3.275 1.25-1.25a3.5 3.5 0 1 1 4.95 4.95l-2.5 2.5a3.5 3.5 0 0 1-4.95 0 .751.751 0 0 1 .018-1.042.751.751 0 0 1 1.042-.018 1.998 1.998 0 0 0 2.83 0l2.5-2.5a2.002 2.002 0 0 0-2.83-2.83l-1.25 1.25a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042Zm-4.69 9.64a1.998 1.998 0 0 0 2.83 0l1.25-1.25a.751.751 0 0 1 1.042.018.751.751 0 0 1 .018 1.042l-1.25 1.25a3.5 3.5 0 1 1-4.95-4.95l2.5-2.5a3.5 3.5 0 0 1 4.95 0 .751.751 0 0 1-.018 1.042.751.751 0 0 1-1.042.018 1.998 1.998 0 0 0-2.83 0l-2.5 2.5a1.998 1.998 0 0 0 0 2.83Z'
                  },
                  children: []
                }
              ]
            }
          ]
        })
      }
    }
  })

/**
 * Open external HTTP(S)/mailto links in a new tab; rewrite exact text+url pairs
 * to local paths (same-tab). Fragment and relative-path links stay in the tab.
 */
const makeLinkPlugin = (
  rewrites: ReturnType<typeof resolveRemoteLinkRewrites>
): HastPluginDefinition =>
  defineHastPlugin({
    name: 'links',
    element: {
      filter: ['a'],
      visit(node, ctx) {
        const href = (node.properties?.href as string | undefined) ?? ''

        if (!/^(?:https?:|mailto:)/i.test(href)) return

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
 * Allowed HTML tags for DOMPurify — explicit allowlist so raw HTML in
 * remote sources cannot introduce forms, scripts, or interactive controls.
 */
const ALLOWED_TAGS = [
  'p',
  'a',
  'b',
  'strong',
  'em',
  'i',
  's',
  'del',
  'ul',
  'ol',
  'li',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'blockquote',
  'code',
  'pre',
  'kbd',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'img',
  'hr',
  'br',
  'details',
  'summary',
  'input', // task-list checkboxes (type=checkbox, disabled)
  'svg',
  'path'
]

const ALLOWED_ATTR = [
  'href',
  'src',
  'alt',
  'id',
  'class',
  'aria-label',
  'aria-hidden',
  'name',
  'title',
  'width',
  'height',
  'loading',
  'decoding',
  'target',
  'rel',
  'open',
  'type',
  'checked',
  'disabled', // task-list checkboxes
  'xmlns',
  'viewBox',
  'd'
]

/**
 * Render a Markdown string to sanitised HTML using satteri.
 *
 * Rules applied:
 * - H1 headings are demoted to H2 (remote content is subordinate).
 * - Every heading receives a unique anchor link (same-tab navigation).
 * - External HTTP(S)/mailto links open in a new tab (rel="noopener noreferrer").
 * - Fragment, root-relative, and relative-path links stay in the same tab.
 * - Exact text+url pairs matching REMOTE_LINK_REWRITES are rewritten to local paths.
 * - Images are marked for lazy decoding (both Markdown and inline HTML).
 * - Sanitisation uses an explicit ALLOWED_TAGS/ALLOWED_ATTR allowlist so
 *   raw HTML in sources cannot introduce forms, controls, or styling.
 * - A DOMPurify afterSanitizeAttributes hook forces rel="noopener noreferrer"
 *   on any external anchor that survived sanitisation (covers raw HTML links).
 * - GFM tables and task lists are enabled.
 * - details/summary elements are allowed through.
 */
export const renderMarkdown = async (
  markdown: string,
  rewriteEnvironment?: Parameters<typeof resolveRemoteLinkRewrites>[0]
): Promise<string> => {
  const slugCounters = new Map<string, number>()
  const rewrites = resolveRemoteLinkRewrites(rewriteEnvironment)

  const { html: raw } = markdownToHtml(markdown, {
    hastPlugins: [
      makeHeadingPlugin(slugCounters),
      makeLinkPlugin(rewrites),
      imgPlugin
    ]
  }) as MarkdownToHtmlResult

  // Apply DOMPurify after satteri.
  // - Explicit allowlist prevents forms/controls from raw HTML sources.
  // - afterSanitizeAttributes hooks enforce lazy loading on all images and
  //   rel="noopener noreferrer" on all external anchors (including raw HTML
  //   links that satteri kept opaque and the HAST link plugin never saw).
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'IMG') {
      node.setAttribute('loading', 'lazy')
      node.setAttribute('decoding', 'async')
    }
    if (node.tagName === 'A') {
      const href = node.getAttribute('href') ?? ''
      const opensNewTab =
        node.getAttribute('target')?.toLowerCase() === '_blank'
      const isExternal = /^(?:https?:|mailto:)/i.test(href)
      if (isExternal) {
        node.setAttribute('target', '_blank')
      }
      if (isExternal || opensNewTab) {
        node.setAttribute('rel', 'noopener noreferrer')
      }
    }
  })

  const clean = DOMPurify.sanitize(raw, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOW_DATA_ATTR: false
  })

  DOMPurify.removeHook('afterSanitizeAttributes')

  return clean
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Generate a URL-safe slug from heading text while preserving Unicode letters.
 */
const slugify = (text: string, counters: Map<string, number>): string => {
  const base = text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '') // keep Unicode letters, numbers, spaces, hyphens
    .trim()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')

  const count = counters.get(base) ?? 0
  counters.set(base, count + 1)
  return count === 0 ? base : `${base}-${count}`
}
