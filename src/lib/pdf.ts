/**
 * Carga de PDFs con pdf.js (en el navegador, sin subir el archivo a ningún servidor).
 */
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { ItemTexto } from './textoPdf'

let pdfjs: typeof import('pdfjs-dist') | null = null

async function cargarPdfjs() {
  if (!pdfjs) {
    const [modulo, worker] = await Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ])
    modulo.GlobalWorkerOptions.workerSrc = worker.default
    pdfjs = modulo
  }
  return pdfjs
}

/** Abre un PDF. Se le pasa una copia de los bytes: pdf.js se queda con el buffer que recibe. */
export async function abrirPdf(bytes: Uint8Array): Promise<PDFDocumentProxy> {
  const lib = await cargarPdfjs()
  try {
    return await lib.getDocument({ data: bytes.slice() }).promise
  } catch (e) {
    const nombre = (e as { name?: string }).name
    if (nombre === 'PasswordException') throw new Error('El PDF está protegido con contraseña.')
    throw new Error('No se pudo leer el PDF. ¿Es un archivo PDF válido?')
  }
}

/** Items de texto de una página (número desde 1). */
export async function itemsDePagina(doc: PDFDocumentProxy, numero: number): Promise<ItemTexto[]> {
  const pagina = await doc.getPage(numero)
  const contenido = await pagina.getTextContent()
  const items: ItemTexto[] = []
  for (const it of contenido.items) {
    if ('str' in it && it.str) items.push({ str: it.str, transform: it.transform as number[], width: it.width })
  }
  pagina.cleanup()
  return items
}

/** Libera el documento y su worker. */
export function cerrarPdf(doc: PDFDocumentProxy | null | undefined): void {
  if (doc) void doc.loadingTask.destroy()
}

export async function leerArchivo(archivo: File): Promise<Uint8Array> {
  return new Uint8Array(await archivo.arrayBuffer())
}

/** Descarga un Blob con un nombre de archivo. */
export function descargar(blob: Blob, nombre: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nombre
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** "catalogo.pdf" → "catalogo" */
export function sinExtension(nombre: string): string {
  return nombre.replace(/\.[^.]+$/, '')
}
