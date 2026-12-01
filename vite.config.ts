import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { Readable } from 'node:stream'
import { defineConfig, loadEnv, type Plugin, type ViteDevServer } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const pkg = JSON.parse(readFileSync(path.resolve(import.meta.dirname, 'package.json'), 'utf-8'))
const APP_VERSION: string = pkg.version
const APP_NOMBRE: string = pkg.name

/**
 * Genera dist/sw.js a partir de scripts/sw-template.js con el nombre y la
 * version ya inyectados. El service worker NO vive en public/ a proposito:
 * si estuviera ahi, Vite lo copiaria tal cual (sin la version real) y el
 * nombre del cache podria no coincidir con lo publicado.
 */
function swVersionado(): Plugin {
  return {
    name: 'sw-versionado',
    closeBundle() {
      const plantilla = readFileSync(path.resolve(import.meta.dirname, 'scripts/sw-template.js'), 'utf-8')
      const contenido = plantilla.replaceAll('__APP_NOMBRE__', APP_NOMBRE).replaceAll('__APP_VERSION__', APP_VERSION)
      writeFileSync(path.resolve(import.meta.dirname, 'dist/sw.js'), contenido)
    },
  }
}

/**
 * Solo en `npm run dev`: sirve /api/<nombre> ejecutando api/<nombre>.ts igual que Vercel
 * (handlers `export const POST = (req: Request) => Response`). Así no hace falta `vercel dev`.
 * Las variables de servidor (OPENAI_API_KEY, SESSION_SECRET...) se leen de .env / .env.local.
 */
function apiLocal(): Plugin {
  return {
    name: 'api-local',
    apply: 'serve',
    configureServer(server: ViteDevServer) {
      Object.assign(process.env, loadEnv(server.config.mode, process.cwd(), ''))
      server.middlewares.use('/api', async (req, res) => {
        const nombre = (req.url || '').split('?')[0].replace(/^\/+/, '')
        if (!/^[a-z0-9-]+$/.test(nombre)) {
          res.statusCode = 404
          return res.end('No encontrado')
        }
        try {
          const modulo = (await server.ssrLoadModule(`/api/${nombre}.ts`)) as Record<string, (r: Request) => Promise<Response>>
          const handler = modulo[req.method || 'GET']
          if (!handler) {
            res.statusCode = 405
            return res.end('Método no permitido')
          }
          const headers = new Headers()
          for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v)
          const tieneCuerpo = req.method !== 'GET' && req.method !== 'HEAD'
          const request = new Request(`http://localhost${req.originalUrl}`, {
            method: req.method,
            headers,
            body: tieneCuerpo ? (Readable.toWeb(req) as ReadableStream) : undefined,
            duplex: 'half',
          } as RequestInit)
          const respuesta = await handler(request)
          res.statusCode = respuesta.status
          respuesta.headers.forEach((v, k) => res.setHeader(k, v))
          res.end(Buffer.from(await respuesta.arrayBuffer()))
        } catch (e) {
          server.ssrFixStacktrace(e as Error)
          console.error(e)
          res.statusCode = 500
          res.end(JSON.stringify({ ok: false, error: 'Error en la función local: ' + (e as Error).message }))
        }
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), swVersionado(), apiLocal()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSION),
  },
  build: {
    outDir: 'dist',
  },
})
