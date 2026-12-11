// Calls the HomeHQ Worker API. Cloudflare Access handles sign-in, so requests only need the session cookie.

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, { credentials: 'same-origin', ...init })
  } catch {
    throw new Error('HomeHQ is offline. Changes need a connection.')
  }
  let body: unknown = null
  try {
    body = await response.json()
  } catch {
    // Access may answer an expired session with a sign-in page instead of JSON.
  }
  if (!response.ok || body === null && response.headers.get('content-type')?.includes('text/html')) {
    const message = body && typeof body === 'object' && 'error' in body && typeof body.error === 'string'
      ? body.error : 'Your sign-in may have expired. Reload the page.'
    throw new Error(message)
  }
  return body as T
}

export function apiGet<T>(path: string) {
  return request<T>(`/api/${path}`)
}

export async function apiRpc<T = null>(name: string, args: Record<string, unknown>) {
  const { data } = await request<{ data: T }>(`/api/rpc/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  })
  return data
}
