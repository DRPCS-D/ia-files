/**
 * Tipos del dominio. Se escriben a mano (el backend es Apps Script sobre Google Sheets).
 */
import type { HerramientaId } from '@/herramientas/ids'

/** Coincide con lo que devuelve `normalizarRol_` en apps-script/Code.gs. */
export type Rol = 'admin' | 'usuario'

export const ROL_LABEL: Record<Rol, string> = {
  admin: 'Admin',
  usuario: 'Usuario',
}

/** Usos del mes en curso. `limite` null = sin límite. */
export interface Consumo {
  /** 'yyyy-MM' */
  mes: string
  usados: number
  limite: number | null
}

export interface UsuarioApp {
  /** Nombre de acceso (login). */
  usuario: string
  /** Nombre completo, opcional. */
  nombre: string
  rol: Rol
  activo: boolean
  /** Herramientas permitidas (admin: todas). */
  herramientas: HerramientaId[]
  /** Usos por mes; null = sin límite. */
  limiteUsosMes: number | null
  /** Usos en el mes en curso. */
  usosMes: number
}

export type EstadoUso = 'en_proceso' | 'ok' | 'error'

export const ESTADO_USO_LABEL: Record<EstadoUso, string> = {
  en_proceso: 'En proceso',
  ok: 'Completado',
  error: 'Error',
}

export interface RegistroUso {
  id: string
  /** 'yyyy-MM-dd HH:mm' */
  fecha: string
  usuario: string
  herramienta: string
  archivo: string
  paginas: number
  llamadasIA: number
  tokensEntrada: number
  tokensSalida: number
  /** USD */
  costoEstimado: number
  estado: EstadoUso
  detalle: string
}
