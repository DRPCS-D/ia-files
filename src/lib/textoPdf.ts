/**
 * Lógica pura sobre el texto de un PDF (sin pdf.js), para poder probarla con vitest.
 * Coordenadas en el espacio de usuario del PDF (origen abajo a la izquierda), que es el mismo
 * que usa pdf-lib para dibujar.
 */

export interface ItemTexto {
  str: string
  /** Matriz de texto [a, b, c, d, e, f]: (e, f) es el origen de la línea base. */
  transform: number[]
  /** Ancho del texto a lo largo de la línea base, en unidades de usuario. */
  width: number
}

/** Tamaño de letra aproximado (escala vertical de la matriz). */
export function tamanoFuente(item: ItemTexto): number {
  const [, , c, d] = item.transform
  return Math.hypot(c, d) || 10
}

/** ¿El texto está horizontal (sin rotar)? */
export function esHorizontal(item: ItemTexto): boolean {
  const [a, b] = item.transform
  return Math.abs(b) < 1e-3 && a > 0
}

/** Un bloque de texto continuo dentro de una línea (una celda, si la línea es de una tabla). */
export interface Celda {
  texto: string
  x0: number
  x1: number
}

export interface Linea {
  y: number
  celdas: Celda[]
}

/**
 * Hueco horizontal (en tamaños de letra) a partir del cual dos textos de la misma línea son
 * celdas distintas. Un espacio normal mide ~0,25–0,3; columnas pegadas de tablas densas, ~1.
 */
const HUECO_CELDA = 0.7
/** Hueco mínimo para poner un espacio entre dos textos de la misma celda. */
const HUECO_ESPACIO = 0.15

/**
 * Agrupa los items en líneas visuales (de arriba hacia abajo) y, dentro de cada línea, en celdas
 * separadas por huecos mayores que un espacio.
 */
export function agruparLineas(items: ItemTexto[]): Linea[] {
  const utiles = items.filter((i) => i.str.trim() !== '' && esHorizontal(i))
  utiles.sort((p, q) => q.transform[5] - p.transform[5] || p.transform[4] - q.transform[4])

  const grupos: ItemTexto[][] = []
  for (const item of utiles) {
    const y = item.transform[5]
    const tolerancia = tamanoFuente(item) * 0.5
    const grupo = grupos.find((l) => Math.abs(l[0].transform[5] - y) <= tolerancia)
    if (grupo) grupo.push(item)
    else grupos.push([item])
  }

  return grupos
    .sort((p, q) => q[0].transform[5] - p[0].transform[5])
    .map((grupo) => {
      grupo.sort((p, q) => p.transform[4] - q.transform[4])
      const celdas: Celda[] = []
      let actual: Celda | null = null
      for (const item of grupo) {
        const x = item.transform[4]
        const fs = tamanoFuente(item)
        const hueco = actual ? x - actual.x1 : Infinity
        if (!actual || hueco > fs * HUECO_CELDA) {
          actual = { texto: item.str, x0: x, x1: x + item.width }
          celdas.push(actual)
        } else {
          const espacio = hueco > fs * HUECO_ESPACIO && !actual.texto.endsWith(' ') && !item.str.startsWith(' ')
          actual.texto += (espacio ? ' ' : '') + item.str
          actual.x1 = Math.max(actual.x1, x + item.width)
        }
      }
      for (const c of celdas) c.texto = c.texto.replace(/\s+/g, ' ').trim()
      return { y: grupo[0].transform[5], celdas: celdas.filter((c) => c.texto) }
    })
    .filter((l) => l.celdas.length > 0)
}

/** Líneas como texto, con " | " entre celdas. */
export function reconstruirLineas(items: ItemTexto[]): string[] {
  return agruparLineas(items).map((l) => l.celdas.map((c) => c.texto).join(' | '))
}

/**
 * Columnas de la tabla de la página: se toman las líneas con muchas celdas (las filas de la
 * tabla, no títulos ni notas al pie) y se unen los rangos horizontales que se superponen.
 */
export function detectarColumnas(lineas: Linea[]): { x0: number; x1: number }[] | null {
  const max = Math.max(0, ...lineas.map((l) => l.celdas.length))
  if (max < 3) return null
  const filas = lineas.filter((l) => l.celdas.length >= Math.max(3, Math.ceil(max * 0.5)))
  if (filas.length < 2) return null

  const rangos = filas.flatMap((l) => l.celdas.map((c) => ({ x0: c.x0, x1: c.x1 }))).sort((a, b) => a.x0 - b.x0)
  const columnas: { x0: number; x1: number }[] = []
  for (const r of rangos) {
    const ultima = columnas[columnas.length - 1]
    if (ultima && r.x0 < ultima.x1 - 0.5) ultima.x1 = Math.max(ultima.x1, r.x1)
    else columnas.push({ ...r })
  }
  return columnas.length >= 3 ? columnas : null
}

/** Índices de las columnas que toca una celda. */
function columnasDe(c: Celda, columnas: { x0: number; x1: number }[]): number[] {
  const res: number[] = []
  columnas.forEach((col, i) => {
    if (c.x0 < col.x1 - 0.5 && c.x1 > col.x0 + 0.5) res.push(i)
  })
  return res
}

/**
 * Texto de una página para la IA. Si la página tiene una tabla, sus filas salen alineadas a las
 * mismas columnas (" | " entre columnas, nada entre dos " | " si la celda está vacía), así una
 * celda vacía no corre los valores de la derecha. El resto de las líneas sale como texto.
 */
export function textoParaIA(items: ItemTexto[]): string {
  const lineas = agruparLineas(items)
  const columnas = detectarColumnas(lineas)
  const comoTexto = (l: Linea) => l.celdas.map((c) => c.texto).join(' | ')
  if (!columnas) return lineas.map(comoTexto).join('\n')

  let alineadas = 0
  let choques = 0
  const salida = lineas.map((l) => {
    const posiciones = l.celdas.map((c) => columnasDe(c, columnas))
    // Títulos o notas que cruzan varias columnas (o fuera de la tabla) van como texto.
    if (l.celdas.length < 2 || posiciones.some((p) => p.length !== 1)) return comoTexto(l)
    const fila = columnas.map(() => '')
    l.celdas.forEach((c, i) => {
      const col = posiciones[i][0]
      if (fila[col]) choques++
      fila[col] = fila[col] ? `${fila[col]} ${c.texto}` : c.texto
    })
    alineadas++
    return fila.join(' | ')
  })
  // Si las columnas no cuadran (muchas celdas caen en la misma), mejor el texto sin alinear.
  if (choques > alineadas * 0.2) return lineas.map(comoTexto).join('\n')
  return salida.join('\n')
}
