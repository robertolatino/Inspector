#!/usr/bin/env bash
# Autodespliegue de Inspector en el servidor interno (ver DEPLOY.md).
#
# Lo lanza cron cada minuto. Si origin/main tiene commits nuevos, deja la copia
# del servidor igual que main y reconstruye el contenedor. Si no hay nada nuevo
# no hace nada ni escribe nada, así que el registro solo recoge despliegues.
#
# Todo va dentro de main(), que bash lee entera antes de ejecutarla: el propio
# `git reset` puede cambiar este archivo mientras corre.
set -euo pipefail

main() {
  local repo
  repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
  cd "$repo"

  # Un build tarda varios minutos: si cron vuelve a lanzar el script mientras
  # tanto, la segunda ejecución sale sin hacer nada.
  exec 9>"/tmp/inspector-autodespliegue-$(id -u).lock"
  flock -n 9 || exit 0

  git fetch --quiet origin main
  local antes despues
  antes="$(git rev-parse HEAD)"
  despues="$(git rev-parse origin/main)"
  [ "$antes" = "$despues" ] && exit 0

  echo "== $(date '+%F %T') ${antes:0:7} -> ${despues:0:7} $(git log -1 --format=%s origin/main)"

  # En el servidor no se edita nada a mano: los archivos sin versionar (.env)
  # se conservan; los cambios locales a archivos versionados se pierden.
  git reset --hard --quiet origin/main

  # Mientras se construye la imagen nueva, el contenedor anterior sigue
  # sirviendo. Si el build falla, se queda el anterior y no se reintenta hasta
  # el siguiente push (HEAD ya apunta al commit fallido).
  local salida
  if salida="$(docker compose up -d --build 2>&1)"; then
    # La imagen anterior queda sin etiqueta; la caché de build de la última
    # semana se guarda para que el siguiente no reinstale todo npm.
    docker image prune -f >/dev/null
    docker builder prune -f --filter until=168h >/dev/null
    echo "   desplegado $(date '+%T')"
  else
    printf '%s\n' "$salida" | tail -n 40
    echo "   FALLO $(date '+%T'): sigue el contenedor anterior"
    exit 1
  fi
}

main "$@"
exit
