/**
 * Texto que recibe la IA a partir de un PDF real (armado con pdf-lib y leído con pdf.js) con el
 * formato de una lista de stock: letra chica, columnas muy juntas (AÑO y VIN), una columna sin
 * título (COLOR), celdas vacías, una segunda página sin fila de títulos y notas al pie.
 */
import { PDFDocument, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it } from 'vitest'
import { textoParaIA, type ItemTexto } from '@/lib/textoPdf'

const FS = 7.3
// x de cada columna: Nro, INGRESO, MARCA, DESCRIPCION, (COLOR), AÑO, VIN, VIN COMPLETO, CHAPA, PRECIO
const X = [30, 50, 100, 150, 250, 300, 327, 360, 450, 510]
const TITULOS = ['Nro', 'INGRESO', 'MARCA', 'DESCRIPCION', '', 'AÑO', 'VIN', 'VIN COMPLETO', 'CHAPA', 'PRECIO']

function fila(pag: PDFPage, f: PDFFont, y: number, celdas: string[]) {
  celdas.forEach((c, i) => c && pag.drawText(c, { x: X[i], y, size: FS, font: f }))
}

async function stock(): Promise<Uint8Array> {
  const pdf = await PDFDocument.create()
  const f = await pdf.embedFont(StandardFonts.Helvetica)
  const p1 = pdf.addPage([595, 842])
  p1.drawText('LISTA DE USADOS - AL 26/11/2026', { x: 200, y: 800, size: 12, font: f })
  fila(p1, f, 780, TITULOS.map((t) => t.replace('Ñ', 'N')))
  fila(p1, f, 768, ['1', '19/10/2026', 'BMW', 'F850 GS', 'NEGRO', '2.022', 'F10672', 'WB10B0909N6F10672', '340AANZ', '$ 16.500'])
  fila(p1, f, 756, ['2', '20/10/2026', 'BMW', 'G310', 'BLANCO', '2.025', 'B00809', '', '575ABJZ', '$ 8.700'])
  const p2 = pdf.addPage([595, 842])
  fila(p2, f, 800, ['3', '19/11/2026', 'JEEP', 'RENEGADE', 'PLATA', '2.020', '278666', '98861112XLK278666', 'AADZ739', '$ 17.900'])
  fila(p2, f, 788, ['4', '6/11/2026', 'KIA', 'CARENS EX', 'BLANCO', '2.023', '052194', '', 'AANI913', '$ 28.000'])
  ;['OBS: financiacion de motos', 'OBS: amarillos senados', 'OBS: transferencia 50%', 'Verdes: seguro gratis'].forEach((t, i) =>
    p2.drawText(t, { x: 30 + i * 140, y: 700, size: 6, font: f }),
  )
  return pdf.save()
}

async function textos(bytes: Uint8Array): Promise<string[]> {
  const doc = await getDocument({ data: bytes.slice() }).promise
  const res: string[] = []
  for (let p = 1; p <= doc.numPages; p++) {
    const items = (await (await doc.getPage(p)).getTextContent()).items.filter((i) => 'str' in i) as unknown as ItemTexto[]
    res.push(textoParaIA(items))
  }
  await doc.loadingTask.destroy()
  return res
}

describe('texto para la IA de una lista de stock', () => {
  it('separa columnas juntas, marca la columna sin título y las celdas vacías', async () => {
    const [p1, p2] = await textos(await stock())
    const l1 = p1.split('\n')
    expect(l1[0]).toBe('LISTA DE USADOS - AL 26/11/2026')
    expect(l1[1]).toBe('Nro | INGRESO | MARCA | DESCRIPCION |  | ANO | VIN | VIN COMPLETO | CHAPA | PRECIO')
    expect(l1[2]).toBe('1 | 19/10/2026 | BMW | F850 GS | NEGRO | 2.022 | F10672 | WB10B0909N6F10672 | 340AANZ | $ 16.500')
    expect(l1[3]).toBe('2 | 20/10/2026 | BMW | G310 | BLANCO | 2.025 | B00809 |  | 575ABJZ | $ 8.700')

    const l2 = p2.split('\n')
    expect(l2[0]).toBe('3 | 19/11/2026 | JEEP | RENEGADE | PLATA | 2.020 | 278666 | 98861112XLK278666 | AADZ739 | $ 17.900')
    expect(l2[1]).toBe('4 | 6/11/2026 | KIA | CARENS EX | BLANCO | 2.023 | 052194 |  | AANI913 | $ 28.000')
    // Las notas al pie no se mezclan con la tabla.
    expect(l2.slice(2).join(' ')).toContain('OBS: financiacion de motos')
    for (const l of l1.slice(1).concat(l2.slice(0, 2))) expect(l.split(' | ')).toHaveLength(10)
  })
})
