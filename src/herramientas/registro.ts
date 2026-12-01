import { FileSpreadsheet, Tags, type LucideIcon } from 'lucide-react'
import { lazy, type ComponentType, type LazyExoticComponent } from 'react'
import type { HerramientaId } from './ids'

export interface Herramienta {
  id: HerramientaId
  nombre: string
  /** Una línea para la tarjeta de Inicio. */
  descripcion: string
  icono: LucideIcon
  /** Ruta bajo /herramientas/ */
  ruta: string
  componente: LazyExoticComponent<ComponentType>
}

/**
 * Catálogo de herramientas. Para agregar una nueva:
 * 1. su id en src/herramientas/ids.ts, api/_lib/herramientas.ts y HERRAMIENTAS de apps-script/Code.gs;
 * 2. su carpeta en src/herramientas/<id>/ con el componente por defecto;
 * 3. su entrada aquí (y, si usa IA, su endpoint en api/).
 */
export const HERRAMIENTAS: Herramienta[] = [
  {
    id: 'pdf-excel',
    nombre: 'PDF a Excel',
    descripcion: 'Convierte las tablas de un PDF en una planilla Excel.',
    icono: FileSpreadsheet,
    ruta: 'pdf-excel',
    componente: lazy(() => import('./pdf-excel/PdfExcel')),
  },
  {
    id: 'pdf-precios',
    nombre: 'PDF precios',
    descripcion: 'Pone los precios de una lista Excel junto a cada código de un catálogo PDF.',
    icono: Tags,
    ruta: 'pdf-precios',
    componente: lazy(() => import('./pdf-precios/PdfPrecios')),
  },
]

export const NOMBRE_HERRAMIENTA: Record<string, string> = Object.fromEntries(HERRAMIENTAS.map((h) => [h.id, h.nombre]))
