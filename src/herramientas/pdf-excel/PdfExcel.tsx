import { CheckCircle2, Download, Loader2, Play, RotateCcw, Square, Table2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { Aviso } from '@/components/ui/aviso'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ErrorBox } from '@/components/ui/estado'
import { Field, Input } from '@/components/ui/field'
import { Progreso } from '@/components/ui/progreso'
import { SubirArchivo } from '@/components/ui/subir-archivo'
import { useAuth } from '@/hooks/useAuth'
import { ErrorApi, finalizarUso, iniciarUso, llamarApi } from '@/lib/api'
import { abrirPdf, cerrarPdf, descargar, itemsDePagina, leerArchivo, sinExtension } from '@/lib/pdf'
import { textoParaIA } from '@/lib/textoPdf'
import { MAX_PAGINAS_USO } from '../limites'
import { generarXlsx } from './generarXlsx'
import { incorporarPagina, unirTablas, verificarTotales, type Tabla, type TablaPagina } from './tablas'

/** Errores que cortan el proceso (no tiene sentido seguir con las demás páginas). */
const CODIGOS_FATALES = ['SESION', 'USO', 'LIMITE', 'PERMISO']

type Fase = 'inicial' | 'leyendo' | 'listo' | 'procesando' | 'terminado'

export default function PdfExcel() {
  const { sinUsos } = useAuth()
  const [archivo, setArchivo] = useState<File | null>(null)
  const [fase, setFase] = useState<Fase>('inicial')
  const [totalPaginas, setTotalPaginas] = useState(0)
  const [sinTexto, setSinTexto] = useState(false)
  const [desde, setDesde] = useState(1)
  const [hasta, setHasta] = useState(1)
  const [error, setError] = useState<string | null>(null)
  const [actual, setActual] = useState(0)
  const [tablas, setTablas] = useState<Tabla[]>([])
  const [paginasConError, setPaginasConError] = useState<number[]>([])
  const [unir, setUnir] = useState(true)
  const [conExtras, setConExtras] = useState(true)
  const doc = useRef<PDFDocumentProxy | null>(null)
  const cancelar = useRef(false)

  // Al elegir archivo: abrirlo y ver si tiene texto.
  useEffect(() => {
    let vigente = true
    setTablas([])
    setPaginasConError([])
    setError(null)
    cerrarPdf(doc.current)
    doc.current = null
    if (!archivo) {
      setFase('inicial')
      return
    }
    setFase('leyendo')
    ;(async () => {
      try {
        const d = await abrirPdf(await leerArchivo(archivo))
        if (!vigente) return cerrarPdf(d)
        doc.current = d
        setTotalPaginas(d.numPages)
        setDesde(1)
        setHasta(Math.min(d.numPages, MAX_PAGINAS_USO))
        let hayTexto = false
        for (let p = 1; p <= Math.min(3, d.numPages) && !hayTexto; p++) {
          hayTexto = (await itemsDePagina(d, p)).some((i) => i.str.trim())
        }
        if (!vigente) return
        setSinTexto(!hayTexto)
        setFase('listo')
      } catch (e) {
        if (!vigente) return
        setError(e instanceof Error ? e.message : 'No se pudo leer el PDF.')
        setFase('inicial')
      }
    })()
    return () => {
      vigente = false
    }
  }, [archivo])

  useEffect(() => () => cerrarPdf(doc.current), [])

  const resultado = useMemo(() => (unir ? unirTablas(tablas) : tablas), [tablas, unir])
  const cantidad = Math.max(0, hasta - desde + 1)
  const rangoValido = desde >= 1 && hasta <= totalPaginas && desde <= hasta && cantidad <= MAX_PAGINAS_USO

  async function convertir() {
    if (!archivo || !doc.current || !rangoValido) return
    setError(null)
    setTablas([])
    setPaginasConError([])
    setActual(0)
    cancelar.current = false
    setFase('procesando')

    let usoToken: string
    try {
      usoToken = await iniciarUso('pdf-excel', archivo.name, cantidad)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo iniciar el proceso.')
      setFase('listo')
      return
    }

    let encontradas: Tabla[] = []
    const fallidas: number[] = []
    let fatal: string | null = null
    let previos: string[] = []

    for (let p = desde; p <= hasta; p++) {
      if (cancelar.current) break
      setActual(p - desde)
      try {
        const texto = textoParaIA(await itemsDePagina(doc.current, p))
        if (!texto.trim()) continue
        let r: { tablas: TablaPagina[] } | null = null
        for (let intento = 0; intento < 2 && !r; intento++) {
          try {
            r = await llamarApi('pdf-excel', { usoToken, pagina: p, texto, encabezadosPrevios: previos })
          } catch (e) {
            if (intento === 1 || (e instanceof ErrorApi && CODIGOS_FATALES.includes(e.codigo))) throw e
          }
        }
        encontradas = incorporarPagina(encontradas, r?.tablas ?? [], p)
        if (encontradas.length) previos = encontradas[encontradas.length - 1].encabezados
        setTablas([...encontradas])
      } catch (e) {
        if (e instanceof ErrorApi && CODIGOS_FATALES.includes(e.codigo)) {
          fatal = e.message
          break
        }
        fallidas.push(p)
        setPaginasConError([...fallidas])
      }
    }
    setActual(cantidad)

    const cancelado = cancelar.current
    if (encontradas.length) {
      await finalizarUso(usoToken, 'ok', `${encontradas.length} tablas${fallidas.length ? `, ${fallidas.length} páginas con error` : ''}${cancelado ? ', cancelado' : ''}`)
      toast.success(`Listo: ${encontradas.length} ${encontradas.length === 1 ? 'tabla' : 'tablas'} detectadas.`)
    } else {
      await finalizarUso(usoToken, 'error', fatal ?? (cancelado ? 'Cancelado' : 'No se detectaron tablas'))
      if (!fatal && !cancelado) setError('No se detectaron tablas en las páginas procesadas.')
    }
    if (fatal) setError(fatal)
    setFase('terminado')
  }

  async function bajarExcel() {
    if (!archivo || !resultado.length) return
    try {
      descargar(await generarXlsx(resultado, conExtras), `${sinExtension(archivo.name)}.xlsx`)
    } catch {
      toast.error('No se pudo generar el Excel.')
    }
  }

  const procesando = fase === 'procesando'
  const hayExtras = resultado.some((t) => t.titulos?.length || t.totales?.length)

  return (
    <div className="space-y-5">
      <SubirArchivo
        titulo="Elige el PDF a convertir"
        descripcion={`Arrastra el archivo aquí o haz clic para elegirlo. Hasta ${MAX_PAGINAS_USO} páginas por conversión.`}
        extensiones={['.pdf']}
        archivo={archivo}
        onArchivo={setArchivo}
        onError={(m) => toast.error(m)}
        deshabilitado={procesando}
      />

      {fase === 'leyendo' && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Leyendo el PDF…
        </p>
      )}

      {sinTexto && fase !== 'leyendo' && archivo && (
        <Aviso>
          Las primeras páginas no tienen texto seleccionable (¿es un PDF escaneado?). Esta herramienta trabaja con PDFs
          digitales; es probable que no encuentre tablas.
        </Aviso>
      )}

      {(fase === 'listo' || fase === 'terminado') && totalPaginas > MAX_PAGINAS_USO && (
        <Aviso>
          El PDF tiene {totalPaginas} páginas y el máximo es {MAX_PAGINAS_USO} por conversión. Usa «Desde» y «Hasta» para
          convertirlo por partes; cada parte cuenta como 1 uso.
        </Aviso>
      )}

      {(fase === 'listo' || fase === 'terminado') && archivo && (
        <div className="flex flex-wrap items-end gap-3 rounded-lg border border-border bg-card p-4">
          <p className="w-full text-sm text-muted-foreground">
            El PDF tiene <strong className="text-foreground">{totalPaginas}</strong> {totalPaginas === 1 ? 'página' : 'páginas'}.
            Procesar un archivo cuenta como 1 uso.
          </p>
          <Field label="Desde la página">
            <Input type="number" min={1} max={totalPaginas} value={desde} onChange={(e) => setDesde(Number(e.target.value))} className="w-28" />
          </Field>
          <Field label="Hasta la página">
            <Input type="number" min={1} max={totalPaginas} value={hasta} onChange={(e) => setHasta(Number(e.target.value))} className="w-28" />
          </Field>
          <Button onClick={convertir} disabled={!rangoValido || sinUsos}>
            {fase === 'terminado' ? <RotateCcw /> : <Play />} {fase === 'terminado' ? 'Convertir de nuevo' : 'Convertir'}
          </Button>
          {!rangoValido && <p className="w-full text-xs text-destructive">Rango inválido (máximo {MAX_PAGINAS_USO} páginas por uso).</p>}
          {sinUsos && <p className="w-full text-xs text-destructive">Alcanzaste tu límite de usos de este mes.</p>}
        </div>
      )}

      {procesando && (
        <div className="space-y-3 rounded-lg border border-border bg-card p-4">
          <Progreso valor={actual} total={cantidad} texto={`Analizando página ${Math.min(desde + actual, hasta)} de ${hasta}…`} />
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">
              {tablas.length} {tablas.length === 1 ? 'tabla' : 'tablas'} hasta ahora. Puedes cancelar y quedarte con lo procesado.
            </p>
            <Button variant="outline" size="sm" onClick={() => (cancelar.current = true)}>
              <Square /> Cancelar
            </Button>
          </div>
        </div>
      )}

      {error && <ErrorBox mensaje={error} />}

      {paginasConError.length > 0 && (
        <p className="text-sm text-warning">
          No se pudieron procesar las páginas: {paginasConError.join(', ')}. El resto del resultado está completo.
        </p>
      )}

      {fase === 'terminado' && resultado.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Table2 className="size-4 text-muted-foreground" /> Vista previa
              <Badge tono="primary">
                {resultado.length} {resultado.length === 1 ? 'hoja' : 'hojas'}
              </Badge>
            </h2>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
                <input type="checkbox" className="size-4 accent-primary" checked={unir} onChange={(e) => setUnir(e.target.checked)} />
                Unir tablas con los mismos encabezados
              </label>
              {hayExtras && (
                <label className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
                  <input type="checkbox" className="size-4 accent-primary" checked={conExtras} onChange={(e) => setConExtras(e.target.checked)} />
                  Incluir títulos y totales
                </label>
              )}
              <Button onClick={bajarExcel}>
                <Download /> Descargar Excel
              </Button>
            </div>
          </div>
          {resultado.map((t, i) => (
            <div key={i} className="space-y-2">
              <ControlTotales tabla={t} />
              <VistaTabla tabla={t} conExtras={conExtras} />
            </div>
          ))}
        </section>
      )}
    </div>
  )
}

/** Resultado de comparar las sumas de las filas con los totales del PDF. */
function ControlTotales({ tabla }: { tabla: Tabla }) {
  const numero = (n: number) => n.toLocaleString('es-PY', { maximumFractionDigits: 4 })
  return verificarTotales(tabla).map((c) =>
    c.coincide ? (
      <p key={c.columna} className="flex items-center gap-2 text-sm text-success">
        <CheckCircle2 className="size-4 shrink-0" /> La suma de «{c.columna}» coincide con el total del PDF: {numero(c.total)}
      </p>
    ) : (
      <Aviso key={c.columna}>
        La suma de «{c.columna}» es {numero(c.suma)} y el total del PDF es {numero(c.total)}. Revisa si faltan o sobran filas
        (también pasa si el PDF tiene subtotales o descuentos).
      </Aviso>
    ),
  )
}

function VistaTabla({ tabla, conExtras }: { tabla: Tabla; conExtras: boolean }) {
  const MAX = 8
  const titulos = conExtras ? (tabla.titulos ?? []) : []
  const totales = conExtras ? (tabla.totales ?? []) : []
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card">
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-2">
        <span className="truncate text-sm font-medium text-foreground">{tabla.nombre || 'Tabla'}</span>
        <span className="shrink-0 text-xs text-muted-foreground">
          {tabla.filas.length} filas · pág. {tabla.paginas.length > 3 ? `${tabla.paginas[0]}–${tabla.paginas[tabla.paginas.length - 1]}` : tabla.paginas.join(', ')}
        </span>
      </div>
      {titulos.length > 0 && (
        <div className="border-b border-border px-4 py-2 text-xs text-muted-foreground">
          {titulos.map((t, i) => (
            <p key={i} className={i === 0 ? 'font-semibold text-foreground' : undefined}>
              {t}
            </p>
          ))}
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-border bg-secondary/50 text-left">
              {tabla.encabezados.map((e, i) => (
                <th key={i} className="whitespace-nowrap px-3 py-2 font-medium text-foreground">
                  {e}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tabla.filas.slice(0, MAX).map((f, i) => (
              <tr key={i} className="border-b border-border last:border-0">
                {f.map((c, j) => (
                  <td key={j} className="whitespace-nowrap px-3 py-1.5 text-muted-foreground">
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          {totales.length > 0 && (
            <tfoot>
              {totales.map((f, i) => (
                <tr key={i} className="border-t-2 border-border font-semibold text-foreground">
                  {f.map((c, j) => (
                    <td key={j} className="whitespace-nowrap px-3 py-1.5">
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tfoot>
          )}
        </table>
      </div>
      {tabla.filas.length > MAX && (
        <p className="border-t border-border px-4 py-1.5 text-xs text-muted-foreground">… y {tabla.filas.length - MAX} filas más en el Excel.</p>
      )}
    </div>
  )
}
