import { describe, expect, it } from 'vitest'
import { aNumero, formatearPrecio, FORMATO_GUARANIES } from './numeros'

describe('aNumero', () => {
  it.each([
    ['150.000', 150000],
    ['1.234.567', 1234567],
    ['12,50', 12.5],
    ['1.234,56', 1234.56],
    ['1,234.56', 1234.56],
    ['1,234', 1234],
    ['1.5', 1.5],
    ['0,25', 0.25],
    ['0.250', 0.25],
    ['Gs. 150.000', 150000],
    ['₲ 99.900', 99900],
    ['$ 12.99', 12.99],
    ['-1.000', -1000],
    ['(500)', -500],
    ['42', 42],
    [42, 42],
  ])('%s → %s', (entrada, esperado) => {
    expect(aNumero(entrada)).toBe(esperado)
  })

  it('acepta espacios como separador de miles', () => {
    expect(aNumero('1 234 567')).toBe(1234567)
    expect(aNumero('Gs. 1 500 000')).toBe(1500000)
  })

  it.each(['', 'abc', '001234', '12%', '1.2.3', '12-34', 'A123', '1.234,5,6', '12.', '1234567890123456', '2.020 278666', '2023 903170', '12 5'])('%s no es número', (s) => {
    expect(aNumero(s)).toBeNull()
  })
})

describe('formatearPrecio', () => {
  it('guaraníes sin decimales', () => {
    expect(formatearPrecio(150000, FORMATO_GUARANIES)).toBe('Gs. 150.000')
    expect(formatearPrecio(1234567.6, FORMATO_GUARANIES)).toBe('Gs. 1.234.568')
    expect(formatearPrecio(500, FORMATO_GUARANIES)).toBe('Gs. 500')
  })

  it('con decimales y otro separador', () => {
    expect(formatearPrecio(1234.5, { prefijo: '$', sufijo: '', decimales: 2, separadorMiles: ',', separadorDecimal: '.' })).toBe(
      '$1,234.50',
    )
  })
})
