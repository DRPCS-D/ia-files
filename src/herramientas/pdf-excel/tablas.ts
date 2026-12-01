/** Manejo de las tablas que devuelve la IA y su paso a hojas de Excel. Lógica pura (probada con vitest). */
import { aNumero } from '@/lib/numeros'

export interface Tabla {
  nombre: string
  encabezados: string[]
  filas: string[][]
  /** Páginas del PDF de donde salió. */
  paginas: number[]
}

const claveEncabezados = (t: Tabla) => t.encabezados.map((e) => e.trim().toLowerCase()).join('\u0001')

/** Ajusta cada fila al largo de los encabezados (rellena o recorta) y descarta tablas vacías. */
export function normalizarTabla(t: Tabla): Tabla | null {
  const ancho = Math.max(t.encabezados.length, ...t.filas.map((f) => f.length), 0)
  if (ancho === 0 || t.filas.length === 0) return null
  const encabezados = Array.from({ length: ancho }, (_, i) => t.encabezados[i]?.trim() || `Columna ${i + 1}`)
  const filas = t.filas
    .map((f) => Array.from({ length: ancho }, (_, i) => String(f[i] ?? '').trim()))
    .filter((f) => f.some((c) => c !== ''))
  return filas.length ? { ...t, encabezados, filas } : null
}

/** Une las tablas con los mismos encabezados (p. ej. una tabla que sigue en varias páginas). */
export function unirTablas(tablas: Tabla[]): Tabla[] {
  const porClave = new Map<string, Tabla>()
  const orden: Tabla[] = []
  for (const t of tablas) {
    const k = claveEncabezados(t)
    const existente = porClave.get(k)
    if (existente) {
      existente.filas.push(...t.filas)
      for (const p of t.paginas) if (!existente.paginas.includes(p)) existente.paginas.push(p)
    } else {
      const copia = { ...t, filas: [...t.filas], paginas: [...t.paginas] }
      porClave.set(k, copia)
      orden.push(copia)
    }
  }
  return orden
}

/** Nombres de hoja válidos para Excel: sin \ / ? * [ ] :, hasta 31 caracteres y sin repetir. */
export function nombresDeHoja(nombres: string[]): string[] {
  const usados = new Set<string>()
  return nombres.map((n, i) => {
    const base = (n.replace(/[\\/?*[\]:]/g, ' ').replace(/\s+/g, ' ').trim() || `Tabla ${i + 1}`).slice(0, 31)
    let nombre = base
    for (let k = 2; usados.has(nombre.toLowerCase()); k++) {
      const sufijo = ` (${k})`
      nombre = base.slice(0, 31 - sufijo.length) + sufijo
    }
    usados.add(nombre.toLowerCase())
    return nombre
  })
}

/** Celda para write-excel-file: número si el texto es un número limpio, texto si no. */
export function aCelda(valor: string): { type: NumberConstructor; value: number } | { type: StringConstructor; value: string } | null {
  if (valor === '') return null
  const n = aNumero(valor)
  return n === null ? { type: String, value: valor } : { type: Number, value: n }
}
