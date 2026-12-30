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

## Backend en tiempo real (Firebase Firestore + Auth)

Video CAT guarda y sincroniza los partidos en tiempo real usando **Cloud Firestore** y protege el **Modo Analista (`/admin`)** con **Firebase Authentication (Email/Password)** y reglas estrictas en `firestore.rules`.

### Configuración inicial de Firebase

1. Creá un proyecto en [Firebase Console](https://console.firebase.google.com/).
2. **Cloud Firestore:** creá la base de datos y desplegá las reglas de `firestore.rules` (lectura pública para entrenadores/jugadores; escritura únicamente para UIDs presentes en la colección `admins`).
3. **Authentication:** activá **Sign-in method → Email/Password** y creá tu usuario de analista manualmente (no hay registro público en la app).
4. **Autorizar analista:** en Firestore Database, creá una colección llamada `admins` y agregá un documento cuyo **Document ID sea tu UID de Authentication** (puede tener un campo `role: "admin"` o estar vacío).
5. **Variables de entorno:**
   - Local: copiá `.env.example` a `.env.local` y completá los 6 valores `VITE_FIREBASE_*` de tu app web de Firebase.
   - GitHub Pages: cargá esos mismos 6 valores en `Settings → Secrets and variables → Actions → Variables` (el workflow `.github/workflows/deploy-pages.yml` los inyecta en el build).
6. **Primeros partidos:** iniciá sesión en `/login`, entrá a `/admin` y tocá **Cargar los 4 partidos de ejemplo** (o **+ Nuevo partido** / **Importar JSON** de CorteStats).

> Si las variables `VITE_FIREBASE_*` todavía no están definidas, el sitio público funciona en modo demo leyendo `src/data/matches.json` sin romperse.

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
