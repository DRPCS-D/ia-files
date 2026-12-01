import { ArrowRight, Gauge, Lock } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { HERRAMIENTAS } from '@/herramientas/registro'
import { cn } from '@/lib/utils'

export default function Inicio() {
  const { nombre, puedeUsar, consumo, sinUsos } = useAuth()
  const disponibles = HERRAMIENTAS.filter((h) => puedeUsar(h.id))

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-foreground">Hola, {nombre}</h1>
          <p className="text-sm text-muted-foreground">Elige una herramienta para empezar.</p>
        </div>
        {consumo && (
          <div
            className={cn(
              'flex items-center gap-2 rounded-lg border px-3 py-2 text-sm',
              sinUsos ? 'border-destructive/40 bg-destructive/8 text-destructive' : 'border-border bg-card text-foreground',
            )}
          >
            <Gauge className="size-4" />
            <span>
              Usos este mes: <strong className="tabular-nums">{consumo.usados}</strong>
              {consumo.limite !== null && (
                <>
                  {' '}
                  de <strong className="tabular-nums">{consumo.limite}</strong>
                </>
              )}
            </span>
          </div>
        )}
      </div>

      {sinUsos && (
        <p className="rounded-md border border-destructive/30 bg-destructive/8 px-4 py-3 text-sm text-destructive">
          Alcanzaste tu límite de usos de este mes. Pide al administrador que lo amplíe.
        </p>
      )}

      {disponibles.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-border bg-card px-6 py-14 text-center">
          <Lock className="size-6 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">Aún no tienes herramientas asignadas. Pídeselo al administrador.</p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {disponibles.map((h) => (
            <Link
              key={h.id}
              to={`/herramientas/${h.ruta}`}
              className="group flex flex-col gap-3 rounded-lg border border-border bg-card p-5 shadow-xs transition-colors hover:border-primary/50 hover:bg-accent/30"
            >
              <span className="flex size-10 items-center justify-center rounded-md bg-primary/10 text-primary">
                <h.icono className="size-5" />
              </span>
              <span>
                <span className="block font-medium text-foreground">{h.nombre}</span>
                <span className="mt-1 block text-sm text-muted-foreground">{h.descripcion}</span>
              </span>
              <span className="mt-auto flex items-center gap-1 text-sm font-medium text-primary">
                Abrir <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
