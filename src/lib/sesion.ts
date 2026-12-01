import type { HerramientaId } from '@/herramientas/ids'
import type { Rol } from './tipos'

const CLAVE = 'ia-files:sesion'

/**
 * La sesión guarda el token firmado por Apps Script (no la contraseña). El token vale 12 h; pasado
 * ese tiempo la sesión se descarta y hay que volver a entrar.
 */
export interface Sesion {
  token: string
  /** Vencimiento del token, segundos epoch. */
  exp: number
  usuario: string
  /** Nombre completo, si lo tiene. */
  nombre?: string
  rol: Rol
  herramientas: HerramientaId[]
}

/** Devuelve la sesión guardada y vigente, o null. */
export function leerSesion(): Sesion | null {
  try {
    const cruda = localStorage.getItem(CLAVE)
    if (!cruda) return null
    const s = JSON.parse(cruda) as Partial<Sesion>
    if (s && s.token && s.usuario && s.rol && typeof s.exp === 'number' && s.exp > Date.now() / 1000) {
      return { ...s, herramientas: s.herramientas ?? [] } as Sesion
    }
  } catch {
    // sesión corrupta: se ignora
  }
  return null
}

export function guardarSesion(sesion: Sesion): void {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(sesion))
  } catch {
    // Sin persistencia la sesión dura lo que la pestaña: peor, pero no roto.
  }
}

export function borrarSesion(): void {
  try {
    localStorage.removeItem(CLAVE)
  } catch {
    // no-op
  }
}
