import { ErrorApi, exigirUso, leerJson, manejar } from './_lib/http.js'
import { pedirJson } from './_lib/openai.js'
import { conRegistro } from './_lib/uso.js'

const MAX_TEXTO = 60_000

const INSTRUCCIONES = `Eres un extractor de tablas. Recibes el texto de UNA página de un PDF digital.
Cada línea del texto es una línea visual de la página.
Si la página tiene una tabla, sus filas vienen YA ALINEADAS POR COLUMNAS: " | " separa columnas y todas las filas
de la tabla tienen la misma cantidad de columnas. Una celda vacía aparece como nada entre dos " | " (por ejemplo "a |  | c").
Respeta esas posiciones: el valor de la columna N va en la columna N, y una celda vacía queda como "".
Las líneas que no están alineadas (títulos, notas, pies de página) vienen como texto.

Tu tarea: devolver TODAS las tablas de datos de la página.
Reglas:
- "encabezados": los títulos de columna, uno por columna. Si una columna tiene datos pero su título está vacío,
  ponle un nombre corto según su contenido (p. ej. "COLOR"). Si dos columnas tienen el mismo título, diferéncialos
  (p. ej. "DESCRIPCION" y "DESCRIPCION 2").
- "filas": cada fila con exactamente la misma cantidad de celdas que "encabezados".
- Copia el contenido tal cual (números, signos, separadores de miles y decimales originales). No calcules, no traduzcas,
  no inventes datos ni completes celdas vacías.
- No incluyas como filas la fila de títulos, los títulos de página, notas, pies de página ni numeración de página.
- "continuaAnterior": true si la tabla es la continuación de la última tabla de la página anterior (mismas columnas,
  aunque esta página no repita los títulos). En ese caso usa EXACTAMENTE los "encabezados previos" que se indican
  (misma cantidad y mismo orden). Si no, false.
- "nombre": un título corto para la tabla (el que tenga en la página, o uno descriptivo).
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
          continuaAnterior: { type: 'boolean' },
        },
        required: ['nombre', 'encabezados', 'filas', 'continuaAnterior'],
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
  continuaAnterior: boolean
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
    (previos.length
      ? `Encabezados previos (última tabla de la página anterior, ${previos.length} columnas): ${previos.join(' | ')}\n\n`
      : 'No hay tabla en la página anterior.\n\n') +
    `Texto de la página ${pagina}:\n${texto}`

  const r = await conRegistro(uso, () =>
    pedirJson<{ tablas: TablaIA[] }>({ instrucciones: INSTRUCCIONES, entrada, nombreEsquema: 'tablas_pagina', esquema: ESQUEMA }),
  )
  return { tablas: r.datos.tablas, tokens: r.tokensEntrada + r.tokensSalida }
})
