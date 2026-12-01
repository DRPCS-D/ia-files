import { cn } from '@/lib/utils'

/** Barra de progreso con texto. `valor` y `total` en las mismas unidades (p. ej. páginas). */
export function Progreso({ valor, total, texto, className }: { valor: number; total: number; texto?: string; className?: string }) {
  const pct = total > 0 ? Math.min(100, Math.round((valor / total) * 100)) : 0
  return (
    <div className={cn('space-y-1.5', className)}>
      <div className="flex justify-between text-xs text-muted-foreground">
        <span>{texto}</span>
        <span className="tabular-nums">{pct}%</span>
      </div>
      <div
        className="h-2 overflow-hidden rounded-full bg-secondary"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
      >
        <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}
