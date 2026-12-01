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

/**
 * Reconstruye las líneas visuales de una página: agrupa los items por altura, los ordena de
 * izquierda a derecha y separa con " | " los huecos grandes (probables columnas).
 */
export function reconstruirLineas(items: ItemTexto[]): string[] {
  const utiles = items.filter((i) => i.str.trim() !== '' && esHorizontal(i))
  // De arriba hacia abajo (y mayor primero), luego de izquierda a derecha.
  utiles.sort((p, q) => q.transform[5] - p.transform[5] || p.transform[4] - q.transform[4])

  const lineas: ItemTexto[][] = []
  for (const item of utiles) {
    const y = item.transform[5]
    const tolerancia = tamanoFuente(item) * 0.5
    const linea = lineas.find((l) => Math.abs(l[0].transform[5] - y) <= tolerancia)
    if (linea) linea.push(item)
    else lineas.push([item])
  }

  return lineas
    .sort((p, q) => q[0].transform[5] - p[0].transform[5])
    .map((linea) => {
      linea.sort((p, q) => p.transform[4] - q.transform[4])
      let texto = ''
      let finAnterior: number | null = null
      for (const item of linea) {
        const x = item.transform[4]
        const fs = tamanoFuente(item)
        if (finAnterior !== null) {
          const hueco = x - finAnterior
          if (hueco > fs * 1.2) texto += ' | '
          else if (hueco > fs * 0.15 && !texto.endsWith(' ') && !item.str.startsWith(' ')) texto += ' '
        }
        texto += item.str
        finAnterior = Math.max(finAnterior ?? -Infinity, x + item.width)
      }
      return texto.replace(/\s+/g, (m) => (m.includes('|') ? m : ' ')).trim()
    })
    .filter(Boolean)
}
