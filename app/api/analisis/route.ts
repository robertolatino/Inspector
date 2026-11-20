import { NextResponse } from 'next/server';
import { leerCodigos } from '@/lib/actividad/codigos';
import { iaConfigurada } from '@/lib/ia/claude';
import { analizarLibro } from '@/lib/ia/revision';
import { respuestaNdjson } from '@/lib/ndjson';
import { ClienteApi } from '@/lib/publisher/api/cliente';
import { leerSesion } from '@/lib/session';
import { leerOpcionesAnalisis, type FinAnalisis, type TandaRevisada } from '@/lib/types';

// Un libro grande son decenas de peticiones a la IA: sin esto la plataforma lo corta antes.
export const maxDuration = 3600;

/**
 * Revisión editorial con IA de un libro (un código padre).
 *
 * Los hallazgos de cada tanda se envían en cuanto están (`parcial`); el final
 * (`success`) trae el resumen y el coste. Con `soloEstimar` no se llama a la
 * IA: sirve sin `ANTHROPIC_API_KEY`, para ver qué se enviaría y cuánto costaría.
 */
export async function POST(request: Request) {
  const sesion = await leerSesion();
  if (!sesion) {
    return NextResponse.json({ error: 'Sesión no válida. Vuelve a iniciar sesión.' }, { status: 401 });
  }

  const cuerpo = await request.json().catch(() => null);
  const { validos, invalidos } = leerCodigos(typeof cuerpo?.codigo === 'string' ? cuerpo.codigo : '');
  const opciones = leerOpcionesAnalisis(cuerpo?.opciones);

  if (invalidos.length || validos.length !== 1) {
    return NextResponse.json({ error: 'Introduce un único código padre válido.' }, { status: 400 });
  }
  if (!opciones.soloEstimar && !iaConfigurada()) {
    return NextResponse.json(
      { error: 'La revisión con IA aún no está configurada en el servidor (falta ANTHROPIC_API_KEY). Puedes usar "Solo estimar el coste".' },
      { status: 503 },
    );
  }

  const [codigo] = validos;
  return respuestaNdjson<FinAnalisis, TandaRevisada>(request.signal, async (canal) => {
    const fin = await analizarLibro(
      {
        plataforma: sesion.plataforma,
        cliente: new ClienteApi(sesion.plataforma, sesion.token, request.signal),
        log: canal.log,
        parcial: canal.parcial,
        cancelado: canal.cancelado,
        signal: request.signal,
      },
      codigo,
      opciones,
    );
    canal.exito(fin);
  });
}
