/**
 * Exact text + remote URL rewrites to local page paths.
 * Rules come from REMOTE_LINK_REWRITES, a JSON array of { text, url, path }.
 * Both `text` and `url` must match exactly (case-sensitive, no URL normalization).
 */

/**
 * Prefer a non-empty runtime/build value. Empty strings (common with Compose
 * `${VAR:-}` interpolation) should fall through to the next source.
 *
 * @param {...(string | undefined)} values
 * @returns {string | undefined}
 */
const firstConfiguredValue = (...values) => {
  for (const value of values) {
    if (value) {
      return value
    }
  }

  return undefined
}

/**
 * Resolve link rewrite rules from the server environment.
 * Runtime values override build-time values. An unset variable means no rewrites.
 *
 * @param {{
 *   runtimeEnv?: Record<string, string | undefined>,
 *   buildEnv?: Record<string, string | undefined>
 * }} [options]
 * @returns {Array<{ text: string, url: string, path: string }>}
 */
export const resolveRemoteLinkRewrites = ({
  runtimeEnv = process.env,
  buildEnv = import.meta.env
} = {}) => {
  const rewritesJson =
    firstConfiguredValue(
      runtimeEnv?.REMOTE_LINK_REWRITES,
      buildEnv?.REMOTE_LINK_REWRITES
    ) || '[]'
  let rewrites

  try {
    rewrites = JSON.parse(rewritesJson)
  } catch (error) {
    throw new Error('REMOTE_LINK_REWRITES must contain valid JSON.', {
      cause: error
    })
  }

  if (!Array.isArray(rewrites)) {
    throw new Error('REMOTE_LINK_REWRITES must be a JSON array.')
  }

  const seen = new Set()

  return rewrites.map((entry, index) => {
    if (
      entry === null ||
      typeof entry !== 'object' ||
      Array.isArray(entry) ||
      typeof entry.text !== 'string' ||
      entry.text.trim() === '' ||
      typeof entry.url !== 'string' ||
      entry.url.trim() === '' ||
      typeof entry.path !== 'string' ||
      !entry.path.startsWith('/') ||
      entry.path.startsWith('//')
    ) {
      throw new Error(
        `Invalid REMOTE_LINK_REWRITES entry at index ${index}: text, url, and a local path are required.`
      )
    }

    const key = `${entry.text}\0${entry.url}`

    if (seen.has(key)) {
      throw new Error(
        `Duplicate rewrite in REMOTE_LINK_REWRITES: ${entry.text} ${entry.url}`
      )
    }

    seen.add(key)

    return {
      text: entry.text,
      url: entry.url,
      path: entry.path
    }
  })
}

/**
 * Resolve a Markdown link href against the exact text+url rewrite map.
 *
 * @param {string} text
 * @param {string} href
 * @param {ReadonlyArray<{ text: string, url: string, path: string }>} [rules]
 * @returns {string}
 */
export const resolveRemoteLinkHref = (text, href, rules) => {
  const active = rules ?? resolveRemoteLinkRewrites()
  const match = active.find((rule) => rule.text === text && rule.url === href)

  return match ? match.path : href
}
