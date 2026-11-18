import { urlApiDe, urlBaseDe } from '../../plataformas';
import type { PlataformaId } from '../../types';
import { claveDeError, ErrorApi, SesionCaducadaError } from '../errores';

/**
 * Cliente de la API REST del publisher.
 *
 * Es la misma API que usa el backoffice en el navegador: se autentica con la
 * cabecera `Authorization: <jwt>` (sin "Bearer", así lo envía la propia SPA).
 * Inspector **solo lee**: este cliente no expone más que GET.
 *
 * Todos los fallos de sesión acaban en `SesionCaducadaError` para que la
 * interfaz pida volver a entrar en lugar de mostrar cientos de errores sueltos.
 * El backoffice trata cualquier 403 como sesión inválida (cierra sesión y va
 * al login); aquí se hace lo mismo.
 */

const TIMEOUT_MS = 30_000;
const REINTENTOS = 3;

type Parametros = Record<string, string | number | boolean | (string | number)[] | undefined>;

function esperar(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(t);
        reject(signal.reason ?? new Error('Cancelado'));
      },
      { once: true },
    );
  });
}

export class ClienteApi {
  private readonly base: string;
  private readonly origen: string;
  private readonly token: string;
  private readonly signal?: AbortSignal;

  constructor(plataforma: PlataformaId, token: string, signal?: AbortSignal) {
    this.base = urlApiDe(plataforma);
    this.origen = urlBaseDe(plataforma);
    this.token = token;
    this.signal = signal;
  }

  async get<T>(ruta: string, parametros: Parametros = {}): Promise<T> {
    const url = new URL(ruta, this.base);
    for (const [clave, valor] of Object.entries(parametros)) {
      if (valor === undefined) continue;
      if (Array.isArray(valor)) valor.forEach((v) => url.searchParams.append(clave, String(v)));
      else url.searchParams.append(clave, String(valor));
    }

    let ultimoError: unknown = null;
    for (let intento = 0; intento < REINTENTOS; intento++) {
      if (this.signal?.aborted) throw this.signal.reason ?? new Error('Cancelado');
      if (intento > 0) await esperar(500 * 3 ** (intento - 1), this.signal);

      let respuesta: Response;
      try {
        respuesta = await fetch(url, {
          headers: {
            Authorization: this.token,
            Accept: 'application/json',
            Origin: this.origen,
            Referer: `${this.origen}/`,
          },
          signal: this.signal ? AbortSignal.any([this.signal, AbortSignal.timeout(TIMEOUT_MS)]) : AbortSignal.timeout(TIMEOUT_MS),
          cache: 'no-store',
        });
      } catch (e) {
        if (this.signal?.aborted) throw e;
        ultimoError = e; // red o timeout: se reintenta
        continue;
      }

      if (respuesta.ok) return (await respuesta.json()) as T;

      const cuerpo: unknown = await respuesta.json().catch(() => null);
      const clave = claveDeError(cuerpo);

      if (respuesta.status === 401) throw new SesionCaducadaError();
      if (respuesta.status === 403) {
        if (clave === 'PROGRAM_ACCESS_DENIED') {
          throw new ErrorApi('Tu usuario no tiene acceso a este contenido.', 403, clave);
        }
        throw new SesionCaducadaError(
          clave === 'SESSION_REVOKED'
            ? 'La sesión se ha cerrado porque se inició sesión con tu cuenta en otro sitio (por ejemplo, en el backoffice). Vuelve a entrar en Inspector.'
            : undefined,
        );
      }
      if (respuesta.status === 429 || respuesta.status >= 500) {
        ultimoError = new ErrorApi(`La plataforma respondió ${respuesta.status}.`, respuesta.status, clave);
        continue;
      }
      throw new ErrorApi(`La plataforma respondió ${respuesta.status}${clave ? ` (${clave})` : ''}.`, respuesta.status, clave);
    }

    throw ultimoError instanceof Error
      ? new ErrorApi(`No se pudo contactar con la plataforma: ${ultimoError.message}`, 0)
      : new ErrorApi('No se pudo contactar con la plataforma.', 0);
  }
}
