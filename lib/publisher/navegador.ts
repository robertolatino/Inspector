import { chromium, type Browser, type BrowserContext, type BrowserContextOptions } from 'playwright';

/**
 * Ciclo de vida del navegador. Desde que los datos salen de la API, solo se
 * usa para las capturas de la vista previa (`capturas.ts`).
 */

/** Flags necesarios para que Chromium arranque dentro de un contenedor. */
const ARGS_CHROMIUM = [
  '--no-sandbox',
  '--disable-setuid-sandbox',
  // Cloud Run da un /dev/shm minúsculo: sin esto Chromium se cae con pestañas en paralelo.
  '--disable-dev-shm-usage',
  '--disable-gpu',
];

const OPCIONES_CONTEXTO: BrowserContextOptions = {
  locale: 'es-ES',
  timezoneId: 'Europe/Madrid',
  extraHTTPHeaders: { 'Accept-Language': 'es-ES,es;q=0.9' },
};

/**
 * Ejecuta `fn` con un navegador y garantiza que se cierra.
 *
 * Todo uso del navegador debe pasar por aquí: antes el `close()` estaba al
 * final del `try`, así que cualquier excepción dejaba un Chromium huérfano
 * (~200-300 MB) hasta que el contenedor moría por falta de memoria.
 *
 * Oculto siempre, salvo con `PLAYWRIGHT_HEADFUL=1` en local para ver qué hace:
 * en Cloud Run no hay pantalla, y cambiarlo en el código acababa desplegado.
 */
export async function conNavegador<T>(fn: (browser: Browser) => Promise<T>): Promise<T> {
  const browser = await lanzarNavegador();
  try {
    return await fn(browser);
  } finally {
    await browser.close().catch(() => {
      /* ya estaba cerrado */
    });
  }
}

/**
 * Lanza Chromium. Quien lo use sin `conNavegador` es responsable de cerrarlo
 * en un `finally` (ver `conMotorVistaPrevia`).
 */
export function lanzarNavegador(): Promise<Browser> {
  return chromium.launch({ headless: !process.env.PLAYWRIGHT_HEADFUL, args: ARGS_CHROMIUM });
}

export function crearContexto(browser: Browser, extra: BrowserContextOptions = {}): Promise<BrowserContext> {
  return browser.newContext({ ...OPCIONES_CONTEXTO, ...extra });
}
