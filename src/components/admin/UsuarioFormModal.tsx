import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Field, Input, Select } from '@/components/ui/field'
import type { useUsuarios } from '@/hooks/useUsuarios'
import type { HerramientaId } from '@/herramientas/ids'
import { HERRAMIENTAS } from '@/herramientas/registro'
import { ROL_LABEL, type Rol, type UsuarioApp } from '@/lib/tipos'
import { FormModal } from './FormModal'

const ROLES: Rol[] = ['usuario', 'admin']

/** Alta (usuario = null) y edición de usuarios: rol, herramientas permitidas y límite de usos por mes. */
export function UsuarioFormModal({
  abierto,
  usuario,
  puedeBorrar,
  onCerrar,
  onGuardado,
  onBorrar,
  crear,
  editar,
}: {
  abierto: boolean
  usuario: UsuarioApp | null
  /** false para el propio usuario: no puede borrarse a sí mismo (también lo rechaza el backend). */
  puedeBorrar: boolean
  onCerrar: () => void
  /** Recibe el nombre final (puede haber cambiado si se renombró). */
  onGuardado: (nombreFinal: string) => void
  onBorrar: () => void
  crear: ReturnType<typeof useUsuarios>['crear']
  editar: ReturnType<typeof useUsuarios>['editar']
}) {
  const [nombre, setNombre] = useState('')
  const [nombreCompleto, setNombreCompleto] = useState('')
  const [password, setPassword] = useState('')
  const [rol, setRol] = useState<Rol>('usuario')
  const [herramientas, setHerramientas] = useState<HerramientaId[]>([])
  const [limite, setLimite] = useState('')
  const [activo, setActivo] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)

  useEffect(() => {
    if (!abierto) return
    setNombre(usuario?.usuario ?? '')
    setNombreCompleto(usuario?.nombre ?? '')
    setPassword('')
    setRol(usuario?.rol ?? 'usuario')
    setHerramientas(usuario ? usuario.herramientas : HERRAMIENTAS.map((h) => h.id))
    setLimite(usuario ? (usuario.limiteUsosMes === null ? '' : String(usuario.limiteUsosMes)) : '30')
    setActivo(usuario?.activo ?? true)
    setError(null)
  }, [abierto, usuario])

  async function onGuardar() {
    if (!nombre.trim()) return setError('El nombre de usuario es obligatorio.')
    if (!usuario && password.length < 6) return setError('La contraseña inicial debe tener al menos 6 caracteres.')
    if (password && password.length < 6) return setError('La contraseña debe tener al menos 6 caracteres.')
    const limiteNum = limite.trim() === '' ? null : Number(limite)
    if (limiteNum !== null && (!Number.isInteger(limiteNum) || limiteNum < 0)) {
      return setError('El límite debe ser un número entero (o vacío para sin límite).')
    }
    setGuardando(true)
    setError(null)
    const datos = {
      rol,
      activo,
      herramientas: rol === 'admin' ? [] : herramientas,
      limiteUsosMes: rol === 'admin' ? null : limiteNum,
      nombre: nombreCompleto.trim(),
    }
    let err: string | null
    let nombreFinal = nombre.trim()
    if (usuario) {
      const r = await editar(usuario.usuario, { ...datos, nuevoUsuario: nombre.trim(), nuevaPassword: password })
      err = r.error
      if (r.usuario) nombreFinal = r.usuario
    } else {
      err = (await crear({ ...datos, usuario: nombre.trim(), password, activo: true })).error
    }
    setGuardando(false)
    if (err) return setError(err)
    toast.success(usuario ? 'Datos actualizados.' : 'Usuario creado.')
    onGuardado(nombreFinal)
  }

  return (
    <FormModal
      abierto={abierto}
      titulo={usuario ? `Editar — ${usuario.usuario}` : 'Nuevo usuario'}
      editando={!!usuario}
      guardando={guardando}
      error={error}
      onCerrar={onCerrar}
      onGuardar={onGuardar}
      onBorrar={puedeBorrar ? onBorrar : undefined}
    >
      <Field label="Usuario *" hint="No distingue mayúsculas/minúsculas.">
        <Input value={nombre} onChange={(e) => setNombre(e.target.value)} autoComplete="off" autoFocus />
      </Field>
      <Field label="Nombre completo">
        <Input value={nombreCompleto} onChange={(e) => setNombreCompleto(e.target.value)} maxLength={80} />
      </Field>
      <Field
        label={usuario ? 'Nueva contraseña' : 'Contraseña inicial *'}
        hint={usuario ? 'Dejar vacío para no cambiarla.' : 'Mínimo 6 caracteres.'}
      >
        <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
      </Field>
      <Field label="Rol" hint="Admin: todas las herramientas sin límite, gestiona usuarios y ve todo el historial.">
        <Select value={rol} onChange={(e) => setRol(e.target.value as Rol)}>
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {ROL_LABEL[r]}
            </option>
          ))}
        </Select>
      </Field>
      {rol !== 'admin' && (
        <>
          <Field label="Herramientas que puede usar">
            <div className="grid gap-1.5 rounded-md border border-input p-2 sm:grid-cols-2">
              {HERRAMIENTAS.map((h) => (
                <label key={h.id} className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
                  <input
                    type="checkbox"
                    className="size-4 accent-primary"
                    checked={herramientas.includes(h.id)}
                    onChange={(ev) =>
                      setHerramientas(ev.target.checked ? [...herramientas, h.id] : herramientas.filter((id) => id !== h.id))
                    }
                  />
                  {h.nombre}
                </label>
              ))}
            </div>
          </Field>
          <Field label="Límite de usos por mes" hint="1 uso = 1 archivo procesado. Vacío = sin límite.">
            <Input
              type="number"
              min={0}
              step={1}
              inputMode="numeric"
              value={limite}
              onChange={(e) => setLimite(e.target.value)}
              placeholder="Sin límite"
            />
          </Field>
        </>
      )}
      {usuario && (
        <Field label="Estado">
          <Select value={activo ? '1' : '0'} onChange={(e) => setActivo(e.target.value === '1')}>
            <option value="1">Activo</option>
            <option value="0">Inactivo</option>
          </Select>
        </Field>
      )}
    </FormModal>
  )
}
