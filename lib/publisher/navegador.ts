import { chromium, type Browser, type BrowserContext, type BrowserContextOptions } from 'playwright';

/**
 * Lanzamiento de Chromium. Solo se usa para las vistas previas (`capturas.ts`):
 * los datos de las actividades salen de la API.
 */

/** Flags necesarios para que Chromium arranque dentro de un contenedor. */
const ARGS_CHROMIUM = [
  '--no-sandbox',
  '--disable-setuid-sandbox',
  // Docker da a /dev/shm solo 64 MB: sin esto Chromium se cae con varias pestañas en paralelo.
  '--disable-dev-shm-usage',
  '--disable-gpu',
];

const OPCIONES_CONTEXTO: BrowserContextOptions = {
  locale: 'es-ES',
  timezoneId: 'Europe/Madrid',
  extraHTTPHeaders: { 'Accept-Language': 'es-ES,es;q=0.9' },
};

/**
 * Lanza Chromium, sin ventana salvo con `PLAYWRIGHT_HEADFUL=1` (para depurar en
 * local; en el servidor no hay pantalla). Quien lo lance es responsable de
 * cerrarlo en un `finally`: un Chromium huérfano ocupa 200-300 MB hasta que el
 * proceso muere (ver `conMotorVistaPrevia`).
 */
export function lanzarNavegador(): Promise<Browser> {
  return chromium.launch({ headless: !process.env.PLAYWRIGHT_HEADFUL, args: ARGS_CHROMIUM });
}

export function crearContexto(browser: Browser, extra: BrowserContextOptions = {}): Promise<BrowserContext> {
  return browser.newContext({ ...OPCIONES_CONTEXTO, ...extra });
}
