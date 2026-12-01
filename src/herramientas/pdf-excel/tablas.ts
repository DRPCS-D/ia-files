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

/** Tabla tal como la devuelve /api/pdf-excel para una página. */
export interface TablaPagina {
  nombre: string
  encabezados: string[]
  filas: string[][]
  /** La IA indica que sigue la última tabla de la página anterior. */
  continuaAnterior?: boolean
}

const igualesSinMayusculas = (a: string[], b: string[]) =>
  a.length === b.length && a.every((x, i) => x.trim().toLowerCase() === (b[i] ?? '').trim().toLowerCase())

/**
 * Suma las tablas de una página a las ya extraídas. La primera tabla de la página, si continúa la
 * anterior, se agrega a esa tabla (con sus encabezados) en vez de crear otra hoja. Devuelve un
 * arreglo nuevo, sin modificar el recibido.
 */
export function incorporarPagina(acumuladas: Tabla[], nuevas: TablaPagina[], pagina: number): Tabla[] {
  const res = acumuladas.map((t) => ({ ...t, filas: [...t.filas], paginas: [...t.paginas] }))
  nuevas.forEach((t, k) => {
    const n = normalizarTabla({ nombre: t.nombre, encabezados: t.encabezados, filas: t.filas, paginas: [pagina] })
    if (!n) return
    const ultima = res[res.length - 1]
    if (k === 0 && t.continuaAnterior && ultima) {
      const ancho = Math.max(ultima.encabezados.length, n.encabezados.length)
      const ajustar = (f: string[]) => Array.from({ length: ancho }, (_, i) => f[i] ?? '')
      ultima.encabezados = ajustar(ultima.encabezados).map((e, i) => e || n.encabezados[i] || `Columna ${i + 1}`)
      ultima.filas = ultima.filas.map(ajustar)
      // Si la página repitió la fila de títulos como datos, se descarta.
      const filas = n.filas.filter((f) => !igualesSinMayusculas(f, ultima.encabezados))
      ultima.filas.push(...filas.map(ajustar))
      if (!ultima.paginas.includes(pagina)) ultima.paginas.push(pagina)
    } else {
      res.push(n)
    }
  })
  return res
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

/**
 * Qué columnas van como número en Excel: solo las que tienen TODAS sus celdas (no vacías) con un
 * número limpio. Si alguna celda no lo es (un código con letras o con ceros adelante), la columna
 * entera queda como texto, para no mezclar tipos (ordenar, filtrar y BUSCARV fallan con mezclas).
 */
export function columnasNumericas(t: Pick<Tabla, 'encabezados' | 'filas'>): boolean[] {
  return t.encabezados.map((_, c) => {
    let alguna = false
    for (const f of t.filas) {
      const v = f[c] ?? ''
      if (v === '') continue
      if (aNumero(v) === null) return false
      alguna = true
    }
    return alguna
  })
}

/** Celda para write-excel-file: número si la columna es numérica, texto si no. */
export function aCelda(
  valor: string,
  numerica: boolean,
): { type: NumberConstructor; value: number } | { type: StringConstructor; value: string } | null {
  if (valor === '') return null
  const n = numerica ? aNumero(valor) : null
  return n === null ? { type: String, value: valor } : { type: Number, value: n }
}
