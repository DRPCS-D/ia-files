/** Escribe los precios sobre el PDF original con pdf-lib (en el navegador). */
import { degrees, PDFDocument, rgb, StandardFonts } from 'pdf-lib'
import { formatearPrecio, type FormatoPrecio } from '@/lib/numeros'
import type { Coincidencia } from './buscarCodigos'

export type Posicion = 'derecha' | 'abajo' | 'arriba'

export interface OpcionesEstampado {
  posicion: Posicion
  /** null = mismo tamaño que el código. */
  tamano: number | null
  /** '#RRGGBB' */
  color: string
  /** Fondo blanco detrás del precio, para que se lea sobre fotos o colores. */
  fondo: boolean
  negrita: boolean
  formato: FormatoPrecio
}

function aRgb(hex: string) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex)
  if (!m) return rgb(0.8, 0, 0)
  return rgb(parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255)
}

/** Las fuentes estándar solo codifican WinAnsi: se quita lo que no se pueda escribir (p. ej. "₲"). */
export function textoSeguro(texto: string): string {
  return [...texto].filter((ch) => ch.charCodeAt(0) >= 0x20 && ch.charCodeAt(0) <= 0xff).join('')
}

/**
 * Si el texto que empieza en `p` y avanza `ancho` en la dirección (ux, uy) se sale de la página,
 * lo corre hacia atrás lo justo para que termine en el borde (sin pasar de su propio ancho).
 */
export function dentroDeLaPagina(
  p: { x: number; y: number },
  ux: number,
  uy: number,
  ancho: number,
  pagina: { x: number; y: number; width: number; height: number },
): { x: number; y: number } {
  // Unos puntos de margen con el borde (y por diferencias de métrica entre visores).
  const m = Math.min(4, pagina.width / 10)
  const caja = { x: pagina.x + m, y: pagina.y + m, width: pagina.width - 2 * m, height: pagina.height - 2 * m }
  const fin = { x: p.x + ux * ancho, y: p.y + uy * ancho }
  let t = 0
  if (ux > 1e-6 && fin.x > caja.x + caja.width) t = Math.max(t, (fin.x - (caja.x + caja.width)) / ux)
  if (ux < -1e-6 && fin.x < caja.x) t = Math.max(t, (fin.x - caja.x) / ux)
  if (uy > 1e-6 && fin.y > caja.y + caja.height) t = Math.max(t, (fin.y - (caja.y + caja.height)) / uy)
  if (uy < -1e-6 && fin.y < caja.y) t = Math.max(t, (fin.y - caja.y) / uy)
  t = Math.min(t, ancho)
  return { x: p.x - ux * t, y: p.y - uy * t }
}

export async function estamparPrecios(
  pdfOriginal: Uint8Array,
  coincidencias: Coincidencia[],
  op: OpcionesEstampado,
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfOriginal, { ignoreEncryption: true })
  const fuente = await doc.embedFont(op.negrita ? StandardFonts.HelveticaBold : StandardFonts.Helvetica)
  const color = aRgb(op.color)
  const paginas = doc.getPages()

  for (const c of coincidencias) {
    if (c.entrada.precio === null) continue
    const pagina = paginas[c.pagina - 1]
    if (!pagina) continue
    const texto = textoSeguro(formatearPrecio(c.entrada.precio, op.formato))
    if (!texto) continue
    const size = op.tamano ?? Math.max(5, Math.min(c.tamano, 40))
    const anchoTexto = fuente.widthOfTextAtSize(texto, size)
    // u: dirección de la línea base; v: "hacia arriba" del texto.
    const { ux, uy } = c
    const vx = -uy
    const vy = ux
    const caja = pagina.getCropBox()
    const dentro = (x: number, y: number) =>
      x >= caja.x && x <= caja.x + caja.width && y >= caja.y && y <= caja.y + caja.height

    const enDireccion = (du: number, dv: number) => ({ x: c.x + ux * du + vx * dv, y: c.y + uy * du + vy * dv })
    let p
    if (op.posicion === 'derecha') {
      p = enDireccion(c.ancho + size * 0.4, 0)
      const fin = { x: p.x + ux * anchoTexto, y: p.y + uy * anchoTexto }
      // Si no entra a la derecha, va debajo del código.
      if (!dentro(fin.x, fin.y)) p = enDireccion(0, -size * 1.15)
    } else if (op.posicion === 'abajo') {
      p = enDireccion(0, -Math.max(size, c.tamano) * 1.15)
    } else {
      p = enDireccion(0, c.tamano * 1.1)
    }
    p = dentroDeLaPagina(p, ux, uy, anchoTexto, caja)

    const angulo = degrees((Math.atan2(uy, ux) * 180) / Math.PI)
    if (op.fondo) {
      const margen = size * 0.15
      const origen = { x: p.x - ux * margen - vx * size * 0.25, y: p.y - uy * margen - vy * size * 0.25 }
      pagina.drawRectangle({
        x: origen.x,
        y: origen.y,
        width: anchoTexto + margen * 2,
        height: size * 1.15,
        color: rgb(1, 1, 1),
        opacity: 0.9,
        rotate: angulo,
      })
    }
    pagina.drawText(texto, { x: p.x, y: p.y, size, font: fuente, color, rotate: angulo })
  }

  return doc.save()
}
