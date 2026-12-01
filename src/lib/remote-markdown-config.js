const SOURCE_IDENTIFIER_PATTERN = /^[A-Za-z][A-Za-z0-9_]*$/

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
 * Resolve the server-side environment values for a remote Markdown source.
 *
 * @param {string} [source]
 * @param {{
 *   runtimeEnv?: Record<string, string | undefined>,
 *   buildEnv?: Record<string, string | undefined>
 * }} [options]
 * @returns {{
 *   url: string | undefined,
 *   timeoutMs: number | string | undefined,
 *   fromMarker: string | undefined,
 *   toMarker: string | undefined
 * }}
 */
export const resolveRemoteMarkdownConfig = (
  source,
  { runtimeEnv = {}, buildEnv = {} } = {}
) => {
  if (source !== undefined) {
    if (typeof source !== 'string' || !SOURCE_IDENTIFIER_PATTERN.test(source)) {
      throw new Error(
        'Remote Markdown source identifiers must begin with a letter and contain only letters, numbers, or underscores.'
      )
    }

    const sourcesJson =
      firstConfiguredValue(
        runtimeEnv.REMOTE_MARKDOWN_SOURCES,
        buildEnv.REMOTE_MARKDOWN_SOURCES
      ) || '[]'
    let sources

    try {
      sources = JSON.parse(sourcesJson)
    } catch (error) {
      throw new Error('REMOTE_MARKDOWN_SOURCES must contain valid JSON.', {
        cause: error
      })
    }

    if (!Array.isArray(sources)) {
      throw new Error('REMOTE_MARKDOWN_SOURCES must be a JSON array.')
    }

    const configuredSources = new Map()

    for (const [index, entry] of sources.entries()) {
      if (
        entry === null ||
        typeof entry !== 'object' ||
        Array.isArray(entry) ||
        typeof entry.source !== 'string' ||
        !SOURCE_IDENTIFIER_PATTERN.test(entry.source) ||
        typeof entry.url !== 'string' ||
        entry.url.trim() === ''
      ) {
        throw new Error(
          `Invalid REMOTE_MARKDOWN_SOURCES entry at index ${index}: source and non-empty url are required.`
        )
      }

      const sourceKey = entry.source.toUpperCase()

      if (configuredSources.has(sourceKey)) {
        throw new Error(
          `Duplicate source in REMOTE_MARKDOWN_SOURCES: ${entry.source}`
        )
      }

      if (
        (entry.timeoutMs !== undefined &&
          typeof entry.timeoutMs !== 'number' &&
          typeof entry.timeoutMs !== 'string') ||
        (entry.from !== undefined && typeof entry.from !== 'string') ||
        (entry.to !== undefined && typeof entry.to !== 'string') ||
        (entry.fromMarker !== undefined &&
          typeof entry.fromMarker !== 'string') ||
        (entry.toMarker !== undefined && typeof entry.toMarker !== 'string')
      ) {
        throw new Error(
          `Invalid REMOTE_MARKDOWN_SOURCES entry at index ${index}: timeoutMs must be a string or number and markers must be strings.`
        )
      }

      configuredSources.set(sourceKey, {
        url: entry.url,
        timeoutMs: entry.timeoutMs,
        fromMarker: entry.from ?? entry.fromMarker,
        toMarker: entry.to ?? entry.toMarker
      })
    }

    return (
      configuredSources.get(source.toUpperCase()) ?? {
        url: undefined,
        timeoutMs: undefined,
        fromMarker: undefined,
        toMarker: undefined
      }
    )
  }

  const getLegacyValue = (name) => {
    const key = `REMOTE_MARKDOWN_${name}`
    return firstConfiguredValue(runtimeEnv[key], buildEnv[key])
  }

  return {
    url: getLegacyValue('URL'),
    timeoutMs: getLegacyValue('TIMEOUT_MS'),
    fromMarker: getLegacyValue('FROM'),
    toMarker: getLegacyValue('TO')
  }
}
