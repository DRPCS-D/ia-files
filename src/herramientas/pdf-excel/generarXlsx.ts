import { aCelda, columnasNumericas, nombresDeHoja, type Tabla } from './tablas'

/**
 * Arma las hojas del .xlsx, una por tabla. Con `conExtras` van los títulos arriba y los totales
 * abajo, separados de la tabla por una fila vacía para que ordenar o filtrar no los arrastre.
 */
export function armarHojas(tablas: Tabla[], conExtras: boolean) {
  const nombres = nombresDeHoja(tablas.map((t) => t.nombre))

  return tablas.map((t, i) => {
    const titulos = conExtras ? (t.titulos ?? []) : []
    const totales = conExtras ? (t.totales ?? []) : []
    const encabezado = t.encabezados.map((e) => ({ value: e, type: String, fontWeight: 'bold' as const, backgroundColor: '#E8EAF6' }))
    const numericas = columnasNumericas(t)
    const filas = t.filas.map((f) => f.map((v, c) => aCelda(v, numericas[c])))

    const arriba = titulos.length
      ? [...titulos.map((texto, k) => [{ value: texto, type: String, fontWeight: k === 0 ? ('bold' as const) : undefined }]), []]
      : []
    const abajo = totales.length
      ? [
          [],
          ...totales.map((f) =>
            f.map((v) => {
              const celda = aCelda(v, true)
              return celda && { ...celda, fontWeight: 'bold' as const }
            }),
          ),
        ]
      : []

    const anchos = t.encabezados.map((e, c) => {
      const largos = [...t.filas.slice(0, 200), ...totales].map((f) => (f[c] ?? '').length)
      return { width: Math.min(60, Math.max(8, Math.max(e.length, ...largos) + 2)) }
    })
    return {
      sheet: nombres[i],
      data: [...arriba, encabezado, ...filas, ...abajo],
      columns: anchos,
      // Quedan fijos los títulos y la fila de encabezados.
      stickyRowsCount: arriba.length + 1,
    }
  })
}

export async function generarXlsx(tablas: Tabla[], conExtras = true): Promise<Blob> {
  const { default: writeXlsxFile } = await import('write-excel-file/browser')
  return writeXlsxFile(armarHojas(tablas, conExtras)).toBlob()
}
