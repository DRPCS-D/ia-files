import { createHmac, timingSafeEqual } from 'node:crypto'

/**
 * Tokens firmados con HMAC-SHA256: `base64url(json).base64url(firma)`.
 * El formato es el mismo que firma Apps Script (firmar_ / verificarToken_ en Code.gs),
 * así que una sesión emitida por `login` se valida aquí sin consultar a Apps Script.
 */

export interface TokenSesion {
  t: 'sesion'
  /** usuario */
  u: string
  /** rol */
  r: 'admin' | 'usuario'
  /** herramientas permitidas */
  h: string[]
  /** vencimiento, segundos epoch */
  exp: number
}

export interface TokenUso {
  t: 'uso'
  /** id de la fila en Historial */
  id: string
  u: string
  /** herramienta */
  h: string
  exp: number
}

function firma(cuerpo: string, secreto: string): string {
  return createHmac('sha256', secreto).update(cuerpo, 'utf8').digest('base64url')
}

export function firmarToken(datos: TokenSesion | TokenUso, secreto: string): string {
  const cuerpo = Buffer.from(JSON.stringify(datos), 'utf8').toString('base64url')
  return `${cuerpo}.${firma(cuerpo, secreto)}`
}

/** Devuelve el payload si la firma es válida, el tipo coincide y no venció; si no, null. */
export function verificarToken<T extends TokenSesion | TokenUso>(
  token: string | null | undefined,
  tipo: T['t'],
  secreto: string,
  ahora = Date.now() / 1000,
): T | null {
  if (!token || !secreto) return null
  const partes = token.split('.')
  if (partes.length !== 2) return null
  const [cuerpo, recibida] = partes
  const esperada = Buffer.from(firma(cuerpo, secreto))
  const dada = Buffer.from(recibida)
  if (esperada.length !== dada.length || !timingSafeEqual(esperada, dada)) return null
  try {
    const datos = JSON.parse(Buffer.from(cuerpo, 'base64url').toString('utf8')) as T
    if (!datos || datos.t !== tipo || typeof datos.u !== 'string' || !(datos.exp > ahora)) return null
    return datos
  } catch {
    return null
  }
}
