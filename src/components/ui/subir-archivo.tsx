import { FileUp, X } from 'lucide-react'
import { useRef, useState, type DragEvent } from 'react'
import { cn } from '@/lib/utils'

const MB = 1024 * 1024

export function tamanoLegible(bytes: number): string {
  return bytes >= MB ? `${(bytes / MB).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`
}

/**
 * Zona para arrastrar o elegir un archivo. Valida extensión y tamaño antes de entregarlo.
 * El archivo no se sube a ningún lado: se procesa en el navegador.
 */
export function SubirArchivo({
  titulo,
  descripcion,
  extensiones,
  maxMb = 100,
  archivo,
  onArchivo,
  onError,
  deshabilitado,
}: {
  titulo: string
  descripcion?: string
  /** p. ej. ['.pdf'] o ['.xlsx'] */
  extensiones: string[]
  maxMb?: number
  archivo: File | null
  onArchivo: (archivo: File | null) => void
  onError: (mensaje: string) => void
  deshabilitado?: boolean
}) {
  const input = useRef<HTMLInputElement>(null)
  const [encima, setEncima] = useState(false)

  function elegir(lista: FileList | null) {
    const f = lista?.[0]
    if (!f) return
    const ext = f.name.toLowerCase().slice(f.name.lastIndexOf('.'))
    if (!extensiones.includes(ext)) return onError(`El archivo debe ser ${extensiones.join(' o ')}.`)
    if (f.size > maxMb * MB) return onError(`El archivo supera los ${maxMb} MB.`)
    onArchivo(f)
  }

  function soltar(e: DragEvent) {
    e.preventDefault()
    setEncima(false)
    if (!deshabilitado) elegir(e.dataTransfer.files)
  }

  if (archivo) {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-border bg-card px-4 py-3">
        <FileUp className="size-5 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-foreground">{archivo.name}</p>
          <p className="text-xs text-muted-foreground">{tamanoLegible(archivo.size)}</p>
        </div>
        {!deshabilitado && (
          <button
            type="button"
            onClick={() => onArchivo(null)}
            className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
            aria-label="Quitar archivo"
            title="Quitar archivo"
          >
            <X className="size-4" />
          </button>
        )}
      </div>
    )
  }

  return (
    <button
      type="button"
      disabled={deshabilitado}
      onClick={() => input.current?.click()}
      onDragOver={(e) => {
        e.preventDefault()
        setEncima(true)
      }}
      onDragLeave={() => setEncima(false)}
      onDrop={soltar}
      className={cn(
        'flex w-full flex-col items-center gap-2 rounded-lg border-2 border-dashed px-6 py-8 text-center transition-colors',
        encima ? 'border-primary bg-primary/5' : 'border-border bg-card hover:border-primary/50 hover:bg-accent/30',
        deshabilitado && 'cursor-not-allowed opacity-60',
      )}
    >
      <FileUp className="size-7 text-muted-foreground" />
      <span className="text-sm font-medium text-foreground">{titulo}</span>
      <span className="text-xs text-muted-foreground">
        {descripcion ?? 'Arrastra el archivo aquí o haz clic para elegirlo.'} Máx. {maxMb} MB.
      </span>
      <input
        ref={input}
        type="file"
        accept={extensiones.join(',')}
        className="hidden"
        onChange={(e) => {
          elegir(e.target.files)
          e.target.value = ''
        }}
      />
    </button>
  )
}
