# IA Files

App web con herramientas que usan inteligencia artificial (API de OpenAI), cada una por separado:

| Herramienta | Qué hace | IA |
|---|---|---|
| **PDF a Excel** | Detecta las tablas de un PDF digital y las baja a un `.xlsx` (una hoja por tabla, opción de unir las que siguen en varias páginas). Incluye opcionalmente títulos y totales, y comprueba que las sumas coincidan. | Sí: una llamada por página. |
| **PDF precios** | Con un catálogo PDF y una lista de precios Excel, escribe el precio junto a cada código del catálogo y genera un PDF nuevo + un Excel resumen. | Solo opcional, para detectar las columnas de la lista. La ubicación de códigos y el estampado se hacen en el navegador. |

Usuarios, permisos por herramienta, límites de uso mensuales e historial viven en **Google Sheets** (vía Apps Script).

## Arquitectura

```
Navegador (Vite + React)                 Vercel Functions (/api)              Google Apps Script + Sheet
─────────────────────────                ───────────────────────              ──────────────────────────
login, usuarios, historial  ───────────────────────────────────────────────▶  Usuarios, Historial
lee PDF/Excel (pdf.js, read-excel-file)
estampa precios (pdf-lib)
manda texto por página      ──▶ /api/iniciar-uso ── API_SECRET ──────────▶  reserva el uso (límite)
                            ──▶ /api/pdf-excel ──▶ OpenAI                   suma tokens y costo
                            ──▶ /api/finalizar-uso ─────────────────────▶  cierra el uso (ok / error)
```

- La clave de OpenAI solo está en Vercel; nunca llega al navegador.
- Los archivos no se suben: se procesan en el navegador y a la IA solo va el texto de cada página (así no hay límite de tamaño de Vercel).
- Contraseñas guardadas como hash con salt (SHA-256). La sesión es un token firmado (HMAC-SHA256, 12 h) que validan tanto Apps Script como Vercel con el mismo `SESSION_SECRET`.
- Login bloqueado 10 minutos después de 8 intentos fallidos.

## Roles, permisos y límites

- **Admin**: todas las herramientas, sin límite, gestiona usuarios y ve todo el historial.
- **Usuario**: solo las herramientas marcadas en su ficha y hasta **N usos por mes** (vacío = sin límite).
- **1 uso = 1 archivo procesado** por cualquier herramienta (mes calendario, zona horaria del script).
- El límite se controla en el servidor: sin un uso reservado (`/api/iniciar-uso`) las funciones de IA no responden, y cada uso tiene un tope de llamadas a la IA (2 por página + 2 en PDF a Excel; 3 en PDF precios).
- Los usos que terminan con **error no cuentan**; los que quedan "en proceso" (abandonados) sí.
- Máximo 200 páginas por archivo (`MAX_PAGINAS_USO` en `apps-script/Code.gs`).

## Puesta en marcha

### 1. Google Sheet + Apps Script

1. Crea un Google Sheet vacío → **Extensiones › Apps Script**.
2. Pega `apps-script/Code.gs` y, en *Configuración del proyecto*, marca "Mostrar appsscript.json" y pega `apps-script/appsscript.json` (ajusta `timeZone` si hace falta).
3. Ejecuta la función **`instalar`** (autoriza los permisos). En el **registro de ejecución** aparecen:
   - la contraseña inicial del usuario `ADMIN` (no se guarda en la hoja: anótala),
   - `SESSION_SECRET` y `API_SECRET` (también quedan en *Propiedades del script*).
4. **Implementar › Nueva implementación › Aplicación web** — Ejecutar como: *Yo*; Acceso: *Cualquier usuario*. Copia la URL `/exec`.

¿Perdiste la contraseña de ADMIN? Ejecuta `resetearPasswordAdmin` y mírala en el registro.

### 2. Variables de entorno (Vercel › Settings › Environment Variables)

| Variable | Valor |
|---|---|
| `VITE_APPS_SCRIPT_URL` | URL `/exec` de Apps Script |
| `OPENAI_API_KEY` | tu clave de OpenAI |
| `OPENAI_MODEL` | opcional, por defecto `gpt-4.1-mini` |
| `OPENAI_PRECIO_ENTRADA_1M` / `OPENAI_PRECIO_SALIDA_1M` | opcional: USD por millón de tokens, para el costo estimado del historial |
| `SESSION_SECRET` | el de Propiedades del script |
| `API_SECRET` | el de Propiedades del script |

Ver `.env.example`. **Nunca** pongas la clave de OpenAI ni los secretos con prefijo `VITE_`.

### 3. Deploy en Vercel

Importa el repositorio en Vercel (framework: Vite). Vercel publica `dist/` y las funciones de `api/` (las de `api/_lib` son código compartido, no endpoints).

### Desarrollo local

```powershell
npm install
copy .env.example .env.local   # y completa los valores
npm run dev
```

`npm run dev` sirve también las funciones de `/api` (un plugin de `vite.config.ts` las ejecuta igual que Vercel), así que no hace falta `vercel dev`.

```powershell
npm test        # vitest: números, texto de PDF, tablas, búsqueda de códigos, tokens y prueba de punta a punta de PDF precios
npm run lint
npm run build
```

## Agregar una herramienta nueva

1. Agrega su id en `src/herramientas/ids.ts`, `api/_lib/herramientas.ts` y `HERRAMIENTAS` de `apps-script/Code.gs` (y vuelve a implementar el script).
2. Crea `src/herramientas/<id>/` con su componente (export default).
3. Regístrala en `src/herramientas/registro.ts` (nombre, descripción, ícono, ruta).
4. Si usa IA: crea `api/<endpoint>.ts` usando `exigirUso` + `conRegistro` (ver `api/pdf-excel.ts`) y en el cliente `iniciarUso` / `llamarApi` / `finalizarUso` (`src/lib/api.ts`).

## Estructura

```
api/                     Funciones de Vercel (IA y control de usos)
  _lib/                  token, http, openai, appsScript, uso
apps-script/Code.gs      Backend de datos sobre Google Sheets
src/herramientas/        Registro y una carpeta por herramienta
src/pages/               Login, Inicio, Herramienta, Historial, Usuarios
src/components/ui/       Botones, modales, campos, subir-archivo, progreso...
src/lib/                 Cliente Apps Script y API, sesión, caché de tablas, pdf.js, números
```
