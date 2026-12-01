import { aCelda, columnasNumericas, nombresDeHoja, type Tabla } from './tablas'

/** Arma el .xlsx: una hoja por tabla, encabezados en negrita y fila 1 fija. */
export async function generarXlsx(tablas: Tabla[]): Promise<Blob> {
  const { default: writeXlsxFile } = await import('write-excel-file/browser')
  const nombres = nombresDeHoja(tablas.map((t) => t.nombre))

  const hojas = tablas.map((t, i) => {
    const encabezado = t.encabezados.map((e) => ({ value: e, type: String, fontWeight: 'bold' as const, backgroundColor: '#E8EAF6' }))
    const numericas = columnasNumericas(t)
    const filas = t.filas.map((f) => f.map((v, c) => aCelda(v, numericas[c])))
    const anchos = t.encabezados.map((e, c) => {
      const max = Math.max(e.length, ...t.filas.slice(0, 200).map((f) => (f[c] ?? '').length))
      return { width: Math.min(60, Math.max(8, max + 2)) }
    })
    return { sheet: nombres[i], data: [encabezado, ...filas], columns: anchos, stickyRowsCount: 1 }
  })

  return writeXlsxFile(hojas).toBlob()
}
