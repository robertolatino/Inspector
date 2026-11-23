import { compararCodigos } from '../actividad/codigos';
import { normalizarActividad } from '../actividad/normalizar';
import type { Actividad } from '../actividad/tipos';
import { vistaDeActividad } from '../actividad/vista';
import { mapConLimite } from '../concurrencia';
import { ErrorVisible, mensajeParaUsuario } from '../errores';
import { urlEditorActividad } from '../plataformas';
import { listarActividadesPorCodigo } from '../publisher/api/actividades';
import type { ClienteApi } from '../publisher/api/cliente';
import type { FinAnalisis, HallazgoIA, OpcionesAnalisis, PlataformaId, TandaRevisada } from '../types';
import { configuracionIA, crearClienteIA, IAFatalError, revisarTanda } from './claude';
import { costeDe, estimarUso, sumarUso, usoVacio } from './precios';
import { criteriosDelLibro, INSTRUCCIONES_REVISION, mensajeRevision } from './prompt';
import { repartirEnTandas, textoDeActividad, type ActividadParaRevisar } from './preparar';

/**
 * Revisión de un libro de principio a fin: actividades por API → texto de
 * cada una (la misma conversión que el Word) → tandas → Claude → hallazgos.
 *
 * Cada tanda terminada se envía en cuanto está (`parcial`), así que la tabla
 * de la interfaz se va llenando. Una tanda que falla no detiene el resto; un
 * error de cuenta (`IAFatalError`) sí.
 */

/** Peticiones a la vez. Más acelera, pero acerca a los límites por minuto de la cuenta. */
const CONCURRENCIA_IA = 4;

export interface ContextoAnalisis {
  plataforma: PlataformaId;
  cliente: ClienteApi;
  log: (mensaje: string) => void;
  parcial: (tanda: TandaRevisada) => void;
  cancelado: () => boolean;
  signal: AbortSignal;
}

function miles(n: number): string {
  return n.toLocaleString('es-ES');
}

function dolares(coste: number | null, modelo: string): string {
  return coste === null ? `sin precio para ${modelo} en lib/ia/precios.ts` : `${coste.toFixed(2)} $`;
}

export async function analizarLibro(ctx: ContextoAnalisis, codigo: string, opciones: OpcionesAnalisis): Promise<FinAnalisis> {
  const config = configuracionIA();

  ctx.log(`Buscando las actividades de ${codigo}...`);
  const { actividades: contenidos, descartadas } = await listarActividadesPorCodigo(ctx.cliente, codigo, ctx.log);
  if (descartadas > 0) ctx.log(`Se descartan ${descartadas} resultados que no empiezan por ${codigo}.`);

  const actividades: Actividad[] = contenidos.map(normalizarActividad).sort((a, b) => compararCodigos(a.codigo, b.codigo));
  // El id es la posición en el libro: único en todo el análisis, no solo en la tanda.
  const revisables: ActividadParaRevisar[] = actividades
    .filter((a) => a.pregunta)
    .map((actividad, i) => {
      const id = String(i + 1);
      return { id, actividad, texto: textoDeActividad(id, actividad, vistaDeActividad(actividad)) };
    });
  const vacias = actividades.length - revisables.length;
  ctx.log(`${actividades.length} actividades encontradas${vacias ? ` (${vacias} vacías, que no se revisan)` : ''}.`);

  const tandas = repartirEnTandas(revisables);
  const criterios = criteriosDelLibro(opciones);
  const base = {
    codigo,
    actividades: actividades.length,
    revisables: revisables.length,
    modelo: config.modelo,
    soloEstimar: opciones.soloEstimar,
  };
  if (!revisables.length) return { ...base, revisadas: 0, conError: 0, uso: usoVacio(), coste: 0 };

  if (opciones.soloEstimar) {
    const sistema = criterios ? `${INSTRUCCIONES_REVISION}\n\n${criterios}` : INSTRUCCIONES_REVISION;
    const mensajes = tandas.map((t) => mensajeRevision(t.map((x) => x.texto)));
    const caracteres = mensajes.reduce((total, m) => total + sistema.length + m.length, 0);
    const uso = estimarUso(caracteres, revisables.length);
    const coste = costeDe(config.modelo, uso);
    ctx.log(`Se enviarían ${tandas.length} peticiones: ≈${miles(uso.entrada)} tokens de entrada y ≈${miles(uso.salida)} de salida.`);
    ctx.log(`Coste aproximado con ${config.modelo}: ≈${dolares(coste, config.modelo)}.`);
    const texto = [`===== Instrucciones =====\n\n${sistema}`, ...mensajes.map((m, i) => `===== Petición ${i + 1} de ${mensajes.length} =====\n\n${m}`)];
    return { ...base, revisadas: 0, conError: 0, uso, coste, texto: texto.join('\n\n') };
  }

  const anthropic = crearClienteIA();
  const porId = new Map(revisables.map((r) => [r.id, r.actividad]));
  const uso = usoVacio();
  let revisadas = 0;
  let conError = 0;
  let terminadas = 0;
  // En un objeto: TypeScript no ve las asignaciones hechas dentro de los closures.
  const parada: { fatal: IAFatalError | null } = { fatal: null };

  const revisar = async (tanda: ActividadParaRevisar[]): Promise<HallazgoIA[]> => {
    const r = await revisarTanda(anthropic, config, criterios, tanda.map((t) => t.texto), ctx.signal);
    sumarUso(uso, r.uso);

    if (r.truncada || !r.respuesta) {
      // La respuesta no cupo: se revisa cada mitad por separado.
      if (tanda.length === 1) throw new ErrorVisible(`La revisión de ${tanda[0].actividad.codigo} no cabe en una respuesta.`);
      ctx.log(`La respuesta de ${tanda.length} actividades se cortó por longitud: se divide en dos.`);
      const mitad = Math.ceil(tanda.length / 2);
      return [...(await revisar(tanda.slice(0, mitad))), ...(await revisar(tanda.slice(mitad)))];
    }

    const enTanda = new Set(tanda.map((t) => t.id));
    const hallazgos: HallazgoIA[] = [];
    for (const { actividad: id, ...h } of r.respuesta.hallazgos) {
      const a = enTanda.has(id.trim()) ? porId.get(id.trim()) : undefined;
      if (!a) {
        ctx.log(`Aviso: la IA citó una actividad que no estaba en la tanda (id ${id}); se descarta ese hallazgo.`);
        continue;
      }
      hallazgos.push({ codigo: a.codigo, guid: a.guid, tipo: a.tipo.etiqueta, enlace: urlEditorActividad(ctx.plataforma, a.guid), ...h });
    }
    return hallazgos;
  };

  ctx.log(`Revisando ${revisables.length} actividades con ${config.modelo} (esfuerzo ${config.esfuerzo}): ${tandas.length} peticiones, ${CONCURRENCIA_IA} a la vez...`);

  await mapConLimite(
    tandas,
    CONCURRENCIA_IA,
    async (tanda) => {
      const rango = tanda.length > 1 ? `${tanda[0].actividad.codigo} … ${tanda[tanda.length - 1].actividad.codigo}` : tanda[0].actividad.codigo;
      try {
        const hallazgos = await revisar(tanda);
        revisadas += tanda.length;
        terminadas++;
        ctx.parcial({ hallazgos, revisadas: tanda.length });
        ctx.log(`[${terminadas}/${tandas.length}] ${rango}: ${hallazgos.length ? `${hallazgos.length} hallazgos` : 'sin hallazgos'}.`);
      } catch (e) {
        if (e instanceof IAFatalError) {
          parada.fatal ??= e;
          return;
        }
        if (ctx.cancelado()) return;
        conError += tanda.length;
        terminadas++;
        console.error(`[analisis] ${rango}`, e);
        ctx.log(`[${terminadas}/${tandas.length}] ${rango}: error. ${mensajeParaUsuario(e)}`);
      }
    },
    () => ctx.cancelado() || parada.fatal !== null,
  );

  if (parada.fatal) throw parada.fatal;

  const coste = costeDe(config.modelo, uso);
  ctx.log(
    `Tokens: ${miles(uso.entrada + uso.cacheLeida + uso.cacheEscrita)} de entrada (${miles(uso.cacheLeida)} de caché) y ${miles(uso.salida)} de salida · coste ≈${dolares(coste, config.modelo)}.`,
  );
  if (ctx.cancelado()) ctx.log('Análisis cancelado: se conservan los hallazgos de las tandas terminadas.');
  return { ...base, revisadas, conError, uso, coste };
}
