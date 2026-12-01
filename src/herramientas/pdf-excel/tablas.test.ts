import { describe, expect, it } from 'vitest'
import { aCelda, incorporarPagina, nombresDeHoja, normalizarTabla, unirTablas, type Tabla } from './tablas'

const t = (nombre: string, encabezados: string[], filas: string[][], paginas = [1]): Tabla => ({ nombre, encabezados, filas, paginas })

describe('normalizarTabla', () => {
  it('rellena y recorta filas al ancho de la tabla, y descarta filas vacías', () => {
    const r = normalizarTabla(t('X', ['A', 'B'], [['1'], ['2', '3', '4'], ['', '']]))
    expect(r?.encabezados).toEqual(['A', 'B', 'Columna 3'])
    expect(r?.filas).toEqual([
      ['1', '', ''],
      ['2', '3', '4'],
    ])
  })

  it('devuelve null si no hay filas', () => {
    expect(normalizarTabla(t('X', ['A'], []))).toBeNull()
  })
})

describe('unirTablas', () => {
  it('une tablas con los mismos encabezados aunque cambien mayúsculas', () => {
    const r = unirTablas([
      t('Productos', ['Código', 'Precio'], [['1', '10']], [1]),
      t('Otra', ['Nombre'], [['x']], [1]),
      t('Productos (cont.)', ['código', 'precio '], [['2', '20']], [2]),
    ])
    expect(r).toHaveLength(2)
    expect(r[0].filas).toEqual([
      ['1', '10'],
      ['2', '20'],
    ])
    expect(r[0].paginas).toEqual([1, 2])
  })

  it('no modifica las tablas originales', () => {
    const a = t('A', ['x'], [['1']])
    unirTablas([a, t('B', ['x'], [['2']])])
    expect(a.filas).toEqual([['1']])
  })
})

describe('nombresDeHoja', () => {
  it('quita caracteres inválidos, recorta a 31 y evita repetidos', () => {
    const r = nombresDeHoja(['Precios/2026', 'Precios/2026', '', 'Un nombre larguísimo que no entra en una hoja'])
    expect(r[0]).toBe('Precios 2026')
    expect(r[1]).toBe('Precios 2026 (2)')
    expect(r[2]).toBe('Tabla 3')
    expect(r[3].length).toBeLessThanOrEqual(31)
  })
})

describe('aCelda', () => {
  it('convierte números y mantiene códigos como texto', () => {
    expect(aCelda('1.500')).toEqual({ type: Number, value: 1500 })
    expect(aCelda('00123')).toEqual({ type: String, value: '00123' })
    expect(aCelda('')).toBeNull()
  })
})

describe('incorporarPagina', () => {
  const pag1 = incorporarPagina([], [{ nombre: 'Stock', encabezados: ['Nro', 'COLOR', 'Precio'], filas: [['1', 'ROJO', '10']], continuaAnterior: false }], 1)

  it('une a la tabla anterior la que continúa en la página siguiente, aunque cambie el nombre', () => {
    const r = incorporarPagina(
      pag1,
      [
        { nombre: 'Inventario', encabezados: ['Nro', 'Color', 'Precio'], filas: [['Nro', 'COLOR', 'Precio'], ['2', 'AZUL', '20']], continuaAnterior: true },
        { nombre: 'Otra', encabezados: ['X'], filas: [['y']], continuaAnterior: false },
      ],
      2,
    )
    expect(r).toHaveLength(2)
    expect(r[0].nombre).toBe('Stock')
    expect(r[0].filas).toEqual([
      ['1', 'ROJO', '10'],
      ['2', 'AZUL', '20'],
    ])
    expect(r[0].paginas).toEqual([1, 2])
    expect(pag1[0].filas).toHaveLength(1) // no modifica lo recibido
  })

  it('si la continuación trae más columnas, amplía la tabla', () => {
    const r = incorporarPagina(pag1, [{ nombre: 'x', encabezados: ['Nro', 'COLOR', 'Precio', 'Obs'], filas: [['2', 'AZUL', '20', 'ok']], continuaAnterior: true }], 2)
    expect(r[0].encabezados).toEqual(['Nro', 'COLOR', 'Precio', 'Obs'])
    expect(r[0].filas).toEqual([
      ['1', 'ROJO', '10', ''],
      ['2', 'AZUL', '20', 'ok'],
    ])
  })

  it('sin tabla previa, "continúa" crea una tabla nueva', () => {
    expect(incorporarPagina([], [{ nombre: 'x', encabezados: ['a'], filas: [['1']], continuaAnterior: true }], 3)).toHaveLength(1)
  })
})
