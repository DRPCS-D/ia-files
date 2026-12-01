import { Gauge, KeyRound, LogOut, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { CambiarMiPasswordModal } from '@/components/cuenta/CambiarMiPasswordModal'
import { Button } from '@/components/ui/button'
import { ThemeToggle } from '@/components/ui/theme-toggle'
import { useAuth } from '@/hooks/useAuth'
import { useForzarActualizacion } from '@/hooks/useTabla'
import { ROL_LABEL } from '@/lib/tipos'
import { cn } from '@/lib/utils'

interface ItemNav {
  to: string
  label: string
  end: boolean
}

/** Menú superior: las herramientas se abren desde Inicio. Usuarios solo lo ve el admin. */
const NAV_TODOS: ItemNav[] = [
  { to: '/', label: 'Inicio', end: true },
  { to: '/historial', label: 'Historial', end: false },
]
const NAV_ADMIN: ItemNav[] = [{ to: '/usuarios', label: 'Usuarios', end: false }]

/** "Usos: 12 / 50" del mes en curso. */
function IndicadorUsos() {
  const { consumo, sinUsos } = useAuth()
  if (!consumo) return null
  return (
    <span
      title="Archivos procesados este mes"
      className={cn(
        'hidden items-center gap-1 rounded-md px-2 py-1 text-xs tabular-nums md:inline-flex',
        sinUsos ? 'bg-destructive/12 text-destructive' : 'bg-secondary text-secondary-foreground',
      )}
    >
      <Gauge className="size-3.5" />
      {consumo.usados} / {consumo.limite === null ? '∞' : consumo.limite}
    </span>
  )
}

function EnlaceNav({ item }: { item: ItemNav }) {
  return (
    <NavLink to={item.to} end={item.end} className={({ isActive }) => claseLink(isActive)}>
      {item.label}
    </NavLink>
  )
}

const claseLink = (isActive: boolean) =>
  cn(
    'shrink-0 rounded-md px-3 py-1.5 text-sm transition-colors',
    isActive ? 'bg-accent font-medium text-accent-foreground' : 'text-muted-foreground hover:bg-accent hover:text-foreground',
  )

export default function AppLayout() {
  const { usuario, nombre, rol, esAdmin, signOut } = useAuth()
  const navigate = useNavigate()
  const [modalPassword, setModalPassword] = useState(false)
  const { forzando, forzar } = useForzarActualizacion()

  const NAV = esAdmin ? [...NAV_TODOS, ...NAV_ADMIN] : NAV_TODOS

  useEffect(() => {
    if (!usuario) navigate('/login', { replace: true })
  }, [usuario, navigate])

  if (!usuario) return null

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-40 border-b border-border bg-card/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-4 px-4 sm:px-6">
          <Link to="/" className="flex min-w-0 items-center gap-2">
            <img src="/logo.svg" alt="" className="size-7 shrink-0" />
            <span className="truncate text-sm font-semibold text-foreground">IA Files</span>
          </Link>

          <nav className="ml-2 hidden items-center gap-1 sm:flex">
            {NAV.map((item) => (
              <EnlaceNav key={item.to} item={item} />
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-2">
            <IndicadorUsos />
            <div className="hidden text-right sm:block">
              <p className="text-xs font-medium text-foreground">{nombre}</p>
              <p className="text-[11px] text-muted-foreground">{rol ? ROL_LABEL[rol] : ''}</p>
            </div>
            <Button
              variant="ghost"
              size="icon"
              disabled={forzando}
              title="Actualizar datos"
              aria-label="Actualizar datos"
              onClick={async () => {
                const ok = await forzar()
                if (ok) toast.success('Datos actualizados.')
                else toast.error('No se pudo actualizar todo. Revisa tu conexión.')
              }}
            >
              <RefreshCw className={cn(forzando && 'animate-spin')} />
            </Button>
            <ThemeToggle />
            <Button variant="ghost" size="icon" onClick={() => setModalPassword(true)} title="Cambiar mi contraseña">
              <KeyRound />
            </Button>
            <Button variant="ghost" size="icon" onClick={signOut} title="Cerrar sesión">
              <LogOut />
            </Button>
          </div>
        </div>

        {/* Navegacion en mobile: la fila de arriba se queda sin lugar */}
        <nav className="flex items-center gap-1 border-t border-border px-4 py-1.5 sm:hidden">
          <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
            {NAV.map((item) => (
              <EnlaceNav key={item.to} item={item} />
            ))}
          </div>
        </nav>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
        <Outlet />
      </main>

      <CambiarMiPasswordModal abierto={modalPassword} onCerrar={() => setModalPassword(false)} />
    </div>
  )
}
