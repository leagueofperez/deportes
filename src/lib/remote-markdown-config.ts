import type {
  RemoteMarkdownConfig,
  RemoteMarkdownSourceEntry
} from '@app-types/types'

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

/**
 * Parse and validate the REMOTE_MARKDOWN_SOURCES JSON array.
 * Throws on malformed JSON or duplicate source identifiers.
 */
const parseSourcesJson = (raw: string): RemoteMarkdownSourceEntry[] => {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch (cause) {
    throw new Error('REMOTE_MARKDOWN_SOURCES must contain valid JSON.', {
      cause
    })
  }

  if (!Array.isArray(parsed)) {
    throw new Error('REMOTE_MARKDOWN_SOURCES must be a JSON array.')
  }

  const seen = new Set<string>()
  for (const entry of parsed as RemoteMarkdownSourceEntry[]) {
    const id = entry.source?.toUpperCase()
    if (seen.has(id)) {
      throw new Error(
        `Duplicate source in REMOTE_MARKDOWN_SOURCES: ${entry.source}`
      )
    }
    seen.add(id)
  }

  return parsed as RemoteMarkdownSourceEntry[]
}

/**
 * Resolve the fetch configuration for a named remote Markdown source.
 *
 * Sources are looked up in REMOTE_MARKDOWN_SOURCES (a JSON array of source
 * entries). Falls back to the legacy single-source environment variables
 * (REMOTE_MARKDOWN_URL, REMOTE_MARKDOWN_FROM, REMOTE_MARKDOWN_TO,
 * REMOTE_MARKDOWN_TIMEOUT_MS) when no source identifier is supplied.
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

    const sourcesJson = firstConfiguredValue(
      runtimeEnv?.REMOTE_MARKDOWN_SOURCES,
      buildEnv?.REMOTE_MARKDOWN_SOURCES
    )

    if (!sourcesJson) {
      return {
        url: undefined,
        timeoutMs: undefined,
        fromMarker: undefined,
        toMarker: undefined
      }
    }

    const entries = parseSourcesJson(sourcesJson)
    const entry = entries.find(
      (e) => e.source?.toLowerCase() === source.toLowerCase()
    )

    if (!entry) {
      return {
        url: undefined,
        timeoutMs: undefined,
        fromMarker: undefined,
        toMarker: undefined
      }
    }

    return {
      url: entry.url,
      timeoutMs: entry.timeoutMs,
      fromMarker: entry.from ?? entry.fromMarker,
      toMarker: entry.to ?? entry.toMarker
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
