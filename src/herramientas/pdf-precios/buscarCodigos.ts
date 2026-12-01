/** Búsqueda de los códigos de la lista dentro del texto del catálogo PDF. Lógica pura. */
import { tamanoFuente, type ItemTexto } from '@/lib/textoPdf'
import { normalizarCodigo, type EntradaPrecio, type OpcionesCodigo } from './lista'

export interface Coincidencia {
  /** Página (desde 1). */
  pagina: number
  /** Clave normalizada del código. */
  clave: string
  entrada: EntradaPrecio
  /** Origen de la línea base del código, en coordenadas de usuario del PDF. */
  x: number
  y: number
  /** Ancho del código a lo largo de la línea base. */
  ancho: number
  tamano: number
  /** Dirección de la línea base (vector unitario): (1, 0) si el texto está horizontal. */
  ux: number
  uy: number
}

/** Separadores entre "palabras" dentro de un item de texto. Guion, punto y barra pueden ser parte de un código. */
const SEPARADOR = /[\s,;:|()[\]{}"'«»]+/

/**
 * Busca, en los items de una página, palabras que coincidan exactamente con un código de la lista.
 * También prueba el item completo (por si el código tiene espacios) y la palabra sin un punto final.
 */
export function buscarEnPagina(
  pagina: number,
  items: ItemTexto[],
  mapa: Map<string, EntradaPrecio>,
  op: OpcionesCodigo,
): Coincidencia[] {
  const res: Coincidencia[] = []
  for (const item of items) {
    const str = item.str
    if (!str.trim()) continue
    const [a, b] = item.transform
    const largo = Math.hypot(a, b) || 1
    const ux = a / largo
    const uy = b / largo
    const tamano = tamanoFuente(item)
    const porCaracter = str.length ? item.width / str.length : 0

    const agregar = (clave: string, inicio: number, longitud: number) => {
      const entrada = mapa.get(clave)
      if (!entrada) return
      const desplazamiento = inicio * porCaracter
      res.push({
        pagina,
        clave,
        entrada,
        x: item.transform[4] + ux * desplazamiento,
        y: item.transform[5] + uy * desplazamiento,
        ancho: longitud * porCaracter,
        tamano,
        ux,
        uy,
      })
    }

    const completo = normalizarCodigo(str, op)
    if (mapa.has(completo)) {
      const inicio = str.length - str.trimStart().length
      agregar(completo, inicio, str.trim().length)
      continue
    }

    let pos = 0
    for (const palabra of str.split(SEPARADOR)) {
      const inicio = str.indexOf(palabra, pos)
      pos = inicio + palabra.length
      if (!palabra) continue
      let clave = normalizarCodigo(palabra, op)
      let longitud = palabra.length
      if (!mapa.has(clave) && /[.\-/]$/.test(palabra)) {
        clave = normalizarCodigo(palabra.slice(0, -1), op)
        longitud--
      }
      if (mapa.has(clave)) agregar(clave, inicio, longitud)
    }
  }
  return res
}

export interface Resumen {
  /** Códigos de la lista encontrados en el PDF con precio válido. */
  colocados: number
  /** Ocurrencias en el PDF que recibirán precio. */
  ocurrencias: number
  /** Códigos encontrados en el PDF pero cuyo precio en la lista no es un número. */
  sinPrecio: EntradaPrecio[]
  /** Códigos de la lista que no aparecen en el PDF. */
  noEncontrados: EntradaPrecio[]
  /** Por clave: páginas donde aparece. */
  paginasPorClave: Map<string, number[]>
}

export function resumir(coincidencias: Coincidencia[], mapa: Map<string, EntradaPrecio>): Resumen {
  const paginasPorClave = new Map<string, number[]>()
  for (const c of coincidencias) {
    const ps = paginasPorClave.get(c.clave) ?? []
    if (!ps.includes(c.pagina)) ps.push(c.pagina)
    paginasPorClave.set(c.clave, ps)
  }
  const sinPrecio: EntradaPrecio[] = []
  const noEncontrados: EntradaPrecio[] = []
  let colocados = 0
  for (const [clave, entrada] of mapa) {
    if (!paginasPorClave.has(clave)) noEncontrados.push(entrada)
    else if (entrada.precio === null) sinPrecio.push(entrada)
    else colocados++
  }
  const ocurrencias = coincidencias.filter((c) => c.entrada.precio !== null).length
  return { colocados, ocurrencias, sinPrecio, noEncontrados, paginasPorClave }
}
