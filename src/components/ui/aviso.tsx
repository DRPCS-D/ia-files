import { AlertTriangle } from 'lucide-react'
import type { ReactNode } from 'react'

/** Advertencia destacada: algo que el usuario debe saber, sin ser un error. */
export function Aviso({ children }: { children: ReactNode }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-foreground"
    >
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
      <p>{children}</p>
    </div>
  )
}
