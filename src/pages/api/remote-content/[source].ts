import { loadPageContent } from '@lib/remote-content.js'
import type { APIRoute } from 'astro'

export const prerender = false

export const GET: APIRoute = async ({ params }) => {
  const source = params.source ?? ''
  const content = await loadPageContent(
    source,
    {
      response: {
        headers: new Headers()
      }
    },
    {
      updateResponse: false
    }
  )

  const hasError = Boolean(content.error)
  return new Response(JSON.stringify(content), {
    status: hasError ? 503 : 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': hasError
        ? 'no-store'
        : 'public, max-age=0, s-maxage=60, stale-while-revalidate=300',
      ...(hasError ? { 'Retry-After': '60' } : {})
    }
  })
}
