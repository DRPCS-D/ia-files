import { History } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Badge, type TonoBadge } from '@/components/ui/badge'
import { ErrorBox, Vacio } from '@/components/ui/estado'
import { Select } from '@/components/ui/field'
import { TableSkeleton } from '@/components/ui/table-skeleton'
import { TablaScroll } from '@/components/ui/tabla-scroll'
import { useAuth } from '@/hooks/useAuth'
import { useTabla } from '@/hooks/useTabla'
import { HERRAMIENTAS, NOMBRE_HERRAMIENTA } from '@/herramientas/registro'
import { TABLAS } from '@/lib/tablas'
import { ESTADO_USO_LABEL, type EstadoUso, type RegistroUso } from '@/lib/tipos'

const TONO_ESTADO: Record<EstadoUso, TonoBadge> = { ok: 'success', en_proceso: 'warning', error: 'danger' }

const usd = (n: number) => `US$ ${n.toLocaleString('es', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`
const entero = (n: number) => n.toLocaleString('es')

function nombreMes(mes: string): string {
  const [a, m] = mes.split('-').map(Number)
  if (!a || !m) return mes
  const t = new Date(a, m - 1, 1).toLocaleDateString('es', { month: 'long', year: 'numeric' })
  return t.charAt(0).toUpperCase() + t.slice(1)
}

export default function Historial() {
  const { esAdmin } = useAuth()
  const { data, loading, error } = useTabla<RegistroUso>(TABLAS.historial)

  const meses = useMemo(() => [...new Set(data.map((r) => r.fecha.slice(0, 7)).filter(Boolean))].sort().reverse(), [data])
  const usuarios = useMemo(() => [...new Set(data.map((r) => r.usuario))].sort(), [data])

  const [mes, setMes] = useState('')
  const [usuario, setUsuario] = useState('')
  const [herramienta, setHerramienta] = useState('')

  const filtrados = useMemo(
    () =>
      data.filter(
        (r) =>
          (!mes || r.fecha.startsWith(mes)) &&
          (!usuario || r.usuario === usuario) &&
          (!herramienta || r.herramienta === herramienta),
      ),
    [data, mes, usuario, herramienta],
  )

  const totales = useMemo(() => {
    let usos = 0
    let paginas = 0
    let tokens = 0
    let costo = 0
    for (const r of filtrados) {
      if (r.estado !== 'error') usos++
      paginas += r.paginas
      tokens += r.tokensEntrada + r.tokensSalida
      costo += r.costoEstimado
    }
    return { usos, paginas, tokens, costo }
  }, [filtrados])

  return (
    <div>
      <div className="mb-5">
        <h1 className="text-lg font-semibold text-foreground">Historial</h1>
        <p className="text-sm text-muted-foreground">
          {esAdmin ? 'Todos los archivos procesados por los usuarios.' : 'Los archivos que procesaste.'} Los procesos con
          error no cuentan para el límite.
        </p>
      </div>

      {data.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-2">
          <Select aria-label="Mes" className="w-auto" value={mes} onChange={(e) => setMes(e.target.value)}>
            <option value="">Todos los meses</option>
            {meses.map((m) => (
              <option key={m} value={m}>
                {nombreMes(m)}
              </option>
            ))}
          </Select>
          {esAdmin && (
            <Select aria-label="Usuario" className="w-auto" value={usuario} onChange={(e) => setUsuario(e.target.value)}>
              <option value="">Todos los usuarios</option>
              {usuarios.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </Select>
          )}
          <Select aria-label="Herramienta" className="w-auto" value={herramienta} onChange={(e) => setHerramienta(e.target.value)}>
            <option value="">Todas las herramientas</option>
            {HERRAMIENTAS.map((h) => (
              <option key={h.id} value={h.id}>
                {h.nombre}
              </option>
            ))}
          </Select>
        </div>
      )}

      {data.length > 0 && (
        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ['Usos', entero(totales.usos)],
            ['Páginas', entero(totales.paginas)],
            ['Tokens IA', entero(totales.tokens)],
            ['Costo estimado', usd(totales.costo)],
          ].map(([titulo, valor]) => (
            <div key={titulo} className="rounded-lg border border-border bg-card px-4 py-3">
              <p className="text-xs text-muted-foreground">{titulo}</p>
              <p className="mt-0.5 text-base font-semibold tabular-nums text-foreground">{valor}</p>
            </div>
          ))}
        </div>
      )}

      {loading ? (
        <TableSkeleton columnas={[16, 14, 16, 24, 8, 10, 12]} />
      ) : error ? (
        <ErrorBox mensaje={error} />
      ) : filtrados.length === 0 ? (
        <Vacio icono={History} titulo={data.length ? 'Sin resultados' : 'Todavía no hay usos registrados'} />
      ) : (
        <TablaScroll total={filtrados.length} clave={`${mes}|${usuario}|${herramienta}`}>
          {(limite) => (
            <>
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="px-4 py-2.5 font-medium">Fecha</th>
                  {esAdmin && <th className="px-4 py-2.5 font-medium">Usuario</th>}
                  <th className="px-4 py-2.5 font-medium">Herramienta</th>
                  <th className="px-4 py-2.5 font-medium">Archivo</th>
                  <th className="px-4 py-2.5 text-right font-medium">Págs.</th>
                  <th className="px-4 py-2.5 text-right font-medium">Costo</th>
                  <th className="px-4 py-2.5 font-medium">Estado</th>
                </tr>
              </thead>
              <tbody>
                {filtrados.slice(0, limite).map((r) => (
                  <tr key={r.id} className="border-b border-border last:border-0 hover:bg-accent/40">
                    <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground">{r.fecha}</td>
                    {esAdmin && <td className="px-4 py-2.5 font-medium text-foreground">{r.usuario}</td>}
                    <td className="whitespace-nowrap px-4 py-2.5 text-foreground">{NOMBRE_HERRAMIENTA[r.herramienta] ?? r.herramienta}</td>
                    <td className="max-w-64 truncate px-4 py-2.5 text-foreground" title={r.archivo}>
                      {r.archivo || '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground">{r.paginas}</td>
                    <td
                      className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums text-muted-foreground"
                      title={`${entero(r.tokensEntrada)} tokens de entrada · ${entero(r.tokensSalida)} de salida`}
                    >
                      {r.costoEstimado ? usd(r.costoEstimado) : '—'}
                    </td>
                    <td className="px-4 py-2.5" title={r.detalle}>
                      <Badge tono={TONO_ESTADO[r.estado]}>{ESTADO_USO_LABEL[r.estado]}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </>
          )}
        </TablaScroll>
      )}
    </div>
  )
}
