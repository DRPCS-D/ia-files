import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { toast } from 'sonner'
import type { HerramientaId } from '@/herramientas/ids'
import { onConsumoApi, onSesionInvalidaApi } from '@/lib/api'
import { callApi, conCredenciales, onSesionInvalida } from '@/lib/appsScript'
import { borrarSesion, guardarSesion, leerSesion, type Sesion } from '@/lib/sesion'
import { detenerSync, iniciarSync, limpiarTablas } from '@/lib/tablas'
import type { Consumo, Rol } from '@/lib/tipos'

interface AuthState {
  usuario: string | null
  /** Nombre completo, o el usuario si no tiene. */
  nombre: string | null
  rol: Rol | null
  esAdmin: boolean
  /** Herramientas a las que tiene acceso. */
  herramientas: HerramientaId[]
  puedeUsar: (id: HerramientaId) => boolean
  /** Usos del mes; null mientras no se conoce. */
  consumo: Consumo | null
  /** true si tiene límite y ya lo alcanzó. */
  sinUsos: boolean
  refrescarConsumo: () => Promise<void>
  signIn: (usuario: string, password: string) => Promise<{ error: string | null }>
  signOut: () => void
  /** Actualiza el nombre de la sesión actual (cuando un admin se renombra a sí mismo). */
  actualizarNombreSesion: (nuevoUsuario: string) => void
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [sesion, setSesion] = useState<Sesion | null>(() => leerSesion())
  const [consumo, setConsumo] = useState<Consumo | null>(null)
  const haySesionRef = useRef(sesion !== null)
  useEffect(() => {
    haySesionRef.current = sesion !== null
  }, [sesion])

  const signIn = useCallback(async (usuario: string, password: string) => {
    try {
      const data = await callApi<{
        token: string
        exp: number
        usuario: string
        nombre?: string
        rol: Rol
        herramientas?: HerramientaId[]
        consumo?: Consumo
      }>('login', { usuario, password })
      const nueva: Sesion = {
        token: data.token,
        exp: data.exp,
        usuario: data.usuario || usuario,
        nombre: data.nombre || '',
        rol: data.rol,
        herramientas: data.herramientas ?? [],
      }
      guardarSesion(nueva)
      setSesion(nueva)
      setConsumo(data.consumo ?? null)
      return { error: null }
    } catch (e) {
      return { error: e instanceof Error ? e.message : 'No se pudo iniciar sesión.' }
    }
  }, [])

  const cerrar = useCallback(() => {
    borrarSesion()
    limpiarTablas()
    setSesion(null)
    setConsumo(null)
  }, [])

  // Si el backend rechaza la sesión (venció el token, te desactivaron o te renombraron) se cierra:
  // AppLayout ve `usuario === null` y manda al login.
  useEffect(() => {
    const alPerder = () => {
      if (!haySesionRef.current) return // ya no había sesión: nada que avisar
      cerrar()
      toast.error('Tu sesión ya no es válida. Vuelve a iniciar sesión.')
    }
    onSesionInvalidaApi(alPerder)
    return onSesionInvalida(alPerder)
  }, [cerrar])

  /** Relee usos del mes y permisos (un admin pudo cambiarlos). */
  const refrescarConsumo = useCallback(async () => {
    try {
      const r = await callApi<{ consumo: Consumo; herramientas: HerramientaId[]; rol: Rol }>('miConsumo', conCredenciales())
      setConsumo(r.consumo)
      setSesion((s) => {
        if (!s) return s
        const nueva = { ...s, herramientas: r.herramientas, rol: r.rol }
        guardarSesion(nueva)
        return nueva
      })
    } catch {
      // Sin red: se queda con lo último conocido.
    }
  }, [])

  useEffect(() => {
    onConsumoApi(setConsumo, () => void refrescarConsumo())
  }, [refrescarConsumo])

  // El poll de sincronización solo corre mientras hay sesión; al abrir la app se refresca el consumo.
  const haySesion = sesion !== null
  useEffect(() => {
    if (haySesion) {
      iniciarSync()
      void refrescarConsumo()
    } else detenerSync()
  }, [haySesion, refrescarConsumo])

  const actualizarNombreSesion = useCallback((nuevoUsuario: string) => {
    setSesion((s) => {
      if (!s) return s
      const nueva = { ...s, usuario: nuevoUsuario }
      guardarSesion(nueva)
      return nueva
    })
  }, [])

  const valor = useMemo<AuthState>(() => {
    const herramientas = sesion?.herramientas ?? []
    return {
      usuario: sesion?.usuario ?? null,
      nombre: sesion ? sesion.nombre || sesion.usuario : null,
      rol: sesion?.rol ?? null,
      esAdmin: sesion?.rol === 'admin',
      herramientas,
      puedeUsar: (id) => herramientas.includes(id),
      consumo,
      sinUsos: !!consumo && consumo.limite !== null && consumo.usados >= consumo.limite,
      refrescarConsumo,
      signIn,
      signOut: cerrar,
      actualizarNombreSesion,
    }
  }, [sesion, consumo, refrescarConsumo, signIn, cerrar, actualizarNombreSesion])

  return <AuthContext.Provider value={valor}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth tiene que usarse dentro de <AuthProvider>')
  return ctx
}
