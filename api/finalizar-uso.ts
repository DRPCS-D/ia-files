import { llamarAppsScript } from './_lib/appsScript.js'
import { ErrorApi, exigirSesion, leerJson, manejar, sessionSecret } from './_lib/http.js'
import { verificarToken, type TokenUso } from './_lib/token.js'

/** Cierra un uso como "ok" o "error" (los de error no cuentan para el límite). Solo se cierra una vez. */
export const POST = manejar(async (req) => {
  const sesion = exigirSesion(req)
  const body = await leerJson<{ usoToken?: unknown; estado?: unknown; detalle?: unknown }>(req)
  // Se acepta un token de uso vencido: cerrar tarde un uso no da nada nuevo, solo deja el historial en orden.
  const uso = verificarToken<TokenUso>(String(body.usoToken ?? ''), 'uso', sessionSecret(), 0)
  if (!uso || uso.u.toUpperCase() !== sesion.u.toUpperCase()) throw new ErrorApi('Uso no válido.', 403, 'USO')

  await llamarAppsScript('finalizarUso', {
    usoId: uso.id,
    usuario: uso.u,
    estado: body.estado === 'ok' ? 'ok' : 'error',
    detalle: String(body.detalle ?? '').slice(0, 500),
  })
  return {}
})
