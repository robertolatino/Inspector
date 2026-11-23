# Inspector

Herramienta interna de Edelvives para la revisión editorial de contenidos
digitales.

Automatiza el trabajo manual de entrar al backoffice (*publisher*) de **Edelvives
Digital Plus** o **ByME Digital**, buscar las actividades de un libro una por una
y copiarlas a mano. Inspector lee las actividades directamente de la API del
propio backoffice, con **las credenciales del propio usuario**, y devuelve un
Word editable por libro: tipo de actividad, metadatos, vista previa convertida a
texto, solución e imágenes.

## Cómo se usa

```
Login → Extracción por código (uno o varios libros) → un Word por libro / ZIP
```

1. **Login.** Usuario y contraseña del backoffice, más la plataforma. Las
   credenciales se validan contra el publisher: si son incorrectas, no se entra.

   > El backoffice solo permite **una sesión abierta por cuenta**. Si lo tienes
   > abierto en el navegador, Inspector te avisa y, si continúas, esa sesión se
   > cierra. Al salir de Inspector puedes volver a entrar en el backoffice.

2. **Extracción por código.** Se pegan uno o varios *códigos padre* (uno por
   línea, o separados por comas), **sin límite**: si hay más de 50, se procesan
   solos en tandas de 50 (cada petición puede durar como mucho una hora). Cada
   código da un Word con **todas** las actividades cuyo código (ERP o nombre)
   empieza por él. Los Word se descargan uno a uno o todos juntos en un ZIP, y
   se pueden descargar según terminan, sin esperar al resto del lote. Si el
   lote se interrumpe, se puede continuar con los códigos pendientes.

   Qué se extrae:

   - **Toda la información** (por defecto): ficha de la actividad (tipo, etapa,
     curso, asignatura, idioma, estado, autor, fechas y enlace al editor), la
     **vista previa como imagen** (tal como la ve el alumno), la misma vista
     previa convertida a texto editable, la solución y la respuesta modelo si
     la hay. Las imágenes de la actividad se incrustan; en "Completar imagen" y
     "Selecciona para descubrir" con los huecos o zonas numerados dibujados
     encima, para casar la solución ("[1] els") con la imagen.
   - **Solo vistas previas**: una imagen de cada actividad tal como la ve el
     alumno.

   La vista previa la pinta **el propio motor de actividades de la plataforma**,
   cargado desde la página pública del backoffice: no hace falta entrar en el
   backoffice ni abrir cada actividad, y es igual a lo que se ve allí.

   Las actividades vacías o sin solución definida aparecen marcadas en el Word
   en lugar de desaparecer.

3. **Extracción desde Excel.** Igual, pero a partir de un Excel con las columnas
   `GUID/ERP` y `Name` (el del listado de códigos o uno exportado desde
   **Tangerine**; las columnas de sobra se ignoran). Respeta el orden del Excel.

4. **Listado de códigos.** Devuelve el Excel (`GUID/ERP`, `Name`) de las
   actividades de un código padre.

5. **Análisis IA.** Revisión editorial de un libro con Claude: cada actividad
   se envía convertida a texto (la misma conversión que el Word) y vuelven los
   problemas encontrados (solución, ortografía, instrucciones que no encajan
   con la actividad digital...) con su corrección, para revisarlos en pantalla
   o descargarlos en Excel. Admite el curso y los criterios del libro de estilo.
   Sin clave de la API configurada en el servidor, solo estima el coste.

Los resultados sobreviven a una recarga de la pestaña (los Word se guardan en
el navegador y se borran al cerrar sesión), y cualquier ejecución en curso se
puede cancelar.

Un libro real de 739 actividades tarda ~40 s con todo (vistas previas,
imágenes y Word) y ~12 s sin las vistas previas.

## Desarrollo

Requiere **Node ≥ 20.9** (los tests necesitan Node ≥ 22.18, que ejecuta
TypeScript sin transpilador).

```bash
npm install
```

Para las vistas previas (Chromium sin ventana; con `PLAYWRIGHT_HEADFUL=1` se
ve, solo para depurar en local):

```bash
npx playwright install chromium
```

Crea un `.env.local` a partir de `.env.example` — `SESSION_SECRET` es
obligatorio:

```bash
openssl rand -base64 48
```

```bash
npm run dev
```

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo en http://localhost:3000 |
| `npm run build` | Build de producción (`output: 'standalone'`) |
| `npm test` | Tests (conversión de cada tipo de actividad con datos reales, sesión, códigos...) |
| `npm run lint` | ESLint |

> `xlsx` se instala desde `cdn.sheetjs.com`, no desde npm: la última versión
> publicada en npm (0.18.5) arrastra vulnerabilidades sin corregir. Instalar
> requiere salida a ese host.

## Estructura

```
app/
  page.tsx              Server Component: lee la sesión → login o panel
  api/auth/*            Login y logout contra la API del publisher
  api/lote              Extracción por códigos padre (un Word por código)
  api/extractor         Extracción desde Excel (un Word)
  api/recolector        Listado de códigos (Excel)
  api/analisis          Revisión editorial con IA de un libro
components/             Vistas y piezas de interfaz
hooks/
  useNdjsonStream       Único lector del stream de progreso
  useEstadoPersistido   Estado pequeño que sobrevive a una recarga
  useLibrosGuardados    Los Word generados (IndexedDB)
lib/
  extraccion.ts         Un libro de principio a fin: API → vista → imágenes → Word
  actividad/            Modelo y conversión de actividades (funciones puras, con tests)
    normalizar.ts       JSON de la API → Actividad (3 formas de JSON)
    catalogo.ts         Los 28 tipos de actividad (QT_n)
    vista.ts            Cada tipo → vista previa en texto + solución
    html.ts             HTML del editor → nodos (imágenes, tablas, huecos)
    codigos.ts          Coincidencia por código padre, orden, lectura del lote
  docx/
    documento.ts        Nodos → Word
    imagenes.ts         Descarga, reducción y huecos numerados (sharp)
  ia/                   Análisis IA: texto de cada actividad, prompt, tandas, coste
  publisher/
    api/                Cliente de la API (solo lectura), login y actividades
    capturas.ts         Vistas previas con el motor de la plataforma (Playwright)
    selectores.ts       Lo poco del publisher de lo que dependen las vistas previas
  session.ts, sello.ts  Cookie de sesión sellada (AES-256-GCM)
  errores.ts            Qué errores se muestran al usuario y cuáles solo se registran
  plataformas.ts        Catálogo de plataformas; las URLs las decide el servidor
proxy.ts                Puerta de entrada (no es la frontera de seguridad)
tests/fixtures/         Actividades reales, una por tipo, para los tests
```

Notas para quien mantenga esto:

- **Inspector usa la API interna del backoffice** (sin documentar, de OneClick).
  Si un día cambia, lo que hay que tocar está en `lib/publisher/api/` y
  `lib/actividad/normalizar.ts`; los tests con actividades reales dirán qué tipo
  ha dejado de interpretarse. Un tipo de actividad nuevo no rompe nada: se
  vuelca su texto y se avisa en la terminal.
- **La sesión no guarda la contraseña.** Guarda el token que devolvió la
  plataforma, sellado en una cookie `httpOnly`, y la cookie no dura más que el
  token.
- **Inspector no escribe nunca en el publisher**: el cliente de la API solo
  hace GET.

## Despliegue

Contenedor Docker en el servidor interno (`docker compose up -d --build`). Los
requisitos, la configuración y las comprobaciones están en
[`DEPLOY.md`](DEPLOY.md).
