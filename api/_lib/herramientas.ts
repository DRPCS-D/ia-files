/** Ids de herramientas. Deben coincidir con HERRAMIENTAS en apps-script/Code.gs y src/herramientas/ids.ts. */
export const HERRAMIENTAS = ['pdf-excel', 'pdf-precios'] as const
export type HerramientaId = (typeof HERRAMIENTAS)[number]

export function esHerramienta(valor: unknown): valor is HerramientaId {
  return typeof valor === 'string' && (HERRAMIENTAS as readonly string[]).includes(valor)
}
