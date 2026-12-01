import { ErrorApi } from './http.js'

/**
 * Llamadas de servidor a Apps Script (acciones protegidas con API_SECRET: iniciarUso,
 * consumirLlamada, sumarTokens, finalizarUso). Usa la misma URL /exec que el frontend.
 */
export async function llamarAppsScript<T = Record<string, unknown>>(
  action: string,
  payload: Record<string, unknown>,
): Promise<T> {
  const url = process.env.APPS_SCRIPT_URL || process.env.VITE_APPS_SCRIPT_URL
  const apiSecret = process.env.API_SECRET
  if (!url || !apiSecret) throw new ErrorApi('El servidor no está configurado (APPS_SCRIPT_URL / API_SECRET).', 500)

  let res: Response
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, apiSecret, ...payload }),
      redirect: 'follow',
      signal: AbortSignal.timeout(30_000),
    })
  } catch {
    throw new ErrorApi('No se pudo conectar con la base de datos.', 502)
  }
  let data: { ok?: boolean; error?: string; codigo?: string } & Record<string, unknown>
  try {
    data = (await res.json()) as typeof data
  } catch {
    throw new ErrorApi('Respuesta inválida de la base de datos.', 502)
  }
  if (!data.ok) {
    const codigo = data.codigo || ''
    const estado =
      codigo === 'SESION' ? 401 : codigo === 'LIMITE' ? 429 : codigo === 'PERMISO' || codigo === 'USO' ? 403 : 400
    throw new ErrorApi(data.error || 'Error de la base de datos.', estado, codigo)
  }
  return data as T
}
