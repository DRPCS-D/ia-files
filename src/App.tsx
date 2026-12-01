import { Route, Routes } from 'react-router-dom'
import AppLayout from '@/components/layout/AppLayout'
import Herramienta from '@/pages/Herramienta'
import Historial from '@/pages/Historial'
import Inicio from '@/pages/Inicio'
import Login from '@/pages/Login'
import NoEncontrado from '@/pages/NoEncontrado'
import Usuarios from '@/pages/Usuarios'

/**
 * Dos zonas: `/login` publica, y todo lo demas dentro de `AppLayout` (exige sesion).
 * Cada herramienta vive en /herramientas/<ruta> (ver src/herramientas/registro.ts).
 * Usuarios es solo para admin (la pagina lo comprueba).
 */
export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />

      <Route path="/" element={<AppLayout />}>
        <Route index element={<Inicio />} />
        <Route path="herramientas/:ruta" element={<Herramienta />} />
        <Route path="historial" element={<Historial />} />
        <Route path="usuarios" element={<Usuarios />} />
      </Route>

      <Route path="*" element={<NoEncontrado />} />
    </Routes>
  )
}
