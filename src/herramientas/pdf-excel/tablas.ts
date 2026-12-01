/** Manejo de las tablas que devuelve la IA y su paso a hojas de Excel. Lógica pura (probada con vitest). */
import { aNumero } from '@/lib/numeros'

export interface Tabla {
  nombre: string
  encabezados: string[]
  filas: string[][]
  /** Líneas sobre la tabla: título, cliente, período... */
  titulos?: string[]
  /** Filas de totales que cierran la tabla (mismas columnas). Van aparte para no mezclarse con los datos. */
  totales?: string[][]
  /** Páginas del PDF de donde salió. */
  paginas: number[]
}

const claveEncabezados = (t: Tabla) => t.encabezados.map((e) => e.trim().toLowerCase()).join('\u0001')

const limpiar = (v: unknown) => String(v ?? '').trim()

const sinRepetidos = (lineas: string[]) => [...new Set(lineas.map(limpiar).filter(Boolean))]

/**
 * Ajusta filas de totales al ancho de la tabla. Si a una le faltan celdas se completa por la
 * izquierda: lo habitual es que el importe totalizado esté en las últimas columnas.
 */
function ajustarTotales(totales: string[][] | undefined, ancho: number): string[][] {
  return (totales ?? [])
    .map((f) => {
      const celdas = f.slice(0, ancho).map(limpiar)
      return [...Array<string>(ancho - celdas.length).fill(''), ...celdas]
    })
    .filter((f) => f.some(Boolean))
}

/** Ajusta cada fila al largo de los encabezados (rellena o recorta) y descarta tablas vacías. */
export function normalizarTabla(t: Tabla): Tabla | null {
  const ancho = Math.max(t.encabezados.length, ...t.filas.map((f) => f.length), 0)
  if (ancho === 0 || t.filas.length === 0) return null
  const encabezados = Array.from({ length: ancho }, (_, i) => t.encabezados[i]?.trim() || `Columna ${i + 1}`)
  const filas = t.filas
    .map((f) => Array.from({ length: ancho }, (_, i) => limpiar(f[i])))
    .filter((f) => f.some((c) => c !== ''))
  if (!filas.length) return null
  return { ...t, encabezados, filas, titulos: sinRepetidos(t.titulos ?? []), totales: ajustarTotales(t.totales, ancho) }
}

/** Tabla tal como la devuelve /api/pdf-excel para una página. */
export interface TablaPagina {
  nombre: string
  encabezados: string[]
  filas: string[][]
  titulos?: string[]
  totales?: string[][]
  /** La IA indica que sigue la última tabla de la página anterior. */
  continuaAnterior?: boolean
}

const igualesSinMayusculas = (a: string[], b: string[]) =>
  a.length === b.length && a.every((x, i) => x.trim().toLowerCase() === (b[i] ?? '').trim().toLowerCase())

const copiar = (t: Tabla): Tabla => ({
  ...t,
  filas: [...t.filas],
  titulos: [...(t.titulos ?? [])],
  totales: [...(t.totales ?? [])],
  paginas: [...t.paginas],
})

/**
 * Suma las tablas de una página a las ya extraídas. La primera tabla de la página, si continúa la
 * anterior (o solo trae sus totales), se agrega a esa tabla en vez de crear otra hoja; sus títulos
 * se ignoran porque suelen ser el encabezado repetido de cada página. Devuelve un arreglo nuevo,
 * sin modificar el recibido.
 */
export function incorporarPagina(acumuladas: Tabla[], nuevas: TablaPagina[], pagina: number): Tabla[] {
  const res = acumuladas.map(copiar)
  nuevas.forEach((t, k) => {
    const ultima = res[res.length - 1]
    const soloTotales = !t.filas.some((f) => f.some((c) => limpiar(c))) && !!t.totales?.length
    if (k === 0 && ultima && (t.continuaAnterior || soloTotales)) {
      const n = normalizarTabla({ nombre: t.nombre, encabezados: t.encabezados, filas: t.filas, paginas: [pagina] })
      const ancho = Math.max(ultima.encabezados.length, n?.encabezados.length ?? 0)
      const ajustar = (f: string[]) => Array.from({ length: ancho }, (_, i) => f[i] ?? '')
      ultima.encabezados = ajustar(ultima.encabezados).map((e, i) => e || n?.encabezados[i] || `Columna ${i + 1}`)
      // Si la página repitió la fila de títulos de columna como datos, se descarta.
      const filas = (n?.filas ?? []).filter((f) => !igualesSinMayusculas(f, ultima.encabezados))
      ultima.filas = [...ultima.filas, ...filas].map(ajustar)
      ultima.totales = [...(ultima.totales ?? []).map(ajustar), ...ajustarTotales(t.totales, ancho)]
      if (!ultima.paginas.includes(pagina)) ultima.paginas.push(pagina)
    } else {
      const n = normalizarTabla({
        nombre: t.nombre,
        encabezados: t.encabezados,
        filas: t.filas,
        titulos: t.titulos,
        totales: t.totales,
        paginas: [pagina],
      })
      if (n) res.push(n)
    }
  })
  return res
}

/**
 * Une las tablas con los mismos encabezados (p. ej. una tabla que sigue en varias páginas). A una
 * tabla que ya cerró con totales no se le agregan filas: sus totales dejarían de corresponder.
 */
export function unirTablas(tablas: Tabla[]): Tabla[] {
  const porClave = new Map<string, Tabla>()
  const orden: Tabla[] = []
  for (const t of tablas) {
    const k = claveEncabezados(t)
    const existente = porClave.get(k)
    if (existente && !existente.totales?.length) {
      existente.filas.push(...t.filas)
      existente.titulos = sinRepetidos([...(existente.titulos ?? []), ...(t.titulos ?? [])])
      existente.totales = [...(t.totales ?? [])]
      for (const p of t.paginas) if (!existente.paginas.includes(p)) existente.paginas.push(p)
    } else {
      const copia = copiar(t)
      porClave.set(k, copia)
      orden.push(copia)
    }
  }
  return orden
}

export interface ControlTotal {
  columna: string
  /** Suma de las filas extraídas. */
  suma: number
  /** Total que figura en el PDF. */
  total: number
  coincide: boolean
}

/**
 * Compara la suma de cada columna numérica con el total que trae el PDF, para detectar filas que
 * falten o sobren. Solo se controlan valores que pueden ser una suma (no menores que la celda más
 * grande de la columna): así un conteo como "19" bajo una columna de números no da falsa alarma.
 */
export function verificarTotales(t: Tabla): ControlTotal[] {
  const numericas = columnasNumericas(t)
  const res: ControlTotal[] = []
  t.encabezados.forEach((columna, c) => {
    if (!numericas[c]) return
    const valores = t.filas.map((f) => aNumero(f[c] ?? '') ?? 0)
    const maximo = Math.max(...valores)
    const candidatos = (t.totales ?? []).map((f) => aNumero(f[c] ?? '')).filter((n): n is number => n !== null && n >= maximo)
    if (!candidatos.length) return
    const suma = Math.round(valores.reduce((a, b) => a + b, 0) * 10000) / 10000
    const igual = candidatos.find((n) => Math.abs(n - suma) < 0.01)
    res.push({ columna, suma, total: igual ?? candidatos[candidatos.length - 1], coincide: igual !== undefined })
  })
  return res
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
