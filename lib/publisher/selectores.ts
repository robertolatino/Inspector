/**
 * Lo poco del publisher que Inspector necesita además de la API: lo que usa
 * `capturas.ts` para pintar la vista previa con el motor de la plataforma.
 *
 * Si las capturas dejan de salir tras una actualización del backoffice, este
 * debe ser el único archivo que haya que tocar.
 */
export const SELECTORES = {
  /**
   * Página pública del publisher (no necesita sesión) que carga todo el
   * JavaScript de la aplicación, incluido el motor de actividades.
   */
  rutaArranque: '/auth/login',

  /** Variable global de webpack donde se registran los módulos de la aplicación. */
  chunkWebpack: 'webpackChunktangerine_backoffice',

  /**
   * Texto que identifica, en el código fuente del módulo, a la librería que
   * pinta las actividades ("Lemonade"): exporta `useLemonadeQuestion`,
   * `Lemonade` y `setConfig`. Se busca por texto porque los números de módulo
   * cambian en cada versión del backoffice.
   */
  marcaLemonade: 'useLemonadeQuestion:()=>',

  /** Nodo raíz de una pregunta ya pintada. */
  pregunta: '.lemo-question',
} as const;

/** Peticiones que no aportan nada a una captura y solo la ralentizan. */
export const PETICIONES_BLOQUEADAS =
  /posthog|sentry\.io|stonly|googletagmanager|google-analytics|cookiebot|hotjar|doubleclick|clarity\.ms/i;
