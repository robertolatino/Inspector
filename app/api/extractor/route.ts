import { NextResponse } from 'next/server';
import { extraerPorGuids } from '@/lib/extraccion';
import { respuestaNdjson } from '@/lib/ndjson';
import { ClienteApi } from '@/lib/publisher/api/cliente';
import { conMotorVistaPrevia } from '@/lib/publisher/capturas';
import { leerSesion } from '@/lib/session';
import { esActividadRef, leerOpciones, type ResultadoLibro } from '@/lib/types';

// La extracción vive dentro de la petición: sin esto la plataforma la corta antes de terminar.
export const maxDuration = 3600;

/** Tope defensivo: nadie revisa 5.000 actividades de una vez a mano. */
const MAX_ACTIVIDADES = 5000;

/**
 * Extracción a partir de un Excel de actividades (el del recolector o uno
 * exportado de Tangerine): un Word con todas, en el orden del Excel.
 *
 * La ruta solo valida la entrada y delega en `lib/extraccion`.
 */
export async function POST(request: Request) {
  const sesion = await leerSesion();
  if (!sesion) {
    return NextResponse.json({ error: 'Sesión no válida. Vuelve a iniciar sesión.' }, { status: 401 });
  }

  const cuerpo = await request.json().catch(() => null);
  const recibidas: unknown = cuerpo?.actividades;
  const opciones = leerOpciones(cuerpo?.opciones);
  const nombre = typeof cuerpo?.nombre === 'string' && cuerpo.nombre.trim() ? cuerpo.nombre.trim().slice(0, 80) : 'Actividades';

  if (!Array.isArray(recibidas) || recibidas.length === 0) {
    return NextResponse.json({ error: 'La lista de actividades está vacía.' }, { status: 400 });
  }
  if (recibidas.length > MAX_ACTIVIDADES) {
    return NextResponse.json({ error: `Demasiadas actividades (máximo ${MAX_ACTIVIDADES}).` }, { status: 413 });
  }

  // Solo las filas bien formadas, y sin el resto de columnas del Excel (Position, Type, Page...).
  const actividades = recibidas.filter(esActividadRef).map((fila) => ({ 'GUID/ERP': fila['GUID/ERP'], Name: fila.Name }));
  if (actividades.length === 0) {
    return NextResponse.json({ error: 'Ninguna fila tiene las columnas GUID/ERP y Name.' }, { status: 400 });
  }

  return respuestaNdjson<ResultadoLibro>(request.signal, async (canal) => {
    if (actividades.length < recibidas.length) {
      canal.log(`Se han descartado ${recibidas.length - actividades.length} filas sin GUID/ERP o Name.`);
    }

    canal.exito(
      await conMotorVistaPrevia(sesion.plataforma, (vistaPrevia) =>
        extraerPorGuids(
          {
            plataforma: sesion.plataforma,
            cliente: new ClienteApi(sesion.plataforma, sesion.token, request.signal),
            vistaPrevia,
            log: canal.log,
            cancelado: canal.cancelado,
            signal: request.signal,
          },
          actividades,
          nombre,
          opciones,
        ),
      ),
    );
  });
}
