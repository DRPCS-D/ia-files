import { describe, expect, it } from 'vitest'
import type { ItemTexto } from '@/lib/textoPdf'
import { buscarEnPagina, resumir } from './buscarCodigos'
import { armarHoja, construirMapa, detectarColumnas, normalizarCodigo } from './lista'

const op = { ignorarCeros: true }
const item = (str: string, x: number, y: number, fs = 10): ItemTexto => ({
  str,
  transform: [fs, 0, 0, fs, x, y],
  width: str.length * 5,
})

const hoja = armarHoja('Lista', [
  ['Lista de precios'],
  ['Código', 'Descripción', 'Precio venta'],
  ['AB-100', 'Zapato', 150000],
  ['123', 'Media', '25.000'],
  ['ZZ-9', 'No está', 1000],
  ['SP-1', 'Sin precio', 'consultar'],
])!

describe('lista', () => {
  it('encuentra la fila de encabezados', () => {
    expect(hoja.encabezados).toEqual(['Código', 'Descripción', 'Precio venta'])
    expect(hoja.filas).toHaveLength(4)
  })

  it('detecta columnas por nombre', () => {
    expect(detectarColumnas(hoja.encabezados)).toEqual({ colCodigo: 0, colPrecio: 2 })
    expect(detectarColumnas(['SKU', 'Nombre', 'Costo', 'PVP'])).toEqual({ colCodigo: 0, colPrecio: 3 })
    expect(detectarColumnas(['A', 'B'])).toEqual({ colCodigo: -1, colPrecio: -1 })
  })

  it('normaliza códigos', () => {
    expect(normalizarCodigo(' ab 100 ', op)).toBe('AB100')
    expect(normalizarCodigo('000123', op)).toBe('123')
    expect(normalizarCodigo('000123', { ignorarCeros: false })).toBe('000123')
    expect(normalizarCodigo('0', op)).toBe('0')
  })
})

describe('buscarEnPagina', () => {
  const mapa = construirMapa(hoja, 0, 2, op)

  it('encuentra códigos sueltos y dentro de un texto, con su posición', () => {
    const r = buscarEnPagina(
      1,
      [item('AB-100', 100, 500), item('Cód: 00123.', 100, 400), item('Otro texto', 100, 300)],
      mapa,
      op,
    )
    expect(r.map((c) => c.entrada.codigo)).toEqual(['AB-100', '123'])
    expect(r[0]).toMatchObject({ x: 100, y: 500, ancho: 30 })
    // "00123" empieza en el carácter 5 de "Cód: 00123." → 5 * 5 unidades.
    expect(r[1].x).toBe(125)
    expect(r[1].ancho).toBe(25)
  })

  it('no confunde un código con parte de otro', () => {
    expect(buscarEnPagina(1, [item('AB-1000', 0, 0), item('X123', 0, 0)], mapa, op)).toEqual([])
  })

  it('resume colocados, sin precio y no encontrados', () => {
    const coincidencias = buscarEnPagina(2, [item('AB-100', 0, 0), item('SP-1', 0, 0), item('AB-100', 0, 50)], mapa, op)
    const r = resumir(coincidencias, mapa)
    expect(r.colocados).toBe(1)
    expect(r.ocurrencias).toBe(2)
    expect(r.sinPrecio.map((e) => e.codigo)).toEqual(['SP-1'])
    expect(r.noEncontrados.map((e) => e.codigo)).toEqual(['123', 'ZZ-9'])
    expect(r.paginasPorClave.get('AB-100')).toEqual([2])
  })
})
