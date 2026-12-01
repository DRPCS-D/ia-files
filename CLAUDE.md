# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

IA Files is a web app with independent file tools backed by AI (OpenAI): **PDF a Excel** and **PDF precios** (write prices from an Excel list next to each code in a PDF catalog). `README.md` has the setup and deploy steps (Google Sheet, Apps Script, Vercel env vars).

UI text, identifiers, comments and commit messages are in Spanish. Keep it that way.

## Commands

```bash
npm run dev          # Vite + the /api functions (no `vercel dev` needed)
npm run build        # tsc -b (app, node and api projects) + vite build
npm run lint         # oxlint; existing react set-state-in-effect / only-export-components warnings are expected
npm test             # vitest run
npx vitest run src/lib/numeros.test.ts                      # one file
npx vitest run src/lib/numeros.test.ts -t "formatearPrecio" # one test by name
python scripts/generar-logo.py   # regenerate logo.svg, favicon and PWA icons (needs Pillow); don't hand-edit them
```

In dev, the `apiLocal` plugin in `vite.config.ts` runs `api/<name>.ts` for `/api/<name>` and loads server variables from `.env` / `.env.local` (see `.env.example`). To exercise the app without real services, point `VITE_APPS_SCRIPT_URL` and `OPENAI_BASE_URL` at a local mock.

## Architecture

Three runtimes share the work:

1. **Browser** (Vite + React SPA): all PDF/Excel processing (pdf.js, pdf-lib, read/write-excel-file). Files are never uploaded; only extracted page text or column headers go to the server.
2. **Vercel Functions** (`api/`): the only place with the OpenAI key. `api/_lib/` is shared code, not endpoints.
3. **Google Apps Script** (`apps-script/Code.gs`) over a Google Sheet: users, permissions, monthly limits and usage history.

The browser has two clients: `src/lib/appsScript.ts` (login, users, history; talks to Apps Script directly, POST as `text/plain` to avoid a CORS preflight) and `src/lib/api.ts` (the Vercel functions, Bearer token).

### Auth

Apps Script `login` issues an HMAC-SHA256 token that Vercel verifies locally with the same `SESSION_SECRET`. The format is implemented twice and must stay identical: `firmar_` / `verificarToken_` in `Code.gs` and `api/_lib/token.ts`. Actions only the server may call are gated by `API_SECRET`. Permissions and limits are enforced from the user's current Sheet row, not from what the token says.

### Usage lifecycle (limits and cost)

One processed file = one "uso". `/api/iniciar-uso` reserves it (Apps Script checks permission and the monthly limit under a lock) and returns a signed `usoToken`. Every AI endpoint requires it (`exigirUso`) and wraps the model call in `conRegistro`, which counts the call against a per-use cap (`maxLlamadas_`) and records tokens and cost. `/api/finalizar-uso` closes it as `ok` or `error`; only `error` is refunded, and a use can be closed once.

`MAX_PAGINAS_USO` (200) in `Code.gs` applies to every tool, including PDF precios (kept on purpose for now). `src/herramientas/limites.ts` mirrors it so the tools can warn before the server rejects.

### Tools

A tool id lives in three places that must match: `src/herramientas/ids.ts`, `api/_lib/herramientas.ts` and `HERRAMIENTAS` in `Code.gs`. UI registration is `src/herramientas/registro.ts`. Tools are opened from the Inicio cards; the top menu intentionally holds only Inicio, Historial and Usuarios.

### PDF a Excel pipeline

`textoParaIA` (`src/lib/textoPdf.ts`) turns page items into text where table rows are aligned to common columns with `" | "`, empty cells included. The prompt and JSON schema in `api/pdf-excel.ts` depend on that format, so change them together. The model flags `continuaAnterior`, and `incorporarPagina` appends those rows to the previous table. Document titles (`titulos`) and closing totals (`totales`) are kept apart from `filas`, so they don't affect column typing; `verificarTotales` compares column sums against the PDF totals. A column is written to Excel as numbers only if every non-empty cell is a clean number (`columnasNumericas`); `aNumero` deliberately rejects leading zeros and non-thousands spaces so codes stay text.

### PDF precios

Code matching and stamping are deterministic and client-side (`buscarCodigos.ts`, `estamparPrecios.ts`), in PDF user-space coordinates, which pdf.js and pdf-lib share. AI is only the optional column detection (`api/mapear-columnas.ts`).

Pure logic lives apart from pdf.js and React so vitest can cover it. The `integracion.test.ts` files build PDFs with pdf-lib and read them with `pdfjs-dist/legacy`; their `standardFontDataUrl` warnings are harmless. Use synthetic data in tests, not client files.

## Things that break easily

- **Pushing does not deploy Apps Script.** After editing `Code.gs`, it has to be pasted into the editor and published as a new version of the web app. Say so when you change it.
- Sheet columns are read by index (`COL_*` plus `ENCABEZADOS`); changing them requires migrating the existing sheet.
- Writes in `Code.gs` call `bumpRevision_`; the table cache in `src/lib/tablas.ts` only refetches tables whose revision changed.
- Files under `api/` (tests included) need `.js` extensions on relative imports (`nodenext`).
- `erasableSyntaxOnly` is on: no enums or constructor parameter properties.
- A new endpoint exports `POST` (web `Request` → `Response`, via `manejar`) and needs its `maxDuration` entry in `vercel.json`.
- `version` in `package.json` is shown in the UI and names the service worker cache.
