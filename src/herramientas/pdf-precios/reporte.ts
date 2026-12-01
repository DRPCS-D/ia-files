import type { EntradaPrecio, OpcionesCodigo } from './lista'
import { normalizarCodigo } from './lista'
import type { Resumen } from './buscarCodigos'

/** Excel con el detalle: qué códigos recibieron precio, cuáles no tienen precio válido y cuáles no están en el PDF. */
export async function generarReporte(mapa: Map<string, EntradaPrecio>, resumen: Resumen, op: OpcionesCodigo): Promise<Blob> {
  const { default: writeXlsxFile } = await import('write-excel-file/browser')
  const enc = ['Código', 'Precio en la lista', 'Estado', 'Páginas del PDF'].map((value) => ({
    value,
    type: String,
    fontWeight: 'bold' as const,
    backgroundColor: '#E8EAF6',
  }))
  const filas = [...mapa.values()].map((e) => {
    const paginas = resumen.paginasPorClave.get(normalizarCodigo(e.codigo, op)) ?? []
    const estado = !paginas.length ? 'No está en el PDF' : e.precio === null ? 'Sin precio válido' : 'Precio colocado'
    return [
      { type: String, value: e.codigo },
      e.precio === null ? (e.precioTexto ? { type: String, value: e.precioTexto } : null) : { type: Number, value: e.precio },
      { type: String, value: estado },
      paginas.length ? { type: String, value: paginas.join(', ') } : null,
    ]
  })
  return writeXlsxFile([enc, ...filas], {
    sheet: 'Resumen',
    columns: [{ width: 20 }, { width: 18 }, { width: 20 }, { width: 30 }],
    stickyRowsCount: 1,
  }).toBlob()
}
