import { NextResponse } from 'next/server';
import { leerCodigos } from '@/lib/actividad/codigos';
import { extraerPorCodigo, type ContextoExtraccion } from '@/lib/extraccion';
import { respuestaNdjson } from '@/lib/ndjson';
import { ClienteApi } from '@/lib/publisher/api/cliente';
import { conMotorVistaPrevia } from '@/lib/publisher/capturas';
import { SesionCaducadaError } from '@/lib/publisher/errores';
import { leerSesion } from '@/lib/session';
import { CODIGOS_POR_TANDA, leerOpciones, type FinTanda, type ResultadoLibro } from '@/lib/types';

// La extracción vive dentro de la petición: sin esto la plataforma la corta antes de terminar.
export const maxDuration = 3600;

/**
 * Pasado este tiempo no se empieza ningún libro más: los que falten vuelven
 * al navegador como `pendientes` y van en la tanda siguiente. Deja margen
 * hasta la hora de `maxDuration` para terminar el libro en curso, que con
 * vistas previas puede llevar unos minutos si es muy grande.
 */
const PRESUPUESTO_MS = 45 * 60 * 1000;

/**
 * Una tanda del lote: varios códigos padre, un Word por código.
 *
 * Cada libro terminado se envía en cuanto está (`parcial`), con su Word en
 * base64, para que la interfaz pueda ofrecer la descarga sin esperar al resto.
 * Un libro que falla no detiene la tanda; una sesión caducada sí. Los lotes de
 * más de `CODIGOS_POR_TANDA` códigos los reparte la interfaz en varias
 * peticiones (`components/LotesView.tsx`).
 */
export async function POST(request: Request) {
  const sesion = await leerSesion();
  if (!sesion) {
    return NextResponse.json({ error: 'Sesión no válida. Vuelve a iniciar sesión.' }, { status: 401 });
  }

  const cuerpo = await request.json().catch(() => null);
  const entrada = Array.isArray(cuerpo?.codigos) ? cuerpo.codigos.join('\n') : String(cuerpo?.codigos ?? '');
  const { validos, invalidos } = leerCodigos(entrada);
  const opciones = leerOpciones(cuerpo?.opciones);

  if (invalidos.length) {
    return NextResponse.json({ error: `Códigos no válidos: ${invalidos.slice(0, 5).join(', ')}` }, { status: 400 });
  }
  if (!validos.length) {
    return NextResponse.json({ error: 'Introduce al menos un código padre.' }, { status: 400 });
  }
  if (validos.length > CODIGOS_POR_TANDA) {
    return NextResponse.json(
      { error: `Demasiados códigos en una sola petición (máximo ${CODIGOS_POR_TANDA}): la interfaz los reparte en tandas.` },
      { status: 413 },
    );
  }

  const inicio = Date.now();

  return respuestaNdjson<FinTanda, ResultadoLibro>(request.signal, (canal) =>
    // Un solo motor de vista previa para todo el lote: Chromium y la carga del
    // motor se pagan una vez, no una por libro.
    conMotorVistaPrevia(sesion.plataforma, async (vistaPrevia) => {
      const ctx: ContextoExtraccion = {
        plataforma: sesion.plataforma,
        cliente: new ClienteApi(sesion.plataforma, sesion.token, request.signal),
        vistaPrevia,
        log: canal.log,
        cancelado: canal.cancelado,
        signal: request.signal,
      };

      let correctos = 0;
      let procesados = 0;
      for (const [i, codigo] of validos.entries()) {
        if (canal.cancelado()) break;
        if (Date.now() - inicio > PRESUPUESTO_MS) {
          canal.log(`Se acerca el límite de una hora por petición: ${validos.length - i} códigos pasan a la tanda siguiente.`);
          break;
        }
        canal.log(`━━━ ${codigo} ━━━`);

        let resultado: ResultadoLibro;
        try {
          resultado = await extraerPorCodigo(ctx, codigo, opciones);
        } catch (e) {
          if (e instanceof SesionCaducadaError || canal.cancelado()) throw e;
          console.error(`[lote] ${codigo}`, e);
          const mensaje = e instanceof Error ? e.message : String(e);
          canal.log(`[❌] ${codigo}: ${mensaje}`);
          resultado = { codigo, estado: 'error', error: mensaje, actividades: 0, porTipo: {}, vacias: 0, sinSolucion: 0, archivo: null };
        }

        if (resultado.estado === 'vacio') canal.log(`No se ha encontrado ninguna actividad para ${codigo}.`);
        if (resultado.estado === 'ok') correctos++;
        procesados++;
        canal.parcial(resultado);
      }

      if (canal.cancelado()) canal.log('Lote cancelado.');
      canal.exito({ procesados, correctos, pendientes: canal.cancelado() ? [] : validos.slice(procesados) });
    }),
  );
}
