export interface RemoteSourceConfig {
  url: string
  timeoutMs?: number | string
  start?: string
  end?: string
  after?: string
  matchMode?: 'line' | 'contains'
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
  afterMarker: string | undefined
  matchMode: 'line' | 'contains' | undefined
}
