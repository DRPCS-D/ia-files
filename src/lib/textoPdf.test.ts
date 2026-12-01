import { describe, expect, it } from 'vitest'
import { reconstruirLineas, type ItemTexto } from './textoPdf'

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
