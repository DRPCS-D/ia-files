import { verificarToken, type TokenSesion, type TokenUso } from './token.js'

/** Error con estado HTTP y código para el frontend (SESION, PERMISO, LIMITE, USO...). */
export class ErrorApi extends Error {
  estado: number
  codigo: string
  constructor(mensaje: string, estado = 400, codigo = '') {
    super(mensaje)
    this.estado = estado
    this.codigo = codigo
  }
}

export function json(datos: unknown, estado = 200): Response {
  return new Response(JSON.stringify(datos), {
    status: estado,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  })
}

/** Envuelve un handler: convierte errores en `{ ok:false, error, codigo }` con su estado. */
export function manejar(fn: (req: Request) => Promise<object>) {
  return async (req: Request): Promise<Response> => {
    try {
      const datos = await fn(req)
      return json({ ok: true, ...datos })
    } catch (e) {
      if (e instanceof ErrorApi) return json({ ok: false, error: e.message, codigo: e.codigo }, e.estado)
      console.error(e)
      return json({ ok: false, error: 'Error interno del servidor.', codigo: '' }, 500)
    }
  }
}

const MAX_BODY = 1_000_000

export async function leerJson<T = Record<string, unknown>>(req: Request): Promise<T> {
  const texto = await req.text()
  if (texto.length > MAX_BODY) throw new ErrorApi('La solicitud es demasiado grande.', 413)
  try {
    const datos = JSON.parse(texto) as unknown
    if (!datos || typeof datos !== 'object') throw new Error('no es objeto')
    return datos as T
  } catch {
    throw new ErrorApi('Solicitud inválida.', 400)
  }
}

export function sessionSecret(): string {
  const s = process.env.SESSION_SECRET
  if (!s) throw new ErrorApi('El servidor no está configurado (falta SESSION_SECRET).', 500)
  return s
}

/** Exige `Authorization: Bearer <token de sesión>`. */
export function exigirSesion(req: Request): TokenSesion {
  const auth = req.headers.get('authorization') || ''
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : ''
  const sesion = verificarToken<TokenSesion>(token, 'sesion', sessionSecret())
  if (!sesion) throw new ErrorApi('Sesión no válida. Vuelve a iniciar sesión.', 401, 'SESION')
  return sesion
}

/** Exige sesión + un token de uso vigente del mismo usuario y para esta herramienta. */
export function exigirUso(req: Request, usoToken: unknown, herramienta: string): { sesion: TokenSesion; uso: TokenUso } {
  const sesion = exigirSesion(req)
  const uso = verificarToken<TokenUso>(typeof usoToken === 'string' ? usoToken : '', 'uso', sessionSecret())
  if (!uso || uso.u.toUpperCase() !== sesion.u.toUpperCase() || uso.h !== herramienta) {
    throw new ErrorApi('Uso no válido o vencido. Vuelve a procesar el archivo.', 403, 'USO')
  }
  return { sesion, uso }
}
