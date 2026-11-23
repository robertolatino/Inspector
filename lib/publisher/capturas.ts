import type { Browser, BrowserContext, Page } from 'playwright';
import type { Actividad } from '../actividad/tipos';
import type { ImagenLista } from '../docx/imagenes';
import { ErrorVisible } from '../errores';
import { urlBaseDe } from '../plataformas';
import type { PlataformaId } from '../types';
import { crearContexto, lanzarNavegador } from './navegador';
import { PETICIONES_BLOQUEADAS, SELECTORES } from './selectores';

/**
 * Vista previa de cada actividad como imagen, pintada con el **propio motor
 * de la plataforma** ("Lemonade"), sin entrar en el backoffice (que solo admite
 * una sesión por cuenta y exige más estado que el token):
 *
 * 1. Se abre una página pública del publisher (la de login, sin sesión), que
 *    carga todo el JavaScript de la aplicación, motor de actividades incluido.
 * 2. Se localiza ese motor entre los módulos de webpack y se le pasa el JSON
 *    de cada actividad, que ya tenemos de la API: pinta la actividad igual que
 *    el backoffice (es el mismo código), sin pedir nada más a la plataforma.
 * 3. Se pintan por tandas en varias pestañas y se captura cada una.
 *
 * Un libro de 736 actividades tarda ~30 s con 4 pestañas.
 */

const ANCHO_PREVIA = 860;
const CALIDAD_JPEG = 72;
const ACTIVIDADES_POR_TANDA = 10;
const TIMEOUT_ARRANQUE = 45_000;
const TIMEOUT_TANDA = 10_000;
/** Imágenes que todavía no tienen `src` pasado este tiempo: se dan por vacías. */
const ESPERA_SIN_SRC = 1_500;
const SONDEO_MS = 60;
/** Lecturas iguales seguidas para dar una actividad por terminada. */
const LECTURAS_ESTABLES = 2;
const ALTO_MAXIMO = 12_000;
const CONCURRENCIA_POR_DEFECTO = 4;
/** Actividades que pinta una pestaña antes de cambiarla por una limpia. */
const RECICLAR_CADA = 2_000;

/**
 * El motor de la plataforma no se pudo preparar: Chromium no arranca, la
 * página del publisher no carga o ha cambiado tras una actualización.
 */
export class MotorVistaPreviaError extends ErrorVisible {
  constructor(motivo: string) {
    super(`No se pudo preparar el motor de vista previa de la plataforma: ${motivo}`);
    this.name = 'MotorVistaPreviaError';
  }
}

function concurrencia(): number {
  const n = Number(process.env.EXTRACTOR_CONCURRENCIA);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 8) : CONCURRENCIA_POR_DEFECTO;
}

interface ItemPintar {
  id: string;
  guid: string;
  nombre: string;
  json: Record<string, unknown>;
}

interface EstadoCaja {
  error: boolean;
  pintada: boolean;
  sinSrc: number;
  cargando: number;
  firma: string;
}

/**
 * Código que se ejecuta DENTRO de la página: localiza React y el motor entre
 * los módulos de webpack y deja `window.__inspector` con `pintar` y `estado`.
 * Devuelve null si todo fue bien, o el motivo del fallo.
 *
 * Va como texto a propósito: si fuera una función, Playwright la serializaría
 * con `toString()` después de pasar por el compilador de Next, que podría
 * meterle helpers (`_object_spread`...) que no existen en la página.
 */
const SCRIPT_MOTOR = String.raw`(function (cfg) {
  var registro = window[cfg.chunk];
  if (!registro || typeof registro.push !== 'function') return 'no se encontró el código de la aplicación';

  var req = null;
  registro.push([[Symbol('inspector')], {}, function (r) { req = r; }]);
  if (!req || !req.m) return 'no se pudo acceder a los módulos de la aplicación';

  var ids = Object.keys(req.m);
  function buscar(texto, valido) {
    for (var k = 0; k < ids.length; k++) {
      var fuente = '';
      try { fuente = String(req.m[ids[k]]); } catch (e) { continue; }
      if (!texto(fuente)) continue;
      try { var m = req(ids[k]); if (valido(m)) return m; } catch (e) { /* siguiente */ }
    }
    return null;
  }

  var L = buscar(function (s) { return s.indexOf(cfg.marca) !== -1; },
    function (m) { return m && typeof m.useLemonadeQuestion === 'function' && !!m.Lemonade; });
  if (!L) return 'no se encontró el motor de actividades (Lemonade)';
  var R = buscar(function (s) { return s.indexOf('react.transitional.element') !== -1 || s.indexOf('react.element') !== -1; },
    function (m) { return m && typeof m.createElement === 'function' && typeof m.useState === 'function' && typeof m.Component === 'function'; });
  if (!R) return 'no se encontró React';
  var RD = buscar(function (s) { return s.indexOf('createRoot') !== -1 && s.indexOf('hydrateRoot') !== -1; },
    function (m) { return m && typeof m.createRoot === 'function'; });
  if (!RD) return 'no se encontró react-dom';

  try { if (L.setConfig) L.setConfig({ lang: 'es', debounceTime: 0, showSampleAnswer: true }); } catch (e) { /* vale la de por defecto */ }

  // La página de login se sustituye por un lienzo en blanco.
  document.body.innerHTML = '';
  document.body.style.cssText = 'margin:0;background:#fff';
  var lienzo = document.createElement('div');
  lienzo.style.cssText = 'width:' + cfg.ancho + 'px;background:#fff';
  document.body.appendChild(lienzo);

  // Si una actividad rompe el motor, solo se pierde esa.
  class Barrera extends R.Component {
    constructor(props) { super(props); this.state = { roto: false }; }
    static getDerivedStateFromError() { return { roto: true }; }
    componentDidCatch() { this.props.caja.dataset.error = '1'; }
    render() { return this.state.roto ? null : this.props.children; }
  }

  var raices = [];
  window.__inspector = {
    pintar: function (items) {
      raices.forEach(function (r) { try { r.unmount(); } catch (e) { /* ya desmontada */ } });
      raices = [];
      lienzo.innerHTML = '';

      items.forEach(function (it) {
        var caja = document.createElement('div');
        caja.id = it.id;
        caja.style.cssText = 'padding:16px;background:#fff';
        lienzo.appendChild(caja);

        // Igual que el visor del backoffice (función Z1 de su código): las
        // preguntas antiguas se envuelven; las del editor nuevo van tal cual.
        var datos = it.json && !it.json.isBackOffice
          ? { data: Object.assign({}, it.json, { reference: it.guid }), reference: it.guid, title: it.nombre || '', metadata: it.json.metadata || {} }
          : it.json;

        function Vista() {
          var ejercicio = L.useLemonadeQuestion({ data: datos }).exercise;
          return R.createElement(L.Lemonade, null, R.createElement(ejercicio.Question));
        }

        try {
          var raiz = RD.createRoot(caja);
          raiz.render(R.createElement(Barrera, { caja: caja }, R.createElement(Vista)));
          raices.push(raiz);
        } catch (e) {
          caja.dataset.error = '1';
        }
      });
    },

    estado: function (lista) {
      return lista.map(function (id) {
        var caja = document.getElementById(id);
        if (!caja || caja.dataset.error) return { error: true, pintada: false, sinSrc: 0, cargando: 0, firma: '' };
        var imgs = Array.prototype.slice.call(caja.querySelectorAll('img'));
        return {
          error: false,
          pintada: !!caja.querySelector(cfg.selector),
          sinSrc: imgs.filter(function (i) { return !i.getAttribute('src'); }).length,
          cargando: imgs.filter(function (i) { return i.getAttribute('src') && !i.complete; }).length,
          firma: Math.round(caja.getBoundingClientRect().height) + '|' + imgs.length + '|' + (caja.textContent || '').length
        };
      });
    },

    // Posición de cada caja en el documento (null si no se pintó), para
    // recortarlas de una sola captura de la página entera.
    medidas: function (lista) {
      return lista.map(function (id) {
        var caja = document.getElementById(id);
        if (!caja || caja.dataset.error || !caja.querySelector(cfg.selector)) return null;
        var r = caja.getBoundingClientRect();
        return { x: r.left + window.scrollX, y: r.top + window.scrollY, ancho: r.width, alto: r.height };
      });
    }
  };
  return null;
})`;

interface Medida {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

/** Espera a que cada caja de la tanda esté pintada, con sus imágenes y quieta. */
async function esperarTanda(page: Page, ids: string[]): Promise<Set<string>> {
  const inicio = Date.now();
  const listas = new Set<string>();
  const anteriores = new Map<string, string>();
  const estables = new Map<string, number>();

  while (Date.now() - inicio < TIMEOUT_TANDA && listas.size < ids.length) {
    const estados = await page.evaluate(
      (lista) => (window as unknown as { __inspector: { estado(l: string[]): EstadoCaja[] } }).__inspector.estado(lista),
      ids,
    );
    estados.forEach((e, k) => {
      const id = ids[k];
      if (listas.has(id)) return;
      if (e.error) return void listas.add(id);
      const cargada = e.pintada && e.cargando === 0 && (e.sinSrc === 0 || Date.now() - inicio > ESPERA_SIN_SRC);
      const n = cargada && anteriores.get(id) === e.firma ? (estables.get(id) ?? 0) + 1 : 0;
      estables.set(id, n);
      anteriores.set(id, e.firma);
      if (n >= LECTURAS_ESTABLES) listas.add(id);
    });
    if (listas.size < ids.length) await page.waitForTimeout(SONDEO_MS);
  }
  return listas;
}

/**
 * Captura cada actividad de la tanda: scroll hasta ella y recorte de la
 * ventana en JPEG.
 *
 * Medido, es lo más rápido: `locator.screenshot` espera a que el elemento
 * esté quieto en cada llamada, y tanto `fullPage` como capturar la página
 * entera para recortarla después obligan a Chromium a componer miles de
 * píxeles que no se usan.
 */
async function capturarTanda(page: Page, ids: string[]): Promise<(ImagenLista | null)[]> {
  const medidas = (await page.evaluate(
    (lista) => (window as unknown as { __inspector: { medidas(l: string[]): (Medida | null)[] } }).__inspector.medidas(lista),
    ids,
  )) as (Medida | null)[];

  // La ventana tiene que poder contener la actividad más alta de la tanda.
  const altoMaximo = Math.max(0, ...medidas.map((m) => m?.alto ?? 0));
  const vp = page.viewportSize();
  if (vp && altoMaximo + 20 > vp.height) {
    await page.setViewportSize({ width: vp.width, height: Math.min(ALTO_MAXIMO, Math.ceil(altoMaximo + 20)) });
  }

  const salida: (ImagenLista | null)[] = [];
  for (const m of medidas) {
    if (!m || m.ancho < 1 || m.alto < 1) {
      salida.push(null);
      continue;
    }
    const desplazado = await page.evaluate((y) => {
      window.scrollTo(0, y);
      return window.scrollY;
    }, Math.floor(m.y));
    const clip = {
      x: Math.floor(m.x),
      y: Math.max(0, Math.floor(m.y) - desplazado),
      width: Math.ceil(m.ancho),
      height: Math.min(Math.ceil(m.alto), ALTO_MAXIMO),
    };
    const datos = await page
      .screenshot({ clip, type: 'jpeg', quality: CALIDAD_JPEG, animations: 'disabled', caret: 'hide' })
      .catch(() => null);
    salida.push(datos ? { datos, ancho: clip.width, alto: clip.height } : null);
  }
  return salida;
}

/** Abre una pestaña con la página pública del publisher y deja el motor listo. */
async function abrirPestana(contexto: BrowserContext, plataforma: PlataformaId): Promise<Page> {
  const page = await contexto.newPage();
  await page.goto(`${urlBaseDe(plataforma)}${SELECTORES.rutaArranque}`, { waitUntil: 'load', timeout: TIMEOUT_ARRANQUE });
  await page.waitForFunction((chunk) => !!(window as unknown as Record<string, unknown>)[chunk], SELECTORES.chunkWebpack, {
    timeout: TIMEOUT_ARRANQUE,
  });
  const cfg = { chunk: SELECTORES.chunkWebpack, marca: SELECTORES.marcaLemonade, selector: SELECTORES.pregunta, ancho: ANCHO_PREVIA };
  const fallo = (await page.evaluate(`${SCRIPT_MOTOR}(${JSON.stringify(cfg)})`)) as string | null;
  if (fallo) throw new MotorVistaPreviaError(fallo);
  return page;
}

/**
 * El motor de vista previa, abierto bajo demanda y reutilizable: en un lote
 * de varios libros, Chromium y la carga del motor (varios segundos) se pagan
 * una sola vez. Usar siempre a través de `conMotorVistaPrevia`, que garantiza
 * que el navegador se cierra.
 */
export class MotorVistaPrevia {
  private readonly plataforma: PlataformaId;
  private navegador: Browser | null = null;
  private contexto: BrowserContext | null = null;
  private pestanas: Promise<Page[]> | null = null;
  /** Actividades pintadas por cada pestaña desde que se abrió (ver `RECICLAR_CADA`). */
  private usos: number[] = [];

  constructor(plataforma: PlataformaId) {
    this.plataforma = plataforma;
  }

  private preparar(log: (mensaje: string) => void): Promise<Page[]> {
    if (!this.pestanas) {
      this.pestanas = (async () => {
        this.navegador = await lanzarNavegador();
        const contexto = await crearContexto(this.navegador, { viewport: { width: ANCHO_PREVIA + 40, height: 1400 } });
        await contexto.route(PETICIONES_BLOQUEADAS, (ruta) => ruta.abort());
        this.contexto = contexto;
        const n = concurrencia();
        this.usos = Array(n).fill(0);
        log(`Preparando el motor de vista previa de la plataforma (${n} pestañas)...`);
        return Promise.all(Array.from({ length: n }, () => abrirPestana(contexto, this.plataforma)));
      })().catch((e: unknown) => {
        if (e instanceof MotorVistaPreviaError) throw e;
        // Los errores de Playwright incluyen rutas y URLs: el detalle, solo en el registro.
        console.error('[vista previa]', e);
        throw new MotorVistaPreviaError('no se pudo abrir el navegador o cargar la página de la plataforma');
      });
    }
    return this.pestanas;
  }

  /**
   * En un lote largo una pestaña llega a pintar decenas de miles de
   * actividades: la caché de imágenes y lo que deja React por el camino van
   * creciendo. Cada cierto número se cambia por una nueva.
   */
  private async reciclarSiToca(pestanas: Page[], indice: number, pintadas: number): Promise<void> {
    this.usos[indice] = (this.usos[indice] ?? 0) + pintadas;
    if (this.usos[indice] < RECICLAR_CADA || !this.contexto) return;
    await pestanas[indice].close().catch(() => {});
    pestanas[indice] = await abrirPestana(this.contexto, this.plataforma);
    this.usos[indice] = 0;
  }

  /**
   * Vista previa de todas las actividades. Devuelve un mapa por GUID; null en
   * las que no se pudieron pintar (vacías o que el motor rechaza). Lanza
   * `MotorVistaPreviaError` si el motor no arranca.
   */
  async capturar(opciones: {
    actividades: Actividad[];
    log: (mensaje: string) => void;
    cancelado: () => boolean;
  }): Promise<Map<string, ImagenLista | null>> {
    const { actividades, log, cancelado } = opciones;
    const resultado = new Map<string, ImagenLista | null>();

    const pendientes: ItemPintar[] = actividades
      .filter((a) => a.original)
      .map((a, i) => ({ id: `ins-${i}`, guid: a.guid, nombre: a.titulo ?? a.codigo, json: a.original as Record<string, unknown> }));
    if (!pendientes.length) return resultado;

    const tandas: ItemPintar[][] = [];
    for (let i = 0; i < pendientes.length; i += ACTIVIDADES_POR_TANDA) tandas.push(pendientes.slice(i, i + ACTIVIDADES_POR_TANDA));

    const pestanas = await this.preparar(log);
    log(`Generando ${pendientes.length} vistas previas...`);
    let siguiente = 0;
    let hechas = 0;
    let fallidas = 0;

    await Promise.all(
      pestanas.map(async (_, indice) => {
        for (;;) {
          const t = siguiente++;
          if (t >= tandas.length || cancelado()) return;
          const tanda = tandas[t];
          const ids = tanda.map((x) => x.id);
          const page = pestanas[indice];

          await page.evaluate(
            (items) => (window as unknown as { __inspector: { pintar(i: ItemPintar[]): void } }).__inspector.pintar(items),
            tanda,
          );
          await esperarTanda(page, ids);
          const capturas = await capturarTanda(page, ids).catch(() => ids.map(() => null));

          tanda.forEach((item, k) => {
            resultado.set(item.guid, capturas[k]);
            if (!capturas[k]) fallidas++;
          });
          hechas += tanda.length;
          if (hechas % 100 < ACTIVIDADES_POR_TANDA || hechas === pendientes.length) {
            log(`Vistas previas: ${hechas}/${pendientes.length}`);
          }
          await this.reciclarSiToca(pestanas, indice, tanda.length);
        }
      }),
    );

    if (fallidas) log(`Aviso: ${fallidas} actividad(es) sin vista previa; el motor de la plataforma no las pudo pintar.`);
    return resultado;
  }

  async cerrar(): Promise<void> {
    const navegador = this.navegador;
    this.navegador = null;
    this.contexto = null;
    this.pestanas = null;
    await navegador?.close().catch(() => {
      /* ya estaba cerrado */
    });
  }
}

/**
 * Ejecuta `fn` con un motor de vista previa y garantiza que el navegador se
 * cierra al terminar (o al fallar). El navegador solo se abre si alguien pide
 * una vista previa.
 */
export async function conMotorVistaPrevia<T>(plataforma: PlataformaId, fn: (motor: MotorVistaPrevia) => Promise<T>): Promise<T> {
  const motor = new MotorVistaPrevia(plataforma);
  try {
    return await fn(motor);
  } finally {
    await motor.cerrar();
  }
}
