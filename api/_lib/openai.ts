import OpenAI from 'openai'
import { ErrorApi } from './http.js'

let cliente: OpenAI | null = null

function openai(): OpenAI {
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) throw new ErrorApi('El servidor no está configurado (falta OPENAI_API_KEY).', 500)
  cliente ??= new OpenAI({ apiKey })
  return cliente
}

export const modelo = () => process.env.OPENAI_MODEL || 'gpt-4.1-mini'

export interface Consumo {
  tokensEntrada: number
  tokensSalida: number
  /** USD estimado, con los precios de OPENAI_PRECIO_ENTRADA_1M / OPENAI_PRECIO_SALIDA_1M. */
  costo: number
}

export interface ResultadoIA<T> extends Consumo {
  datos: T
}

/** Precio en USD por millón de tokens (por defecto, los de gpt-4.1-mini). */
function precio(nombre: string, defecto: number): number {
  const crudo = process.env[nombre]
  const n = Number(crudo)
  return crudo !== undefined && crudo !== '' && Number.isFinite(n) && n >= 0 ? n : defecto
}

export function costoEstimado(entrada: number, salida: number): number {
  return (entrada * precio('OPENAI_PRECIO_ENTRADA_1M', 0.4) + salida * precio('OPENAI_PRECIO_SALIDA_1M', 1.6)) / 1_000_000
}

/** ErrorApi que además lleva lo gastado, para registrarlo aunque la respuesta no sirva. */
function errorConConsumo(mensaje: string, consumo: Consumo) {
  return Object.assign(new ErrorApi(mensaje, 502), { uso: consumo })
}

/** Llama a la Responses API con salida estructurada (JSON schema estricto). */
export async function pedirJson<T>(opciones: {
  instrucciones: string
  entrada: string
  nombreEsquema: string
  esquema: Record<string, unknown>
  maxTokens?: number
}): Promise<ResultadoIA<T>> {
  let respuesta
  try {
    respuesta = await openai().responses.create({
      model: modelo(),
      instructions: opciones.instrucciones,
      input: opciones.entrada,
      max_output_tokens: opciones.maxTokens ?? 16_000,
      text: {
        format: { type: 'json_schema', name: opciones.nombreEsquema, schema: opciones.esquema, strict: true },
      },
    })
  } catch (e) {
    console.error('OpenAI', e)
    const estado = (e as { status?: number }).status
    if (estado === 429) throw new ErrorApi('El servicio de IA está saturado o sin saldo. Intenta en unos minutos.', 503)
    throw new ErrorApi('El servicio de IA no respondió correctamente.', 502)
  }

  const tokensEntrada = respuesta.usage?.input_tokens ?? 0
  const tokensSalida = respuesta.usage?.output_tokens ?? 0
  const consumo: Consumo = { tokensEntrada, tokensSalida, costo: costoEstimado(tokensEntrada, tokensSalida) }
  if (respuesta.status === 'incomplete') {
    throw errorConConsumo('La respuesta de la IA quedó incompleta (página demasiado grande).', consumo)
  }
  try {
    return { datos: JSON.parse(respuesta.output_text) as T, ...consumo }
  } catch {
    throw errorConConsumo('La IA devolvió un formato inesperado.', consumo)
  }
}
