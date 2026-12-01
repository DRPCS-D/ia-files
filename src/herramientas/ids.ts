/** Ids de herramientas. Deben coincidir con HERRAMIENTAS en apps-script/Code.gs y api/_lib/herramientas.ts. */
export const HERRAMIENTAS_IDS = ['pdf-excel', 'pdf-precios'] as const
export type HerramientaId = (typeof HERRAMIENTAS_IDS)[number]
