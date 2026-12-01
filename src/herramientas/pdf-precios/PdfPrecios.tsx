import { Download, FileSpreadsheet, Loader2, Sparkles, Wand2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Aviso } from '@/components/ui/aviso'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ErrorBox } from '@/components/ui/estado'
import { Field, Input, Select } from '@/components/ui/field'
import { Progreso } from '@/components/ui/progreso'
import { SubirArchivo } from '@/components/ui/subir-archivo'
import { useAuth } from '@/hooks/useAuth'
import { finalizarUso, iniciarUso, llamarApi } from '@/lib/api'
import { formatearPrecio, type FormatoPrecio } from '@/lib/numeros'
import { abrirPdf, cerrarPdf, descargar, itemsDePagina, leerArchivo, sinExtension } from '@/lib/pdf'
import type { ItemTexto } from '@/lib/textoPdf'
import { MAX_PAGINAS_USO } from '../limites'
import { buscarEnPagina, resumir } from './buscarCodigos'
import { estamparPrecios, type Posicion } from './estamparPrecios'
import { construirMapa, detectarColumnas, leerLista, type HojaLista } from './lista'
import { generarReporte } from './reporte'

const POSICIONES: { valor: Posicion; texto: string }[] = [
  { valor: 'derecha', texto: 'A la derecha del código' },
  { valor: 'abajo', texto: 'Debajo del código' },
  { valor: 'arriba', texto: 'Encima del código' },
]

export default function PdfPrecios() {
  const { sinUsos } = useAuth()

  // ── Catálogo PDF ──
  const [pdf, setPdf] = useState<File | null>(null)
  const pdfBytes = useRef<Uint8Array | null>(null)
  const [paginas, setPaginas] = useState<ItemTexto[][] | null>(null)
  const [leyendoPdf, setLeyendoPdf] = useState<{ actual: number; total: number } | null>(null)

  // ── Lista de precios ──
  const [excel, setExcel] = useState<File | null>(null)
  const [hojas, setHojas] = useState<HojaLista[]>([])
  const [iHoja, setIHoja] = useState(0)
  const [colCodigo, setColCodigo] = useState(-1)
  const [colPrecio, setColPrecio] = useState(-1)
  const [ignorarCeros, setIgnorarCeros] = useState(true)

  // ── Opciones de estampado ──
  const [posicion, setPosicion] = useState<Posicion>('derecha')
  const [tamano, setTamano] = useState('')
  const [color, setColor] = useState('#C00000')
  const [fondo, setFondo] = useState(true)
  const [negrita, setNegrita] = useState(true)
  const [prefijo, setPrefijo] = useState('Gs. ')
  const [decimales, setDecimales] = useState(0)
  const [sepMiles, setSepMiles] = useState('.')

  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState<'' | 'ia' | 'generando'>('')
  /** El uso se reserva una vez por par de archivos (al detectar con IA o al generar el primer PDF). */
  const uso = useRef<{ token: string; finalizado: boolean } | null>(null)
  const [usoIniciado, setUsoIniciado] = useState(false)

  useEffect(() => {
    uso.current = null
    setUsoIniciado(false)
  }, [pdf, excel])

  // Leer el catálogo: texto de todas las páginas (en el navegador, sin costo).
  useEffect(() => {
    let vigente = true
    setPaginas(null)
    setError(null)
    pdfBytes.current = null
    if (!pdf) return
    ;(async () => {
      try {
        const bytes = await leerArchivo(pdf)
        const doc = await abrirPdf(bytes)
        const todas: ItemTexto[][] = []
        for (let p = 1; p <= doc.numPages && vigente; p++) {
          setLeyendoPdf({ actual: p - 1, total: doc.numPages })
          todas.push(await itemsDePagina(doc, p))
        }
        cerrarPdf(doc)
        if (!vigente) return
        pdfBytes.current = bytes
        setPaginas(todas)
        if (!todas.some((items) => items.some((i) => i.str.trim()))) {
          setError('El PDF no tiene texto seleccionable (¿es escaneado?). No se pueden ubicar los códigos.')
        }
      } catch (e) {
        if (vigente) setError(e instanceof Error ? e.message : 'No se pudo leer el PDF.')
      } finally {
        if (vigente) setLeyendoPdf(null)
      }
    })()
    return () => {
      vigente = false
    }
  }, [pdf])

  // Leer la lista y sugerir columnas por el nombre de los encabezados.
  useEffect(() => {
    let vigente = true
    setHojas([])
    setIHoja(0)
    setColCodigo(-1)
    setColPrecio(-1)
    if (!excel) return
    leerLista(excel)
      .then((hs) => {
        if (!vigente) return
        if (!hs.length) return setError('El Excel no tiene datos.')
        setHojas(hs)
        const d = detectarColumnas(hs[0].encabezados)
        setColCodigo(d.colCodigo)
        setColPrecio(d.colPrecio)
      })
      .catch((e) => vigente && setError(e instanceof Error ? e.message : 'No se pudo leer el Excel.'))
    return () => {
      vigente = false
    }
  }, [excel])

  const hoja = hojas[iHoja] ?? null
  const opCodigo = useMemo(() => ({ ignorarCeros }), [ignorarCeros])
  const columnasOk = !!hoja && colCodigo >= 0 && colPrecio >= 0 && colCodigo !== colPrecio

  const mapa = useMemo(
    () => (hoja && columnasOk ? construirMapa(hoja, colCodigo, colPrecio, opCodigo) : null),
    [hoja, columnasOk, colCodigo, colPrecio, opCodigo],
  )
  const coincidencias = useMemo(
    () => (paginas && mapa ? paginas.flatMap((items, i) => buscarEnPagina(i + 1, items, mapa, opCodigo)) : []),
    [paginas, mapa, opCodigo],
  )
  const resumen = useMemo(() => (mapa ? resumir(coincidencias, mapa) : null), [coincidencias, mapa])

  const formato: FormatoPrecio = {
    prefijo,
    sufijo: '',
    decimales,
    separadorMiles: sepMiles,
    separadorDecimal: sepMiles === '.' ? ',' : '.',
  }
  const ejemplo = mapa ? [...mapa.values()].find((e) => e.precio !== null) : undefined

  async function asegurarUso(): Promise<string> {
    if (uso.current) return uso.current.token
    const token = await iniciarUso('pdf-precios', pdf?.name ?? '', paginas?.length || 1)
    uso.current = { token, finalizado: false }
    setUsoIniciado(true)
    return token
  }

  async function detectarConIA() {
    if (!hoja) return
    setOcupado('ia')
    setError(null)
    try {
      const usoToken = await asegurarUso()
      const r = await llamarApi<{ colCodigo: number; colPrecio: number }>('mapear-columnas', {
        usoToken,
        encabezados: hoja.encabezados,
        muestra: hoja.filas.slice(0, 8),
      })
      if (r.colCodigo >= 0) setColCodigo(r.colCodigo)
      if (r.colPrecio >= 0) setColPrecio(r.colPrecio)
      if (r.colCodigo < 0 || r.colPrecio < 0) toast.warning('La IA no encontró todas las columnas: elígelas a mano.')
      else toast.success('Columnas detectadas.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron detectar las columnas.')
    } finally {
      setOcupado('')
    }
  }

  async function generar() {
    if (!pdf || !pdfBytes.current || !resumen) return
    setOcupado('generando')
    setError(null)
    let usoToken: string | null = null
    try {
      usoToken = await asegurarUso()
      const salida = await estamparPrecios(pdfBytes.current, coincidencias, {
        posicion,
        tamano: tamano ? Number(tamano) : null,
        color,
        fondo,
        negrita,
        formato,
      })
      descargar(new Blob([salida as BlobPart], { type: 'application/pdf' }), `${sinExtension(pdf.name)} - con precios.pdf`)
      if (uso.current && !uso.current.finalizado) {
        uso.current.finalizado = true
        await finalizarUso(usoToken, 'ok', `${resumen.colocados} códigos, ${resumen.ocurrencias} precios colocados`)
      }
      toast.success(`PDF generado: ${resumen.ocurrencias} precios colocados.`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo generar el PDF.')
      if (usoToken && uso.current && !uso.current.finalizado) {
        uso.current.finalizado = true
        await finalizarUso(usoToken, 'error', e instanceof Error ? e.message : 'Error al generar')
      }
    } finally {
      setOcupado('')
    }
  }

  async function bajarReporte() {
    if (!mapa || !resumen || !pdf) return
    try {
      descargar(await generarReporte(mapa, resumen, opCodigo), `${sinExtension(pdf.name)} - resumen de precios.xlsx`)
    } catch {
      toast.error('No se pudo generar el resumen.')
    }
  }

  const listo = !!paginas && !!resumen && resumen.ocurrencias > 0
  // El servidor rechaza reservar un uso para más páginas: se avisa antes y se bloquean las acciones que lo reservan.
  const excedeLimite = !!paginas && paginas.length > MAX_PAGINAS_USO

  return (
    <div className="space-y-5">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <p className="text-sm font-medium text-foreground">1. Catálogo</p>
          <SubirArchivo
            titulo="Catálogo en PDF"
            descripcion={`Arrastra el archivo aquí o haz clic para elegirlo. Hasta ${MAX_PAGINAS_USO} páginas.`}
            extensiones={['.pdf']}
            maxMb={150}
            archivo={pdf}
            onArchivo={setPdf}
            onError={(m) => toast.error(m)}
            deshabilitado={!!ocupado}
          />
          {leyendoPdf && <Progreso valor={leyendoPdf.actual} total={leyendoPdf.total} texto="Leyendo el catálogo…" />}
          {paginas && (
            <p className="text-xs text-muted-foreground">
              {paginas.length} {paginas.length === 1 ? 'página' : 'páginas'} leídas.
            </p>
          )}
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium text-foreground">2. Lista de precios</p>
          <SubirArchivo
            titulo="Lista de precios en Excel"
            extensiones={['.xlsx']}
            maxMb={30}
            archivo={excel}
            onArchivo={setExcel}
            onError={(m) => toast.error(m)}
            deshabilitado={!!ocupado}
          />
          {hoja && (
            <p className="text-xs text-muted-foreground">
              {hoja.filas.length} filas en la hoja «{hoja.nombre}».
            </p>
          )}
        </div>
      </div>

      {excedeLimite && (
        <Aviso>
          El catálogo tiene {paginas.length} páginas y el máximo es {MAX_PAGINAS_USO}. Puedes ver las coincidencias y descargar
          el resumen, pero para generar el PDF con precios divide el catálogo en partes de hasta {MAX_PAGINAS_USO} páginas.
        </Aviso>
      )}

      {hoja && (
        <section className="space-y-4 rounded-lg border border-border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-foreground">3. Columnas de la lista</h2>
            <Button variant="outline" size="sm" onClick={detectarConIA} disabled={!!ocupado || (sinUsos && !usoIniciado) || !paginas || excedeLimite}>
              {ocupado === 'ia' ? <Loader2 className="animate-spin" /> : <Sparkles />} Detectar con IA
            </Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {hojas.length > 1 && (
              <Field label="Hoja">
                <Select
                  value={iHoja}
                  onChange={(e) => {
                    const i = Number(e.target.value)
                    setIHoja(i)
                    const d = detectarColumnas(hojas[i].encabezados)
                    setColCodigo(d.colCodigo)
                    setColPrecio(d.colPrecio)
                  }}
                >
                  {hojas.map((h, i) => (
                    <option key={h.nombre} value={i}>
                      {h.nombre}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            <Field label="Columna del código">
              <SelectColumna valor={colCodigo} onCambio={setColCodigo} encabezados={hoja.encabezados} />
            </Field>
            <Field label="Columna del precio">
              <SelectColumna valor={colPrecio} onCambio={setColPrecio} encabezados={hoja.encabezados} />
            </Field>
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
            <input type="checkbox" className="size-4 accent-primary" checked={ignorarCeros} onChange={(e) => setIgnorarCeros(e.target.checked)} />
            Considerar iguales los códigos numéricos con ceros a la izquierda (00123 = 123)
          </label>
          {!columnasOk && <p className="text-xs text-warning">Elige la columna del código y la del precio (distintas).</p>}
          {ejemplo && (
            <p className="text-xs text-muted-foreground">
              Ejemplo: código <strong className="text-foreground">{ejemplo.codigo}</strong> →{' '}
              <strong className="text-foreground">{formatearPrecio(ejemplo.precio ?? 0, formato)}</strong>
            </p>
          )}
        </section>
      )}

      {resumen && paginas && (
        <section className="space-y-3 rounded-lg border border-border bg-card p-4">
          <h2 className="text-sm font-semibold text-foreground">4. Coincidencias</h2>
          <div className="flex flex-wrap gap-2 text-sm">
            <Badge tono={resumen.colocados ? 'success' : 'warning'}>{resumen.colocados} códigos con precio</Badge>
            <Badge tono="primary">{resumen.ocurrencias} lugares en el PDF</Badge>
            {resumen.sinPrecio.length > 0 && <Badge tono="warning">{resumen.sinPrecio.length} sin precio válido</Badge>}
            <Badge tono="neutral">
              {resumen.noEncontrados.length} de la lista no {resumen.noEncontrados.length === 1 ? 'está' : 'están'} en el PDF
            </Badge>
          </div>
          {resumen.ocurrencias === 0 && (
            <p className="text-sm text-warning">
              Ningún código de la lista aparece en el PDF. Revisa la columna del código o la opción de ceros a la izquierda.
            </p>
          )}
          <Button variant="outline" size="sm" onClick={bajarReporte}>
            <FileSpreadsheet /> Descargar resumen (Excel)
          </Button>
        </section>
      )}

      {listo && (
        <section className="space-y-4 rounded-lg border border-border bg-card p-4">
          <h2 className="text-sm font-semibold text-foreground">5. Cómo se ve el precio</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Posición">
              <Select value={posicion} onChange={(e) => setPosicion(e.target.value as Posicion)}>
                {POSICIONES.map((p) => (
                  <option key={p.valor} value={p.valor}>
                    {p.texto}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Tamaño de letra" hint="Vacío = igual al código.">
              <Input type="number" min={4} max={40} value={tamano} onChange={(e) => setTamano(e.target.value)} placeholder="Automático" />
            </Field>
            <Field label="Color">
              <Input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-9.5 p-1" />
            </Field>
            <Field label="Prefijo">
              <Input value={prefijo} onChange={(e) => setPrefijo(e.target.value)} maxLength={8} placeholder="Gs. " />
            </Field>
            <Field label="Decimales">
              <Select value={decimales} onChange={(e) => setDecimales(Number(e.target.value))}>
                {[0, 1, 2].map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Separador de miles">
              <Select value={sepMiles} onChange={(e) => setSepMiles(e.target.value)}>
                <option value=".">Punto (150.000)</option>
                <option value=",">Coma (150,000)</option>
              </Select>
            </Field>
          </div>
          <div className="flex flex-wrap gap-4">
            <label className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
              <input type="checkbox" className="size-4 accent-primary" checked={fondo} onChange={(e) => setFondo(e.target.checked)} />
              Fondo blanco detrás del precio
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
              <input type="checkbox" className="size-4 accent-primary" checked={negrita} onChange={(e) => setNegrita(e.target.checked)} />
              Negrita
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={generar} disabled={!!ocupado || (sinUsos && !usoIniciado) || excedeLimite}>
              {ocupado === 'generando' ? <Loader2 className="animate-spin" /> : <Wand2 />} Generar PDF con precios
            </Button>
            <span className="text-xs text-muted-foreground">
              {usoIniciado ? 'Puedes cambiar las opciones y volver a generar sin gastar otro uso.' : 'Cuenta como 1 uso.'}
            </span>
          </div>
          {sinUsos && !usoIniciado && <p className="text-xs text-destructive">Alcanzaste tu límite de usos de este mes.</p>}
        </section>
      )}

      {error && <ErrorBox mensaje={error} />}

      {!pdf && !excel && (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Download className="size-3.5" /> Los archivos se procesan en tu navegador; solo se envían a la IA los encabezados
          de la lista si usas «Detectar con IA».
        </p>
      )}
    </div>
  )
}

function SelectColumna({ valor, onCambio, encabezados }: { valor: number; onCambio: (i: number) => void; encabezados: string[] }) {
  return (
    <Select value={valor} onChange={(e) => onCambio(Number(e.target.value))}>
      <option value={-1}>— Elegir —</option>
      {encabezados.map((e, i) => (
        <option key={i} value={i}>
          {e}
        </option>
      ))}
    </Select>
  )
}
