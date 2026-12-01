import { Lock } from 'lucide-react'
import { Suspense } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Cargando } from '@/components/ui/estado'
import { useAuth } from '@/hooks/useAuth'
import { HERRAMIENTAS } from '@/herramientas/registro'
import NoEncontrado from './NoEncontrado'

/** Página de una herramienta: comprueba el permiso y carga su componente bajo demanda. */
export default function Herramienta() {
  const { ruta } = useParams()
  const { puedeUsar } = useAuth()
  const h = HERRAMIENTAS.find((x) => x.ruta === ruta)
  if (!h) return <NoEncontrado />

  if (!puedeUsar(h.id)) {
    return (
      <div className="flex flex-col items-center gap-3 py-16 text-center">
        <Lock className="size-6 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">No tienes acceso a «{h.nombre}».</p>
        <Link to="/" className="text-sm text-primary underline">
          Volver al inicio
        </Link>
      </div>
    )
  }

  const Componente = h.componente
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <span className="flex size-10 items-center justify-center rounded-md bg-primary/10 text-primary">
          <h.icono className="size-5" />
        </span>
        <div>
          <h1 className="text-lg font-semibold text-foreground">{h.nombre}</h1>
          <p className="text-sm text-muted-foreground">{h.descripcion}</p>
        </div>
      </div>
      <Suspense fallback={<Cargando />}>
        <Componente />
      </Suspense>
    </div>
  )
}
