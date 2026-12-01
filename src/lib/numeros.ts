/**
 * Conversión de textos con números en formatos regionales ("1.234.567", "12,50", "1,234.56",
 * "Gs. 150.000") a número. Devuelve null si el texto no es un número "limpio": así códigos con
 * ceros a la izquierda ("001234"), porcentajes o textos mixtos se quedan como texto.
 */
export function aNumero(valor: unknown): number | null {
  if (typeof valor === 'number') return Number.isFinite(valor) ? valor : null
  if (typeof valor !== 'string') return null
  let s = valor.trim()
  if (!s) return null

  // Símbolos de moneda al principio o al final.
  s = s.replace(/^(?:gs\.?|₲|us\$|usd|\$|€|r\$)\s*/i, '').replace(/\s*(?:gs\.?|₲|usd|\$|€)$/i, '')
  // Espacios internos: solo valen como separador de miles ("1 234 567"). Dos valores separados por un
  // espacio ("2.020 278666") no son un número.
  if (/\s/.test(s)) {
    if (!/^[-+(]?\d{1,3}(?: \d{3})+(?:[.,]\d+)?\)?$/.test(s)) return null
    s = s.replace(/ /g, '')
  }
  let negativo = false
  if (/^\(.*\)$/.test(s)) {
    negativo = true
    s = s.slice(1, -1)
  }
  if (s.startsWith('-')) {
    negativo = !negativo
    s = s.slice(1)
  } else if (s.startsWith('+')) s = s.slice(1)

  if (!/^\d[\d.,]*$/.test(s) || /[.,]$/.test(s)) return null
  // Códigos con ceros a la izquierda ("0012") no son números; "0,5" o "0.25" sí.
  if (/^0\d/.test(s)) return null

  const puntos = (s.match(/\./g) || []).length
  const comas = (s.match(/,/g) || []).length
  let normal: string

  if (puntos && comas) {
    // El último separador que aparece es el decimal.
    const decimal = s.lastIndexOf('.') > s.lastIndexOf(',') ? '.' : ','
    const miles = decimal === '.' ? ',' : '.'
    if (s.split(decimal).length > 2) return null
    if (!gruposDeMilesValidos(s.split(decimal)[0], miles)) return null
    normal = s.split(miles).join('').replace(decimal, '.')
  } else if (puntos || comas) {
    const sep = puntos ? '.' : ','
    const partes = s.split(sep)
    if (partes.length > 2) {
      // Varias veces el mismo separador: son miles.
      if (!gruposDeMilesValidos(s, sep)) return null
      normal = partes.join('')
    } else if (partes[1].length === 3 && partes[0] !== '0') {
      // "1.234" / "1,234": miles (lo habitual en precios sin decimales).
      normal = partes.join('')
    } else {
      normal = partes.join('.')
    }
  } else {
    normal = s
  }

  if (normal.replace('.', '').length > 15) return null // más dígitos de los que Excel guarda exactos
  const n = Number(normal)
  if (!Number.isFinite(n)) return null
  return negativo ? -n : n
}

/** "1.234.567" con sep "." → grupos de 3 tras el primero. */
function gruposDeMilesValidos(entero: string, sep: string): boolean {
  const grupos = entero.split(sep)
  return grupos[0].length >= 1 && grupos[0].length <= 3 && grupos.slice(1).every((g) => /^\d{3}$/.test(g))
}

export interface FormatoPrecio {
  prefijo: string
  sufijo: string
  decimales: number
  separadorMiles: string
  separadorDecimal: string
}

export const FORMATO_GUARANIES: FormatoPrecio = {
  prefijo: 'Gs. ',
  sufijo: '',
  decimales: 0,
  separadorMiles: '.',
  separadorDecimal: ',',
}

/** 150000 → "Gs. 150.000" (según el formato). */
export function formatearPrecio(n: number, f: FormatoPrecio): string {
  const negativo = n < 0
  const fijo = Math.abs(n).toFixed(Math.max(0, Math.min(4, f.decimales)))
  const [entero, decimales] = fijo.split('.')
  const conMiles = entero.replace(/\B(?=(\d{3})+(?!\d))/g, f.separadorMiles)
  return `${negativo ? '-' : ''}${f.prefijo}${conMiles}${decimales ? f.separadorDecimal + decimales : ''}${f.sufijo}`
}
