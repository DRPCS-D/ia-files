/** Lista de precios: lectura del Excel, detección de columnas y armado del mapa código → precio. */
import { aNumero } from '@/lib/numeros'

export interface HojaLista {
  nombre: string
  encabezados: string[]
  filas: string[][]
}

/** Celda de read-excel-file → texto. Los números se pasan sin formato ("1234.5"). */
function aTexto(celda: unknown): string {
  if (celda === null || celda === undefined) return ''
  if (celda instanceof Date) return celda.toISOString().slice(0, 10)
  return String(celda).trim()
}

/** Toma la primera fila con al menos 2 celdas como encabezados; lo de abajo son los datos. */
export function armarHoja(nombre: string, datos: unknown[][]): HojaLista | null {
  const filas = datos.map((f) => f.map(aTexto))
  const iEnc = filas.slice(0, 15).findIndex((f) => f.filter(Boolean).length >= 2)
  if (iEnc === -1) return null
  const ancho = Math.max(...filas.map((f) => f.length))
  const encabezados = Array.from({ length: ancho }, (_, i) => filas[iEnc][i] || `Columna ${i + 1}`)
  const cuerpo = filas.slice(iEnc + 1).filter((f) => f.some(Boolean))
  return cuerpo.length ? { nombre, encabezados, filas: cuerpo } : null
}

export async function leerLista(archivo: File): Promise<HojaLista[]> {
  const { default: readXlsxFile } = await import('read-excel-file/browser')
  let hojas
  try {
    hojas = await readXlsxFile(archivo)
  } catch {
    throw new Error('No se pudo leer el Excel. Debe ser un archivo .xlsx.')
  }
  return hojas.map((h) => armarHoja(h.sheet, h.data as unknown[][])).filter((h): h is HojaLista => h !== null)
}

const sinTildes = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '')

/** Sugiere columnas por el nombre del encabezado. -1 si no encuentra. */
export function detectarColumnas(encabezados: string[]): { colCodigo: number; colPrecio: number } {
  const enc = encabezados.map(sinTildes)
  const buscar = (patrones: RegExp[]) => {
    for (const p of patrones) {
      const i = enc.findIndex((e) => p.test(e))
      if (i !== -1) return i
    }
    return -1
  }
  const colCodigo = buscar([/^(codigo|cod\.?|sku|ref\.?|referencia)$/, /codigo|\bcod\b|sku|referencia|\bref\b/, /articulo|item/])
  const colPrecio = buscar([/precio.*(venta|publico|lista)|pvp/, /^precio$/, /precio|price|importe|valor/])
  return { colCodigo, colPrecio: colPrecio === colCodigo ? -1 : colPrecio }
}

export interface OpcionesCodigo {
  /** "001234" y "1234" se consideran el mismo código (solo en códigos numéricos). */
  ignorarCeros: boolean
}

/** Forma comparable de un código: sin espacios, en mayúsculas y (opcional) sin ceros a la izquierda. */
export function normalizarCodigo(valor: string, op: OpcionesCodigo): string {
  let c = valor.replace(/\s+/g, '').toUpperCase()
  if (op.ignorarCeros && /^\d+$/.test(c)) c = c.replace(/^0+(?=\d)/, '')
  return c
}

export interface EntradaPrecio {
  /** Código tal como está en la lista. */
  codigo: string
  /** Precio numérico; null si la celda está vacía o no es un número. */
  precio: number | null
  /** Texto original de la celda de precio. */
  precioTexto: string
}

/** Mapa código normalizado → precio. Si un código se repite, gana la primera fila con precio válido. */
export function construirMapa(hoja: HojaLista, colCodigo: number, colPrecio: number, op: OpcionesCodigo): Map<string, EntradaPrecio> {
  const mapa = new Map<string, EntradaPrecio>()
  for (const f of hoja.filas) {
    const codigo = (f[colCodigo] ?? '').trim()
    if (!codigo) continue
    const clave = normalizarCodigo(codigo, op)
    if (!clave) continue
    const precioTexto = (f[colPrecio] ?? '').trim()
    const entrada = { codigo, precio: aNumero(precioTexto), precioTexto }
    const previa = mapa.get(clave)
    if (!previa || (previa.precio === null && entrada.precio !== null)) mapa.set(clave, entrada)
  }
  return mapa
}
