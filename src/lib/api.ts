/**
 * Cliente de las funciones de Vercel (/api/*): envía el token de sesión en Authorization y
 * devuelve la respuesta si `ok:true`; si no, lanza un Error con `codigo` (SESION, LIMITE, PERMISO, USO).
 */
import { leerSesion } from './sesion'
import type { Consumo } from './tipos'
import type { HerramientaId } from '@/herramientas/ids'

export class ErrorApi extends Error {
  codigo: string
  constructor(mensaje: string, codigo = '') {
    super(mensaje)
    this.codigo = codigo
  }
}

let alPerderSesion: (() => void) | null = null
let alCambiarConsumo: ((c: Consumo) => void) | null = null
let alRefrescarConsumo: (() => void) | null = null

/** Lo registra AuthProvider: cierra la sesión si el servidor la rechaza. */
export function onSesionInvalidaApi(fn: () => void) {
  alPerderSesion = fn
}

/** Lo registra AuthProvider: mantiene al día el indicador de usos del mes. */
export function onConsumoApi(poner: (c: Consumo) => void, refrescar: () => void) {
  alCambiarConsumo = poner
  alRefrescarConsumo = refrescar
}

export async function llamarApi<T>(endpoint: string, body: Record<string, unknown>, timeoutMs = 130_000): Promise<T> {
  const sesion = leerSesion()
  if (!sesion) {
    alPerderSesion?.()
    throw new ErrorApi('La sesión ha expirado. Vuelve a iniciar sesión.', 'SESION')
  }
  let res: Response
  try {
    res = await fetch(`/api/${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sesion.token}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (e) {
    if (e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError')) {
      throw new ErrorApi('El servidor tardó demasiado en responder.')
    }
    throw new ErrorApi('No se pudo conectar con el servidor.')
  }
  let data: { ok?: boolean; error?: string; codigo?: string } & Record<string, unknown>
  try {
    data = await res.json()
  } catch {
    throw new ErrorApi(res.status === 504 ? 'El servidor tardó demasiado en responder.' : 'La respuesta del servidor no es válida.')
  }
  if (!data.ok) {
    if (data.codigo === 'SESION') alPerderSesion?.()
    throw new ErrorApi(data.error || 'Error del servidor.', data.codigo || '')
  }
  return data as T
}

/** Reserva un uso (cuenta para el límite mensual). Devuelve el token de uso. */
export async function iniciarUso(herramienta: HerramientaId, archivo: string, paginas: number): Promise<string> {
  const r = await llamarApi<{ usoToken: string; consumo: Consumo }>('iniciar-uso', { herramienta, archivo, paginas }, 40_000)
  alCambiarConsumo?.(r.consumo)
  return r.usoToken
}

/**
 * Cierra el uso. Un uso cerrado con error no cuenta para el límite. Nunca lanza: si falla, el uso
 * queda "en proceso" (y cuenta), que es lo seguro.
 */
export async function finalizarUso(usoToken: string, estado: 'ok' | 'error', detalle = ''): Promise<void> {
  try {
    await llamarApi('finalizar-uso', { usoToken, estado, detalle }, 40_000)
    if (estado === 'error') alRefrescarConsumo?.()
  } catch {
    // no-op
  }
}
