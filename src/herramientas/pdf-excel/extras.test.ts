/** Títulos y totales del documento: cómo se acumulan, se controlan y quedan en la hoja. */
import { describe, expect, it } from 'vitest'
import { armarHojas } from './generarXlsx'
import { incorporarPagina, unirTablas, verificarTotales, type Tabla, type TablaPagina } from './tablas'

const pagina = (extra: Partial<TablaPagina> = {}): TablaPagina => ({
  nombre: 'Encomiendas',
  encabezados: ['Enc. Número', 'Destinatario', 'Importe'],
  filas: [
    ['7.563.141', 'AR STORE', '80.000'],
    ['7.563.312', 'KAREN NOVEDADES', '140.000'],
  ],
  titulos: ['ENC. A CREDITO', 'ON BRAND & TRADE SA', 'ON BRAND & TRADE SA'],
  totales: [['PAQUETES 2', 'TOTAL', '220.000']],
  continuaAnterior: false,
  ...extra,
})

const una = (extra: Partial<TablaPagina> = {}): Tabla => incorporarPagina([], [pagina(extra)], 1)[0]

describe('títulos y totales', () => {
  it('se guardan aparte de las filas, sin títulos repetidos', () => {
    const t = una()
    expect(t.titulos).toEqual(['ENC. A CREDITO', 'ON BRAND & TRADE SA'])
    expect(t.filas).toHaveLength(2)
    expect(t.totales).toEqual([['PAQUETES 2', 'TOTAL', '220.000']])
  })

  it('una fila de totales corta se completa por la izquierda', () => {
    expect(una({ totales: [['TOTAL', '220.000']] }).totales).toEqual([['', 'TOTAL', '220.000']])
  })

  it('una página que solo trae los totales se agrega a la tabla anterior', () => {
    const antes = incorporarPagina([], [pagina({ totales: [] })], 1)
    const r = incorporarPagina(antes, [pagina({ filas: [], titulos: ['repetido'], continuaAnterior: true })], 2)
    expect(r).toHaveLength(1)
    expect(r[0].filas).toHaveLength(2)
    expect(r[0].totales).toEqual([['PAQUETES 2', 'TOTAL', '220.000']])
    expect(r[0].titulos).toEqual(['ENC. A CREDITO', 'ON BRAND & TRADE SA'])
    expect(r[0].paginas).toEqual([1, 2])
  })

  it('no une filas a una tabla que ya cerró con totales', () => {
    expect(unirTablas([una(), una({ titulos: ['Otro cliente'] })])).toHaveLength(2)
    const r = unirTablas([una({ totales: [] }), una()])
    expect(r).toHaveLength(1)
    expect(r[0].filas).toHaveLength(4)
    expect(r[0].totales).toHaveLength(1)
  })
})

describe('verificarTotales', () => {
  it('confirma que la suma coincide e ignora conteos y columnas sin total', () => {
    expect(verificarTotales(una())).toEqual([{ columna: 'Importe', suma: 220000, total: 220000, coincide: true }])
    // "2" bajo la columna de números de encomienda es un conteo, no una suma.
    expect(verificarTotales(una({ totales: [['2', 'TOTAL', '220.000']] })).map((c) => c.columna)).toEqual(['Importe'])
  })

  it('avisa cuando falta una fila', () => {
    const r = verificarTotales(una({ totales: [['', 'TOTAL', '300.000']] }))
    expect(r).toEqual([{ columna: 'Importe', suma: 220000, total: 300000, coincide: false }])
  })

  it('sin totales no controla nada', () => {
    expect(verificarTotales(una({ totales: [] }))).toEqual([])
  })
})

describe('armarHojas', () => {
  const valores = (data: unknown[]) =>
    (data as ({ value?: unknown } | null)[][]).map((f) => f.map((c) => c?.value ?? ''))

  it('pone títulos arriba y totales abajo, separados de la tabla, con el total como número', () => {
    const [hoja] = armarHojas([una()], true)
    expect(valores(hoja.data)).toEqual([
      ['ENC. A CREDITO'],
      ['ON BRAND & TRADE SA'],
      [],
      ['Enc. Número', 'Destinatario', 'Importe'],
      [7563141, 'AR STORE', 80000],
      [7563312, 'KAREN NOVEDADES', 140000],
      [],
      ['PAQUETES 2', 'TOTAL', 220000],
    ])
    expect(hoja.stickyRowsCount).toBe(4)
  })

  it('sin extras queda solo la tabla', () => {
    const [hoja] = armarHojas([una()], false)
    expect(hoja.data).toHaveLength(3)
    expect(hoja.stickyRowsCount).toBe(1)
  })
})
