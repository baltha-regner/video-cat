# Video CAT — Portal de Videoanálisis y Base de Datos

Aplicación web 100% client-side (React + Vite + TypeScript + Tailwind CSS) para el Área de Videoanálisis de Hockey sobre Césped del **Club Atlético Talleres**, diseñada para integrarse con los datos exportados desde **CorteStats**.

## Desarrollo local

```bash
npm install
npm run dev
```

Verificación de tipos y compilación de producción:

```bash
npm run typecheck
npm run build
```

## Estructura principal

- `src/config.ts`: Branding del club, temporada y listado de categorías (`Primera Damas Blanca`, `Primera Damas Roja`, `Primera Caballeros`, `Sub-16`, `Sub-14`, `Sub-12`).
- `src/types.ts`: Tipos TypeScript del modelo de datos compatible con CorteStats (`Match`, `MatchStats`, `VideoClip`, `AnalystNote`, etc.).
- `src/data/matches.json`: Base de datos centralizada de partidos precargados.
- `public/escudo.png`: Escudo oficial del club en PNG transparente (usado en el encabezado, portada y favicon).
- `public/_redirects`: Regla SPA para Netlify (incluye soporte para Netlify Drop).
- `src/utils/cortestats.ts`: Validador, normalizador y generador de plantillas JSON para importaciones desde CorteStats.
- `src/utils/video.ts`: Parser de URLs de YouTube (video individual, playlists no listadas y saltos `?t=...`) y detección de enlaces placeholder.
- `.github/workflows/ci.yml`: Workflow de GitHub Actions que ejecuta `npm ci`, `npm run typecheck` y `npm run build` en `main` y pull requests.
- `.github/workflows/deploy-pages.yml`: Workflow de GitHub Actions que compila con `VITE_BASE_PATH=/video-cat/`, genera `404.html` para rutas SPA y publica en **GitHub Pages** (`https://baltha-regner.github.io/video-cat/`).

## Sitio publicado

- **GitHub Pages:** https://baltha-regner.github.io/video-cat/
- **Repositorio:** https://github.com/baltha-regner/video-cat

## Cómo cargar nuevos partidos

1. **Directo en código:** Editá `src/data/matches.json` y reemplazá las URLs placeholder (`REEMPLAZAR_VIDEO_...`, `REEMPLAZAR_PLAYLIST_...`, `REEMPLAZAR_CARPETA_DRIVE_...`) por tus enlaces reales de YouTube no listado y Google Drive.
2. **Modo Analista en el navegador:** Hacé clic en **Modo Analista** en la barra superior → **Importar partido (JSON)** para cargar o pegar un export de CorteStats. Una vez verificado en pantalla, hacé clic en **Exportar** para descargar el `matches.json` consolidado y reemplazar `src/data/matches.json` antes de publicar.

## Subir a GitHub

1. Si todavía no tenés `git` instalado en Windows:
   ```powershell
   winget install --id Git.Git -e
   ```
2. Inicializá el repositorio y hacé el primer commit (dentro de `D:\Proyectos\VideoCAT`):
   ```powershell
   git init -b main
   git add .
   git commit -m "chore: initial Video CAT release"
   ```
3. Vinculá tu repositorio de GitHub y subí los cambios:
   ```powershell
   git remote add origin https://github.com/<usuario>/<repo>.git
   git push -u origin main
   ```

## Despliegue gratuito (Netlify / Vercel)

El proyecto ya incluye `netlify.toml`, `public/_redirects`, `vercel.json` y `.nvmrc` (Node 22) con soporte SPA para rutas directas (`/equipo/:teamId` y `/equipo/:teamId/partido/:matchId`) y headers de caché/seguridad:

- **Netlify (automático desde GitHub):** conectá el repositorio. Toma `netlify.toml` automáticamente (`npm run build`, carpeta `dist`, Node 22).
- **Netlify Drop (manual sin GitHub):** corré `npm run build` y arrastrá la carpeta `dist/` a https://app.netlify.com/drop (`public/_redirects` ya se copia a `dist/`).
- **Vercel:** importá el repositorio; toma `vercel.json` automáticamente (framework Vite, comando `npm run build`, salida `dist`).
