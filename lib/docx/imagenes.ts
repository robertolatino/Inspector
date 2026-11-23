import sharp from 'sharp';
import { claveImagen, type Marca, type RefImagen } from '../actividad/nodos';
import { mapConLimite } from '../concurrencia';

/**
 * Imágenes de las actividades, listas para incrustar en el Word (modo "Toda la
 * información").
 *
 * Se descargan las que usa la propia actividad (públicas, en S3) y, cuando hace
 * falta, se les dibujan encima los huecos numerados ("Completar imagen") o las
 * zonas a descubrir ("Selecciona para descubrir"), para casar la solución en
 * texto ("[1] els") con la imagen.
 *
 * Las originales pesan mucho (PNG de 1-3 MB): se reducen y se pasan a JPEG para
 * que un libro con cientos de imágenes siga siendo un Word manejable.
 */

export interface ImagenLista {
  datos: Buffer;
  ancho: number;
  alto: number;
}

/**
 * Solo se descargan imágenes de los almacenes de la plataforma: el servidor
 * está dentro de la red de la empresa y no debe hacer peticiones a donde diga
 * el contenido de una actividad. De AWS, solo los endpoints de S3
 * (`bucket.s3.eu-central-1.amazonaws.com` y variantes): en otros servicios de
 * `amazonaws.com` (balanceadores, API Gateway...) cualquiera elige el contenido.
 */
const HOSTS_PERMITIDOS = [
  /(^|\.)s3([.-](dualstack|accelerate|[a-z]{2}(-gov)?-[a-z]+-\d))*\.amazonaws\.com$/i,
  /(^|\.)edelvivesdigitalplus\.com$/i,
  /(^|\.)bymedigital\.com$/i,
  /(^|\.)oneclick\.es$/i,
];
const MAX_BYTES = 20 * 1024 * 1024;
const TIMEOUT_MS = 20_000;
const MAX_REDIRECCIONES = 3;
const ANCHO_MAXIMO = 1400;
const CALIDAD_JPEG = 80;
const COLOR_MARCA = '#E53935';

export function urlPermitida(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && HOSTS_PERMITIDOS.some((p) => p.test(u.hostname));
  } catch {
    return false;
  }
}

const REINTENTOS = 2;

/**
 * GET que sigue las redirecciones a mano, comprobando cada destino: si no, un
 * host permitido podría redirigir a uno interno. null si algún salto no está
 * permitido.
 */
async function pedir(url: string, signal: AbortSignal): Promise<Response | null> {
  let actual = url;
  for (let saltos = 0; saltos <= MAX_REDIRECCIONES; saltos++) {
    if (!urlPermitida(actual)) return null;
    const respuesta = await fetch(actual, { signal, redirect: 'manual' });
    if (respuesta.status < 300 || respuesta.status >= 400) return respuesta;
    await respuesta.body?.cancel();
    const destino = respuesta.headers.get('location');
    if (!destino) return null;
    actual = new URL(destino, actual).toString();
  }
  return null;
}

async function descargar(url: string, signal?: AbortSignal): Promise<Buffer | null> {
  if (!urlPermitida(url)) return null;

  for (let intento = 0; intento <= REINTENTOS; intento++) {
    if (signal?.aborted) return null;
    if (intento > 0) await new Promise((r) => setTimeout(r, 600 * intento));
    try {
      const respuesta = await pedir(
        url,
        signal ? AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]) : AbortSignal.timeout(TIMEOUT_MS),
      );
      if (!respuesta) return null;
      // 4xx: la imagen no existe o no es accesible; reintentar no lo arregla.
      if (respuesta.status >= 400 && respuesta.status < 500) return null;
      if (!respuesta.ok) continue;
      const longitud = Number(respuesta.headers.get('content-length') ?? 0);
      if (longitud > MAX_BYTES) return null;
      const datos = Buffer.from(await respuesta.arrayBuffer());
      return datos.length > MAX_BYTES ? null : datos;
    } catch {
      /* red o timeout: se reintenta */
    }
  }
  return null;
}

function escaparXml(t: string): string {
  return t.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** SVG con los recuadros numerados, del tamaño real de la imagen. */
export function svgMarcas(ancho: number, alto: number, marcas: Marca[], refAncho?: number | null, refAlto?: number | null): string {
  // Las coordenadas en px están sobre el tamaño con que la plataforma pinta la
  // imagen, que puede no ser su tamaño real.
  const fx = refAncho ? ancho / refAncho : 1;
  const fy = refAlto ? alto / refAlto : fx;
  const grosor = Math.max(2, Math.round(ancho / 400));
  const radio = Math.max(11, Math.round(ancho / 70));

  const piezas = marcas.map((m) => {
    const [x, y, w, h] =
      m.unidad === '%'
        ? [(m.x / 100) * ancho, (m.y / 100) * alto, (m.ancho / 100) * ancho, (m.alto / 100) * alto]
        : [m.x * fx, m.y * fy, m.ancho * fx, m.alto * fy];
    const cx = Math.max(radio, x);
    const cy = Math.max(radio, y);
    return (
      `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" ` +
      `fill="none" stroke="${COLOR_MARCA}" stroke-width="${grosor}" rx="3"/>` +
      `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${radio}" fill="${COLOR_MARCA}"/>` +
      `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" fill="#fff" font-family="Arial, Helvetica, sans-serif" ` +
      `font-weight="bold" font-size="${Math.round(radio * 1.2)}" text-anchor="middle" dominant-baseline="central">` +
      `${escaparXml(m.etiqueta)}</text>`
    );
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho}" height="${alto}">${piezas.join('')}</svg>`;
}

async function procesar(original: Buffer, ref: RefImagen): Promise<ImagenLista> {
  let base = original;

  if (ref.marcas?.length) {
    const meta = await sharp(original, { failOn: 'none' }).metadata();
    if (meta.width && meta.height) {
      base = await sharp(original, { failOn: 'none' })
        .composite([{ input: Buffer.from(svgMarcas(meta.width, meta.height, ref.marcas, ref.ancho, ref.alto)), top: 0, left: 0 }])
        .png()
        .toBuffer();
    }
  }

  const { data, info } = await sharp(base, { failOn: 'none', limitInputPixels: 80_000_000 })
    .rotate()
    .resize({ width: ANCHO_MAXIMO, withoutEnlargement: true })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: CALIDAD_JPEG, mozjpeg: true })
    .toBuffer({ resolveWithObject: true });

  return { datos: data, ancho: info.width, alto: info.height };
}

/**
 * Descarga (una vez por URL) y prepara todas las imágenes. Devuelve un mapa
 * por `claveImagen`: null si no se pudo, y el Word pondrá un marcador.
 */
export async function prepararImagenes(
  refs: RefImagen[],
  opciones: { concurrencia?: number; signal?: AbortSignal; avisar?: (mensaje: string) => void } = {},
): Promise<Map<string, ImagenLista | null>> {
  const { concurrencia = 8, signal, avisar = () => {} } = opciones;
  const cancelado = () => signal?.aborted ?? false;

  const urls = [...new Set(refs.map((r) => r.url))];
  const originales = new Map<string, Buffer | null>();
  let fallidas = 0;

  await mapConLimite(
    urls,
    concurrencia,
    async (url) => {
      originales.set(url, await descargar(url, signal));
      if (!originales.get(url)) fallidas++;
    },
    cancelado,
  );

  const unicas = new Map(refs.map((r) => [claveImagen(r), r]));
  const listas = new Map<string, ImagenLista | null>();
  await mapConLimite(
    [...unicas.entries()],
    Math.max(2, Math.floor(concurrencia / 2)),
    async ([clave, ref]) => {
      const original = originales.get(ref.url);
      if (!original) return void listas.set(clave, null);
      try {
        listas.set(clave, await procesar(original, ref));
      } catch {
        fallidas++;
        listas.set(clave, null);
      }
    },
    cancelado,
  );

  if (fallidas > 0) avisar(`${fallidas} imagen(es) no se pudieron descargar o leer: aparecen como [IMAGEN].`);
  return listas;
}
