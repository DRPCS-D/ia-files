import { llamarAppsScript } from './appsScript.js'
import type { Consumo } from './openai.js'
import type { TokenUso } from './token.js'

/** Suma tokens y costo al uso. Si falla no se interrumpe la respuesta al usuario. */
async function sumarTokens(uso: TokenUso, consumo: Consumo): Promise<void> {
  try {
    await llamarAppsScript('sumarTokens', { usoId: uso.id, usuario: uso.u, ...consumo })
  } catch (e) {
    console.error('sumarTokens', e)
  }
}

/**
 * Ejecuta una llamada a la IA dentro de un uso: primero la cuenta en el historial (Apps Script
 * rechaza si el uso ya terminó o se pasó del máximo de llamadas) y después suma los tokens,
 * también cuando la IA cobró pero devolvió algo inservible.
 */
export async function conRegistro<T extends Consumo>(uso: TokenUso, fn: () => Promise<T>): Promise<T> {
  await llamarAppsScript('consumirLlamada', { usoId: uso.id, usuario: uso.u })
  try {
    const r = await fn()
    await sumarTokens(uso, r)
    return r
  } catch (e) {
    const parcial = (e as { uso?: Consumo }).uso
    if (parcial) await sumarTokens(uso, parcial)
    throw e
  }
}
