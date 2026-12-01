/**
 * De punta a punta con PDFs reales: arma un catálogo con pdf-lib, lo lee con pdf.js (como en el
 * navegador), estampa los precios y vuelve a leer el resultado para comprobar dónde quedaron.
 */
import { PDFDocument, StandardFonts, degrees } from 'pdf-lib'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it } from 'vitest'
import { FORMATO_GUARANIES } from '@/lib/numeros'
import type { ItemTexto } from '@/lib/textoPdf'
import { buscarEnPagina, resumir } from './buscarCodigos'
import { estamparPrecios } from './estamparPrecios'
import { armarHoja, construirMapa } from './lista'

async function leerItems(bytes: Uint8Array): Promise<ItemTexto[][]> {
  const doc = await getDocument({ data: bytes.slice(), useSystemFonts: false }).promise
  const paginas: ItemTexto[][] = []
  for (let p = 1; p <= doc.numPages; p++) {
    const c = await (await doc.getPage(p)).getTextContent()
    paginas.push(c.items.filter((i) => 'str' in i && i.str).map((i) => i as unknown as ItemTexto))
  }
  await doc.loadingTask.destroy()
  return paginas
}

async function catalogo(): Promise<Uint8Array> {
  const pdf = await PDFDocument.create()
  const f = await pdf.embedFont(StandardFonts.Helvetica)
  const p1 = pdf.addPage([595, 842])
  p1.drawText('Catálogo 2026'.replace('á', 'a'), { x: 50, y: 790, size: 20, font: f })
  p1.drawText('AB-100', { x: 50, y: 700, size: 12, font: f })
  p1.drawText('Zapato de cuero', { x: 50, y: 685, size: 9, font: f })
  p1.drawText('Ref: 00123', { x: 300, y: 700, size: 12, font: f })
  // Código pegado al borde derecho: el precio no entra a la derecha y debe ir debajo.
  p1.drawText('ZZ-9', { x: 560, y: 600, size: 10, font: f })
  const p2 = pdf.addPage([842, 595])
  p2.drawText('AB-100', { x: 100, y: 400, size: 14, font: f })
  // Texto rotado 90°.
  p2.drawText('ROT-1', { x: 700, y: 100, size: 12, font: f, rotate: degrees(90) })
  return pdf.save()
}

const lista = armarHoja('Precios', [
  ['Código', 'Precio'],
  ['AB-100', 150000],
  ['123', '25.000'],
  ['ZZ-9', 1000],
  ['ROT-1', 777],
  ['NO-EXISTE', 5],
])!

describe('PDF precios de punta a punta', () => {
  it('encuentra los códigos y escribe los precios junto a ellos', async () => {
    const original = await catalogo()
    const op = { ignorarCeros: true }
    const mapa = construirMapa(lista, 0, 1, op)
    const paginas = await leerItems(original)
    const coincidencias = paginas.flatMap((items, i) => buscarEnPagina(i + 1, items, mapa, op))

    const resumen = resumir(coincidencias, mapa)
    expect(resumen.colocados).toBe(4)
    expect(resumen.ocurrencias).toBe(5)
    expect(resumen.noEncontrados.map((e) => e.codigo)).toEqual(['NO-EXISTE'])

    const ab = coincidencias.find((c) => c.pagina === 1 && c.entrada.codigo === 'AB-100')!
    expect(ab.x).toBeCloseTo(50, 0)
    expect(ab.y).toBeCloseTo(700, 0)
    expect(ab.ancho).toBeGreaterThan(30)

    const salida = await estamparPrecios(original, coincidencias, {
      posicion: 'derecha',
      tamano: null,
      color: '#C00000',
      fondo: true,
      negrita: true,
      formato: FORMATO_GUARANIES,
    })
    const despues = await leerItems(salida)
    const buscar = (pagina: number, texto: string) => despues[pagina - 1].filter((i) => i.str === texto)

    // Página 1: a la derecha de AB-100, en la misma línea.
    const p1 = buscar(1, 'Gs. 150.000')
    expect(p1).toHaveLength(1)
    expect(p1[0].transform[5]).toBeCloseTo(700, 0)
    expect(p1[0].transform[4]).toBeGreaterThan(ab.x + ab.ancho)

    // "Ref: 00123" → precio de "123" después del código.
    const r = buscar(1, 'Gs. 25.000')
    expect(r).toHaveLength(1)
    expect(r[0].transform[4]).toBeGreaterThan(330)

    // ZZ-9 está en el borde: el precio va debajo, corrido a la izquierda para no salirse de la página.
    const zz = buscar(1, 'Gs. 1.000')
    expect(zz).toHaveLength(1)
    expect(zz[0].transform[5]).toBeLessThan(600)
    expect(zz[0].transform[4]).toBeLessThan(560)
    expect(zz[0].transform[4] + zz[0].width).toBeLessThanOrEqual(595.01)

    // Página 2: horizontal y rotado (el precio sigue la dirección del texto).
    expect(buscar(2, 'Gs. 150.000')).toHaveLength(1)
    const rot = buscar(2, 'Gs. 777')
    expect(rot).toHaveLength(1)
    expect(rot[0].transform[4]).toBeCloseTo(700, 0)
    expect(rot[0].transform[5]).toBeGreaterThan(130)
  })
})
