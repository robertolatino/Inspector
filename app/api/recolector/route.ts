import { NextResponse } from 'next/server';
import { compararCodigos } from '@/lib/actividad/codigos';
import { normalizarActividad } from '@/lib/actividad/normalizar';
import { respuestaNdjson } from '@/lib/ndjson';
import { listarActividadesPorCodigo } from '@/lib/publisher/api/actividades';
import { ClienteApi } from '@/lib/publisher/api/cliente';
import { leerSesion } from '@/lib/session';
import type { ActividadRef } from '@/lib/types';

export const maxDuration = 300;

/**
 * Listado de las actividades de un código padre, para el Excel (GUID + código).
 *
 * Antes recorría la tabla del backoffice con un navegador, página a página;
 * ahora son unas pocas peticiones a la API.
 */
export async function POST(request: Request) {
  const sesion = await leerSesion();
  if (!sesion) {
    return NextResponse.json({ error: 'Sesión no válida. Vuelve a iniciar sesión.' }, { status: 401 });
  }

  const cuerpo = await request.json().catch(() => null);
  const codigoLibro = typeof cuerpo?.codigoLibro === 'string' ? cuerpo.codigoLibro.trim() : '';
  if (!codigoLibro) {
    return NextResponse.json({ error: 'Falta el código del libro.' }, { status: 400 });
  }

  return respuestaNdjson<ActividadRef[]>(request.signal, async (canal) => {
    canal.log(`Buscando las actividades de ${codigoLibro}...`);
    const cliente = new ClienteApi(sesion.plataforma, sesion.token, request.signal);
    const { actividades, descartadas } = await listarActividadesPorCodigo(cliente, codigoLibro, canal.log);
    if (descartadas > 0) canal.log(`Se descartan ${descartadas} resultados que no empiezan por ${codigoLibro}.`);

    const lista: ActividadRef[] = actividades
      .map(normalizarActividad)
      .sort((a, b) => compararCodigos(a.codigo, b.codigo))
      .map((a) => ({ 'GUID/ERP': a.guid, Name: a.codigo }));

    canal.log(`${lista.length} códigos listos.`);
    canal.exito(lista);
  });
}
