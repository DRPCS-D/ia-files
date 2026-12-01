import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { firmarToken, verificarToken, type TokenSesion } from './token.js'

const SECRETO = 'secreto-de-prueba'
const ahora = 1_800_000_000
const sesion: TokenSesion = { t: 'sesion', u: 'ANA', r: 'usuario', h: ['pdf-excel'], exp: ahora + 3600 }

describe('token', () => {
  it('firma y verifica', () => {
    const token = firmarToken(sesion, SECRETO)
    expect(verificarToken(token, 'sesion', SECRETO, ahora)).toEqual(sesion)
  })

  it('rechaza firma alterada, otro secreto, tipo distinto o vencido', () => {
    const token = firmarToken(sesion, SECRETO)
    const [cuerpo] = token.split('.')
    const otro = Buffer.from(JSON.stringify({ ...sesion, r: 'admin' })).toString('base64url')
    expect(verificarToken(`${otro}.${token.split('.')[1]}`, 'sesion', SECRETO, ahora)).toBeNull()
    expect(verificarToken(token, 'sesion', 'otro', ahora)).toBeNull()
    expect(verificarToken(token, 'uso', SECRETO, ahora)).toBeNull()
    expect(verificarToken(token, 'sesion', SECRETO, ahora + 7200)).toBeNull()
    expect(verificarToken(`${cuerpo}.`, 'sesion', SECRETO, ahora)).toBeNull()
    expect(verificarToken('basura', 'sesion', SECRETO, ahora)).toBeNull()
  })

  it('acepta tokens con el formato de Apps Script (base64 web-safe sin relleno)', () => {
    // Igual que firmar_ en Code.gs: base64EncodeWebSafe(json) sin "=" + "." + HMAC-SHA256 en base64 web-safe sin "=".
    const json = JSON.stringify({ t: 'sesion', u: 'JOSÉ', r: 'admin', h: ['pdf-excel', 'pdf-precios'], exp: ahora + 60 })
    const cuerpo = Buffer.from(json, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    const firma = createHmac('sha256', SECRETO).update(cuerpo, 'utf8').digest('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    expect(verificarToken(`${cuerpo}.${firma}`, 'sesion', SECRETO, ahora)?.u).toBe('JOSÉ')
  })
})
