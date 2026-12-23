export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public errors: Record<string, string[]> = {},
    public code?: string,
  ) {
    super(message)
  }
}

const cookie = (name: string) =>
  document.cookie.split('; ').find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1)

export async function api<T = void>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const writing = method !== 'GET'
  if (writing && !cookie('XSRF-TOKEN')) await fetch('/api/csrf', { credentials: 'same-origin' })

  const headers: Record<string, string> = { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' }
  if (writing) headers['X-XSRF-TOKEN'] = decodeURIComponent(cookie('XSRF-TOKEN') ?? '')
  const isForm = body instanceof FormData
  if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json'

  const response = await fetch(`/api${path}`, {
    method,
    headers,
    credentials: 'same-origin',
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
  })

  const text = await response.text()
  const data = text && response.headers.get('content-type')?.includes('json') ? JSON.parse(text) : undefined

  if (!response.ok) {
    const message =
      response.status === 419 ? 'A página expirou. Recarregue e tente novamente.'
      : response.status === 429 ? 'Muitas tentativas. Aguarde um instante e tente novamente.'
      : response.status >= 500 ? 'Erro no servidor. Tente novamente em instantes.'
      : (data?.message ?? 'Não foi possível concluir a operação.')
    throw new ApiError(response.status, message, data?.errors, data?.code)
  }

  return data as T
}
