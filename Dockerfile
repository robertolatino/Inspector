# Imagen de Inspector en tres etapas: solo lo necesario para ejecutar llega a la
# imagen final, que corre con el servidor mínimo de `output: 'standalone'` y sin
# privilegios de root.

# --- 1. Dependencias -------------------------------------------------------
# `npm ci` respeta el lockfile: builds reproducibles.
# xlsx se instala desde cdn.sheetjs.com (la versión de npm tiene vulnerabilidades
# sin arreglo), así que el build necesita salida a ese host.
FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

# --- 2. Compilación --------------------------------------------------------
FROM node:22-bookworm-slim AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Genera .next/standalone con solo el node_modules que el servidor usa de verdad.
RUN npm run build

# --- 3. Ejecución ----------------------------------------------------------
# La imagen oficial de Playwright ya trae Chromium y sus librerías del sistema.
# El tag debe coincidir con la versión de playwright del lockfile (1.65.0).
FROM mcr.microsoft.com/playwright:v1.65.0-noble AS runner
WORKDIR /app

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=8080 \
    HOSTNAME=0.0.0.0

# pwuser viene en la imagen de Playwright. Es el dueño de /app para que Next
# pueda escribir su caché en .next/cache si alguna vez lo necesita.
COPY --from=builder --chown=pwuser:pwuser /app/.next/standalone ./
COPY --from=builder --chown=pwuser:pwuser /app/.next/static ./.next/static
# `standalone` no incluye public/ (logotipo e isotipo del sistema de diseño).
COPY --from=builder --chown=pwuser:pwuser /app/public ./public

USER pwuser

EXPOSE 8080

# `docker compose ps` muestra si responde de verdad (la imagen no trae curl; Node sí).
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8080/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
