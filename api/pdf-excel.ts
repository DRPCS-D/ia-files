import { ErrorApi, exigirUso, leerJson, manejar } from './_lib/http.js'
import { pedirJson } from './_lib/openai.js'
import { conRegistro } from './_lib/uso.js'

const MAX_TEXTO = 60_000

const INSTRUCCIONES = `Eres un extractor de tablas. Recibes el texto de UNA página de un PDF digital.
Cada línea del texto es una línea visual de la página; las columnas separadas por espacio grande vienen separadas por " | ".

Tu tarea: detectar TODAS las tablas de datos de la página y devolverlas estructuradas.
Reglas:
- "encabezados": los títulos de columna de la tabla. Si la tabla no tiene encabezados visibles, invéntalos breves y descriptivos (p. ej. "Columna 1") .
- "filas": cada fila con exactamente la misma cantidad de celdas que "encabezados". Usa "" para celdas vacías.
- Copia el contenido tal cual aparece (números, signos, separadores de miles y decimales originales). No calcules, no traduzcas, no inventes datos.
- Si una celda ocupa varias líneas en el texto, únelas con un espacio.
- No incluyas como filas los títulos de página, pies de página, numeración de página ni texto corrido que no forma parte de una tabla.
- Si la página continúa una tabla de la página anterior sin repetir encabezados, usa los "encabezados previos" que se indican.
- "nombre": un título corto para la tabla (el título que tenga en la página, o uno descriptivo).
- Si no hay ninguna tabla, devuelve "tablas": [].`

const ESQUEMA = {
  type: 'object',
  properties: {
    tablas: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          nombre: { type: 'string' },
          encabezados: { type: 'array', items: { type: 'string' } },
          filas: { type: 'array', items: { type: 'array', items: { type: 'string' } } },
        },
        required: ['nombre', 'encabezados', 'filas'],
        additionalProperties: false,
      },
    },
  },
  required: ['tablas'],
  additionalProperties: false,
}

export interface TablaIA {
  nombre: string
  encabezados: string[]
  filas: string[][]
}

/** Extrae las tablas del texto de una página del PDF. */
export const POST = manejar(async (req) => {
  const body = await leerJson<{ usoToken?: unknown; pagina?: unknown; texto?: unknown; encabezadosPrevios?: unknown }>(req)
  const { uso } = exigirUso(req, body.usoToken, 'pdf-excel')

  const texto = String(body.texto ?? '')
  const pagina = Number(body.pagina) || 0
  if (!texto.trim()) return { tablas: [] }
  if (texto.length > MAX_TEXTO) throw new ErrorApi(`La página ${pagina} tiene demasiado texto para procesarla.`, 413)

  const previos = Array.isArray(body.encabezadosPrevios) ? body.encabezadosPrevios.map(String).slice(0, 60) : []
  const entrada =
    (previos.length ? `Encabezados previos (última tabla de la página anterior): ${previos.join(' | ')}\n\n` : '') +
    `Texto de la página ${pagina}:\n${texto}`

  const r = await conRegistro(uso, () =>
    pedirJson<{ tablas: TablaIA[] }>({ instrucciones: INSTRUCCIONES, entrada, nombreEsquema: 'tablas_pagina', esquema: ESQUEMA }),
  )
  return { tablas: r.datos.tablas, tokens: r.tokensEntrada + r.tokensSalida }
})
