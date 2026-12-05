import type { RemoteMarkdownConfig, RemoteSourceConfig } from '@app-types/types'

const SOURCE_ID_RE = /^[a-zA-Z][a-zA-Z0-9_]*$/

/**
 * Prefer a non-empty value from the provided list, allowing Compose
 * `${VAR:-}` interpolation to fall through to the next source.
 */
const firstConfiguredValue = (
  ...values: (string | undefined)[]
): string | undefined => {
  for (const value of values) {
    if (value) return value
  }
  return undefined
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

/**
 * Parse the keyed REMOTE_SOURCES object. Legacy REMOTE_MARKDOWN_SOURCES arrays
 * are normalized into the same map while deployments transition.
 */
const parseSourcesJson = (
  raw: string,
  variableName: string
): Map<string, RemoteSourceConfig> => {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch (cause) {
    throw new Error(`${variableName} must contain valid JSON.`, {
      cause
    })
  }

  const sources = new Map<string, RemoteSourceConfig>()
  const addSource = (
    source: string,
    config: unknown,
    markers: { start?: unknown; end?: unknown; timeoutMs?: unknown }
  ): void => {
    if (!SOURCE_ID_RE.test(source)) {
      throw new Error(
        'Remote Markdown source identifiers must begin with a letter and contain only letters, numbers, or underscores.'
      )
    }

    const key = source.toLowerCase()
    if (sources.has(key)) {
      throw new Error(`Duplicate source in ${variableName}: ${source}`)
    }

    if (
      !isRecord(config) ||
      typeof config.url !== 'string' ||
      config.url.trim() === '' ||
      (markers.start !== undefined && typeof markers.start !== 'string') ||
      (markers.end !== undefined && typeof markers.end !== 'string') ||
      (markers.timeoutMs !== undefined &&
        typeof markers.timeoutMs !== 'string' &&
        typeof markers.timeoutMs !== 'number')
    ) {
      throw new Error(
        `Invalid ${variableName} entry for source "${source}": url must be non-empty and optional fields must be valid.`
      )
    }

    sources.set(key, {
      url: config.url,
      timeoutMs: markers.timeoutMs,
      start: markers.start,
      end: markers.end
    })
  }

  if (variableName === 'REMOTE_MARKDOWN_SOURCES') {
    if (!Array.isArray(parsed)) {
      throw new Error('REMOTE_MARKDOWN_SOURCES must be a JSON array.')
    }

    for (const [index, rawEntry] of parsed.entries()) {
      if (!isRecord(rawEntry) || typeof rawEntry.source !== 'string') {
        throw new Error(
          `Invalid ${variableName} entry at index ${index}: source is required.`
        )
      }

      addSource(rawEntry.source, rawEntry, {
        start: rawEntry.start ?? rawEntry.from ?? rawEntry.fromMarker,
        end: rawEntry.end ?? rawEntry.to ?? rawEntry.toMarker,
        timeoutMs: rawEntry.timeoutMs
      })
    }
    return sources
  }

  if (!isRecord(parsed)) {
    throw new Error('REMOTE_SOURCES must be a JSON object.')
  }

  for (const [source, config] of Object.entries(parsed)) {
    if (!isRecord(config)) {
      throw new Error(
        `Invalid ${variableName} entry for source "${source}": expected an object.`
      )
    }
    addSource(source, config, {
      start: config.start,
      end: config.end,
      timeoutMs: config.timeoutMs
    })
  }

  return sources
}

/**
 * Resolve the fetch configuration for a named remote Markdown source.
 *
 * Sources are looked up in REMOTE_SOURCES (a map of source identifiers to
 * configuration objects). Legacy REMOTE_MARKDOWN_SOURCES arrays remain
 * supported. Without a source identifier, falls back to the single-source
 * environment variables (REMOTE_MARKDOWN_URL, REMOTE_MARKDOWN_FROM,
 * REMOTE_MARKDOWN_TO, REMOTE_MARKDOWN_TIMEOUT_MS).
 *
 * Runtime values override build-time values; empty strings are treated as
 * unset so Docker Compose `${VAR:-}` interpolation falls through.
 */
export const resolveRemoteMarkdownConfig = (
  source?: string | null,
  {
    runtimeEnv = process.env as Record<string, string | undefined>,
    buildEnv = {} as Record<string, string | undefined>
  }: {
    runtimeEnv?: Record<string, string | undefined>
    buildEnv?: Record<string, string | undefined>
  } = {}
): RemoteMarkdownConfig => {
  if (source !== undefined) {
    if (typeof source !== 'string' || !SOURCE_ID_RE.test(source)) {
      throw new Error(
        'Remote Markdown source identifiers must begin with a letter and contain only letters, numbers, or underscores.'
      )
    }

    const candidates = [
      { value: runtimeEnv?.REMOTE_SOURCES, name: 'REMOTE_SOURCES' },
      {
        value: runtimeEnv?.REMOTE_MARKDOWN_SOURCES,
        name: 'REMOTE_MARKDOWN_SOURCES'
      },
      { value: buildEnv?.REMOTE_SOURCES, name: 'REMOTE_SOURCES' },
      {
        value: buildEnv?.REMOTE_MARKDOWN_SOURCES,
        name: 'REMOTE_MARKDOWN_SOURCES'
      }
    ]

    for (const candidate of candidates) {
      if (!candidate.value) continue

      const entry = parseSourcesJson(candidate.value, candidate.name).get(
        source.toLowerCase()
      )
      return {
        url: entry?.url,
        timeoutMs: entry?.timeoutMs,
        fromMarker: entry?.start,
        toMarker: entry?.end
      }
    }

    return {
      url: undefined,
      timeoutMs: undefined,
      fromMarker: undefined,
      toMarker: undefined
    }
  }

  // Legacy single-source fallback.
  const url = firstConfiguredValue(
    runtimeEnv?.REMOTE_MARKDOWN_URL,
    buildEnv?.REMOTE_MARKDOWN_URL
  )
  const timeoutMs = firstConfiguredValue(
    runtimeEnv?.REMOTE_MARKDOWN_TIMEOUT_MS,
    buildEnv?.REMOTE_MARKDOWN_TIMEOUT_MS
  )
  const fromMarker = firstConfiguredValue(
    runtimeEnv?.REMOTE_MARKDOWN_FROM,
    buildEnv?.REMOTE_MARKDOWN_FROM
  )
  const toMarker = firstConfiguredValue(
    runtimeEnv?.REMOTE_MARKDOWN_TO,
    buildEnv?.REMOTE_MARKDOWN_TO
  )

  return { url, timeoutMs, fromMarker, toMarker }
}
