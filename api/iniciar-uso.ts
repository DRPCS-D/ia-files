import { llamarAppsScript } from './_lib/appsScript.js'
import { esHerramienta } from './_lib/herramientas.js'
import { ErrorApi, exigirSesion, leerJson, manejar, sessionSecret } from './_lib/http.js'
import { firmarToken } from './_lib/token.js'

/** Un uso dura como máximo esto (para terminar de procesar un archivo grande). */
const DURACION_USO_SEG = 2 * 3600

/**
 * Reserva un uso de una herramienta. Apps Script comprueba usuario activo, permiso y límite
 * mensual y crea la fila "en_proceso" del historial. Devuelve un token de uso firmado que
 * exigen los endpoints que llaman a la IA.
 */
export const POST = manejar(async (req) => {
  const sesion = exigirSesion(req)
  const body = await leerJson<{ herramienta?: unknown; archivo?: unknown; paginas?: unknown }>(req)
  if (!esHerramienta(body.herramienta)) throw new ErrorApi('Herramienta desconocida.')
  // El permiso a la herramienta lo comprueba Apps Script con los datos actuales del usuario
  // (no los del token), así un permiso dado o quitado por el admin vale al instante.

  const r = await llamarAppsScript<{ usoId: string; usuario: string; consumo: unknown }>('iniciarUso', {
    usuario: sesion.u,
    herramienta: body.herramienta,
    archivo: String(body.archivo ?? '').slice(0, 200),
    paginas: Number(body.paginas) || 0,
  })

  const usoToken = firmarToken(
    { t: 'uso', id: r.usoId, u: r.usuario, h: body.herramienta, exp: Math.floor(Date.now() / 1000) + DURACION_USO_SEG },
    sessionSecret(),
  )
  return { usoToken, consumo: r.consumo }
})
