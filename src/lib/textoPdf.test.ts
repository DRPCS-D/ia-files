import { describe, expect, it } from 'vitest'
import { reconstruirLineas, textoParaIA, type ItemTexto } from './textoPdf'

const item = (str: string, x: number, y: number, fs = 10): ItemTexto => ({
  str,
  transform: [fs, 0, 0, fs, x, y],
  width: str.length * fs * 0.5,
})

describe('reconstruirLineas', () => {
  it('ordena de arriba hacia abajo y separa columnas con |', () => {
    const lineas = reconstruirLineas([
      item('Fila 2', 50, 680),
      item('100', 300, 680),
      item('Código', 50, 700),
      item('Precio', 300, 700),
      item('Fila', 50, 660),
      item('3', 72, 660),
    ])
    expect(lineas).toEqual(['Código | Precio', 'Fila 2 | 100', 'Fila 3'])
  })

  it('agrupa items con pequeñas diferencias de altura en la misma línea', () => {
    expect(reconstruirLineas([item('A', 50, 700), item('B', 300, 701.5)])).toEqual(['A | B'])
  })

  it('ignora texto rotado y vacío', () => {
    const rotado: ItemTexto = { str: 'vertical', transform: [0, 10, -10, 0, 20, 400], width: 40 }
    expect(reconstruirLineas([rotado, item('  ', 10, 10), item('ok', 10, 10)])).toEqual(['ok'])
  })
})

describe('textoParaIA', () => {
  // Tabla de 4 columnas: A (x 50), B (x 120, sin título), C (x 200), D (x 300).
  const fila = (y: number, valores: (string | null)[]) =>
    valores.flatMap((v, i) => (v === null ? [] : [item(v, [50, 120, 200, 300][i], y)]))

  it('alinea las filas a las mismas columnas y deja vacías las celdas que faltan', () => {
    const texto = textoParaIA([
      item('TITULO DE LA LISTA', 120, 760, 14),
      ...fila(740, ['Nro', null, 'Codigo', 'Precio']),
      ...fila(720, ['1', 'ROJO', 'AB-1', '$ 100']),
      ...fila(700, ['2', 'AZUL', null, '$ 200']),
      ...fila(680, ['3', 'GRIS', 'AB-3', '$ 300']),
      item('Nota: precios sujetos a cambio sin previo aviso de ningun tipo', 40, 600),
    ])
    expect(texto.split('\n')).toEqual([
      'TITULO DE LA LISTA',
      'Nro |  | Codigo | Precio',
      '1 | ROJO | AB-1 | $ 100',
      '2 | AZUL |  | $ 200',
      '3 | GRIS | AB-3 | $ 300',
      'Nota: precios sujetos a cambio sin previo aviso de ningun tipo',
    ])
  })

  it('sin tabla devuelve las líneas como texto', () => {
    expect(textoParaIA([item('Hola', 50, 700), item('mundo', 50, 680)])).toBe('Hola\nmundo')
  })
})
