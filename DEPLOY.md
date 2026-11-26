# Despliegue

Inspector se ejecuta como contenedor Docker en el servidor interno de la
empresa y se usa desde el navegador en `http://<IP-del-servidor>:8080`.

La imagen la construye el [`Dockerfile`](Dockerfile) (tres etapas, servidor
mínimo de `output: 'standalone'`, usuario `pwuser` sin privilegios) y
[`compose.yaml`](compose.yaml) fija cómo se arranca.

---

## 1. Requisitos del servidor

- **Docker** con el plugin **Compose** (`docker compose version`).
- **Memoria:** cada extracción con vistas previas abre un Chromium con 4
  pestañas, que puede llegar a ~1 GB. Con 4 GB libres caben varias a la vez; si
  va justo, baja `EXTRACTOR_CONCURRENCIA`.
- **CPU:** 2 núcleos o más.
- **Salida a internet:**
  - Al construir la imagen: Docker Hub, `mcr.microsoft.com`, el registro de npm
    y `cdn.sheetjs.com`.
  - Al ejecutar: la API y la página pública del publisher
    (`edelvivesdigitalplus.com`, `bymedigital.com`), las imágenes en S3
    (`*.s3.*.amazonaws.com`) y, solo si se usa el Análisis IA, `api.anthropic.com`.

## 2. Primera instalación

```bash
git clone <url-del-repositorio> inspector-edv
cd inspector-edv
cp .env.example .env
```

Edita `.env` y rellena `SESSION_SECRET` con un valor aleatorio de al menos 32
caracteres:

```bash
openssl rand -base64 48
```

Protege el archivo, que contiene secretos:

```bash
chmod 600 .env
```

Construye y arranca:

```bash
docker compose up -d --build
```

Inspector queda en `http://<IP-del-servidor>:8080` y se reinicia solo si el
contenedor o el servidor se reinician.

## 3. Operación

| Tarea | Comando |
| --- | --- |
| Actualizar a la última versión | `git pull && docker compose up -d --build` |
| Ver el registro | `docker compose logs -f inspector` |
| Consumo de memoria y CPU | `docker stats inspector` |
| Parar / arrancar | `docker compose stop` / `docker compose start` |
| Borrar imágenes antiguas tras actualizar | `docker image prune` |

El registro rota solo (3 archivos de 10 MB, ver `compose.yaml`).

## 4. Variables de entorno

Van en `.env`, que nunca se versiona ni entra en la imagen.

| Variable | Obligatoria | Qué hace |
| --- | --- | --- |
| `SESSION_SECRET` | **Sí** | Clave con la que se cifra la cookie de sesión (AES-256-GCM). Mínimo 32 caracteres. Si falta, el login falla y el motivo queda en el registro. Cambiarla cierra todas las sesiones abiertas. |
| `INSPECTOR_PUERTO` | No (8080) | Puerto del servidor por el que se entra (`http://<IP>:<puerto>`). Lo usa `compose.yaml`; dentro del contenedor siempre es 8080. |
| `COOKIE_SECURE` | Ya la fija `compose.yaml` | `false` para entrar por HTTP. Si algún día se sirve por HTTPS, quítala de `compose.yaml`. |
| `ANTHROPIC_API_KEY` | Para el Análisis IA | Clave de la API de Claude ([platform.claude.com/settings/keys](https://platform.claude.com/settings/keys)); se factura aparte de claude.ai. Sin ella, la pestaña solo estima el coste. Conviene darle a Inspector su propio *workspace* con límite de gasto mensual. |
| `IA_MODELO` | No (`claude-opus-5-5`) | Modelo de la revisión. Los precios con los que se calcula el coste están en `lib/ia/precios.ts`. |
| `IA_ESFUERZO` | No (`medium`) | `low` · `medium` · `high` · `xhigh` · `max`: más esfuerzo, revisión más profunda pero más cara y lenta. |
| `EXTRACTOR_CONCURRENCIA` | No (4) | Pestañas de Chromium en paralelo para las vistas previas (máximo 8). Más es más rápido pero usa más memoria. |

No definas `PLAYWRIGHT_HEADFUL` en el servidor: es solo para ver Chromium al
depurar en local, y en el servidor no hay pantalla.

## 5. Seguridad

- **HTTP sin cifrar.** Sin dominio ni certificado, la contraseña del
  backoffice y la cookie de sesión viajan sin cifrar por la red interna. Es
  aceptable para un uso interno y puntual en una red de confianza. Si hace
  falta cifrar, se puede poner delante un proxy con certificado propio (por
  ejemplo, Caddy con `tls internal`, que funciona con una IP) y quitar
  `COOKIE_SECURE` de `compose.yaml`.
- **Solo red interna.** El puerto 8080 no debe ser accesible desde internet:
  restríngelo en el firewall del servidor a la red de la oficina.
- **Credenciales.** Inspector no guarda contraseñas: valida el login contra
  el publisher y conserva solo el token, cifrado en una cookie `httpOnly`.
  Nunca escribe en el publisher: su cliente de la API solo hace lecturas.
- **Datos en el navegador.** Los Word generados se guardan en el navegador
  para sobrevivir a una recarga y se borran al cerrar sesión. En un equipo
  compartido, cierra sesión al terminar.
- **Errores.** Al usuario solo le llegan mensajes pensados para él; los
  detalles internos (rutas, trazas) quedan en el registro del contenedor.
- **Análisis IA.** Si se configura `ANTHROPIC_API_KEY`, el texto de las
  actividades revisadas se envía a la API de Anthropic.

## 6. Comprobación después de desplegar

1. `docker compose exec inspector whoami` devuelve `pwuser`, no `root`.
2. En `http://<IP>:8080`, un login con credenciales correctas abre el panel;
   con incorrectas aparece *"Usuario o contraseña incorrectos"* (o el motivo
   que dé la plataforma), no un timeout.
3. `curl -i -X POST http://<IP>:8080/api/recolector` responde `401`.
4. Extrae un libro pequeño con "Toda la información": los mensajes de la
   terminal llegan poco a poco, no todos de golpe al final, y el Word trae las
   vistas previas como imagen.
5. Al terminar, `docker stats inspector` muestra que la memoria vuelve a bajar.
   Si no baja, quedan procesos de Chromium sin cerrar.

## 7. Problemas frecuentes

| Síntoma | Causa probable |
| --- | --- |
| El login parece funcionar pero vuelve al formulario | La cookie exige HTTPS: falta `COOKIE_SECURE: "false"` en `compose.yaml`. |
| "Error interno del servidor" | El detalle está en `docker compose logs inspector`. |
| "Aviso: No se pudo preparar el motor de vista previa..." y Word sin vistas previas | El contenedor no llega a la página del publisher, o el backoffice ha cambiado (ver `lib/publisher/selectores.ts`). |
| El build falla al instalar dependencias | Sin salida a `cdn.sheetjs.com` o al registro de npm. |
