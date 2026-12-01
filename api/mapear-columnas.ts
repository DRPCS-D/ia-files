import { exigirUso, leerJson, manejar } from './_lib/http.js'
import { pedirJson } from './_lib/openai.js'
import { conRegistro } from './_lib/uso.js'

const INSTRUCCIONES = `Recibes los encabezados y algunas filas de ejemplo de una lista de precios en Excel.
Identifica:
- colCodigo: el índice (desde 0) de la columna con el código / SKU / referencia / artículo del producto.
- colPrecio: el índice (desde 0) de la columna con el precio de venta (si hay varios precios, el de venta al público).
Usa -1 si no existe esa columna. Responde solo con el JSON pedido.`

const ESQUEMA = {
  type: 'object',
  properties: {
    colCodigo: { type: 'integer' },
    colPrecio: { type: 'integer' },
  },
  required: ['colCodigo', 'colPrecio'],
  additionalProperties: false,
}

/** Sugiere qué columnas de la lista de precios son el código y el precio. */
export const POST = manejar(async (req) => {
  const body = await leerJson<{ usoToken?: unknown; encabezados?: unknown; muestra?: unknown }>(req)
  const { uso } = exigirUso(req, body.usoToken, 'pdf-precios')

  const encabezados = Array.isArray(body.encabezados) ? body.encabezados.map((e) => String(e).slice(0, 80)).slice(0, 60) : []
  const muestra = Array.isArray(body.muestra)
    ? body.muestra.slice(0, 8).map((f) => (Array.isArray(f) ? f.slice(0, 60).map((c) => String(c).slice(0, 80)) : []))
    : []
  const entrada =
    'Encabezados:\n' +
    encabezados.map((e, i) => `${i}: ${e}`).join('\n') +
    '\n\nFilas de ejemplo:\n' +
    muestra.map((f) => f.join(' | ')).join('\n')

  const r = await conRegistro(uso, () =>
    pedirJson<{ colCodigo: number; colPrecio: number }>({
      instrucciones: INSTRUCCIONES,
      entrada,
      nombreEsquema: 'mapeo_columnas',
      esquema: ESQUEMA,
      maxTokens: 200,
    }),
  )
  const valido = (n: number) => (Number.isInteger(n) && n >= 0 && n < encabezados.length ? n : -1)
  return { colCodigo: valido(r.datos.colCodigo), colPrecio: valido(r.datos.colPrecio) }
})
