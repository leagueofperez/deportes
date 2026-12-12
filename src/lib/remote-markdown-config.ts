import type { RemoteMarkdownConfig, RemoteSourceConfig } from '@app-types/types'

const SOURCE_ID_RE = /^[a-zA-Z][a-zA-Z0-9_]*$/

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

const parseSourcesJson = (raw: string): Map<string, RemoteSourceConfig> => {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch (cause) {
    throw new Error('REMOTE_SOURCES must contain valid JSON.', { cause })
  }

  if (!isRecord(parsed)) {
    throw new Error('REMOTE_SOURCES must be a JSON object.')
  }

  const sources = new Map<string, RemoteSourceConfig>()
  for (const [source, config] of Object.entries(parsed)) {
    if (!SOURCE_ID_RE.test(source)) {
      throw new Error(
        'Remote Markdown source identifiers must begin with a letter and contain only letters, numbers, or underscores.'
      )
    }

    const key = source.toLowerCase()
    if (sources.has(key)) {
      throw new Error(`Duplicate source in REMOTE_SOURCES: ${source}`)
    }

    if (
      !isRecord(config) ||
      typeof config.url !== 'string' ||
      config.url.trim() === '' ||
      (config.start !== undefined && typeof config.start !== 'string') ||
      (config.end !== undefined && typeof config.end !== 'string') ||
      (config.after !== undefined && typeof config.after !== 'string') ||
      (config.matchMode !== undefined &&
        config.matchMode !== 'line' &&
        config.matchMode !== 'contains') ||
      (config.timeoutMs !== undefined &&
        typeof config.timeoutMs !== 'string' &&
        typeof config.timeoutMs !== 'number')
    ) {
      throw new Error(
        `Invalid REMOTE_SOURCES entry for source "${source}": url must be non-empty and optional fields must be valid.`
      )
    }

    sources.set(key, {
      url: config.url,
      timeoutMs: config.timeoutMs,
      start: config.start,
      end: config.end,
      after: config.after,
      matchMode: config.matchMode as 'line' | 'contains' | undefined
    })
  }

  return sources
}

/**
 * Resolve the fetch configuration for a named source in REMOTE_SOURCES.
 * Runtime values override build-time values; empty strings are treated as
 * unset so Docker Compose `${VAR:-}` interpolation falls through.
 */
export const resolveRemoteMarkdownConfig = (
  source: string,
  {
    runtimeEnv = process.env as Record<string, string | undefined>,
    buildEnv = {} as Record<string, string | undefined>
  }: {
    runtimeEnv?: Record<string, string | undefined>
    buildEnv?: Record<string, string | undefined>
  } = {}
): RemoteMarkdownConfig => {
  if (typeof source !== 'string' || !SOURCE_ID_RE.test(source)) {
    throw new Error(
      'Remote Markdown source identifiers must begin with a letter and contain only letters, numbers, or underscores.'
    )
  }

  const rawSources = runtimeEnv?.REMOTE_SOURCES || buildEnv?.REMOTE_SOURCES
  if (!rawSources) {
    return {
      url: undefined,
      timeoutMs: undefined,
      fromMarker: undefined,
      toMarker: undefined,
      afterMarker: undefined,
      matchMode: undefined
    }
  }

  const entry = parseSourcesJson(rawSources).get(source.toLowerCase())
  return {
    url: entry?.url,
    timeoutMs: entry?.timeoutMs,
    fromMarker: entry?.start,
    toMarker: entry?.end,
    afterMarker: entry?.after,
    matchMode: entry?.matchMode
  }
}
