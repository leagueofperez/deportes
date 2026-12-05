export interface RemoteSourceConfig {
  url: string
  timeoutMs?: number | string
  start?: string
  end?: string
}

export interface RemoteMarkdownProps {
  source: string
}

export interface RenderedContent {
  html: string
  error: string
}

export interface RemoteMarkdownConfig {
  url: string | undefined
  timeoutMs: number | string | undefined
  fromMarker: string | undefined
  toMarker: string | undefined
}

export interface RemoteMarkdownSourceEntry {
  source: string
  url: string
  timeoutMs?: number | string
  from?: string
  to?: string
  fromMarker?: string
  toMarker?: string
}
