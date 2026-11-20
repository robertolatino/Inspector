'use client';

import { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { useEstadoPersistido } from '@/hooks/useEstadoPersistido';
import { useNdjsonStream } from '@/hooks/useNdjsonStream';
import { compararCodigos, leerCodigos, nombreArchivo } from '@/lib/actividad/codigos';
import { descargarBlob } from '@/lib/cliente/archivos';
import {
  CATEGORIAS_IA,
  GRAVEDADES_IA,
  MAX_CARACTERES_INSTRUCCIONES,
  UBICACIONES_IA,
  type CategoriaIA,
  type FinAnalisis,
  type GravedadIA,
  type HallazgoIA,
  type TandaRevisada,
} from '@/lib/types';
import { Aviso, Reposo } from './Aviso';
import { Terminal } from './Terminal';

interface Formulario {
  codigo: string;
  curso: string;
  instrucciones: string;
  soloEstimar: boolean;
}

// Constantes de módulo: `useEstadoPersistido` necesita referencias estables.
const FORMULARIO_INICIAL: Formulario = { codigo: '', curso: '', instrucciones: '', soloEstimar: false };
const SIN_HALLAZGOS: HallazgoIA[] = [];
const SIN_FIN: Omit<FinAnalisis, 'texto'> | null = null;

const ORDEN_GRAVEDAD: Record<GravedadIA, number> = { alta: 0, media: 1, baja: 2 };
const ESTILO_GRAVEDAD: Record<GravedadIA, string> = {
  alta: 'bg-red-100 text-red-800',
  media: 'bg-amber-100 text-amber-800',
  baja: 'bg-slate-100 text-slate-700',
};

function dolares(coste: number | null): string {
  return coste === null ? 'sin precio' : `${coste < 0.01 && coste > 0 ? coste.toFixed(4) : coste.toFixed(2)} $`;
}

function miles(n: number): string {
  return n.toLocaleString('es-ES');
}

/**
 * Revisión editorial con IA de un libro: cada actividad se manda a Claude
 * convertida a texto (la misma conversión que el Word) y vuelven los
 * problemas encontrados, con su corrección, para revisarlos o bajarlos en Excel.
 *
 * Sin clave de la API en el servidor (`iaDisponible = false`) solo se puede
 * estimar el coste y descargar el texto que se enviaría.
 */
export function AnalistaView({ iaDisponible }: { iaDisponible: boolean }) {
  const [form, setForm] = useEstadoPersistido('analisis.formulario', FORMULARIO_INICIAL);
  const [hallazgos, setHallazgos] = useEstadoPersistido('analisis.hallazgos', SIN_HALLAZGOS);
  const [fin, setFin] = useEstadoPersistido('analisis.fin', SIN_FIN);
  // El texto de una estimación puede ocupar megas: no va a sessionStorage.
  const [texto, setTexto] = useState<string | null>(null);
  const [revisadas, setRevisadas] = useState(0);
  const [filtroGravedad, setFiltroGravedad] = useState<GravedadIA | ''>('');
  const [filtroCategoria, setFiltroCategoria] = useState<CategoriaIA | ''>('');
  const { logs, error, ejecutando, ejecutar, cancelar } = useNdjsonStream<FinAnalisis, TandaRevisada>();

  const soloEstimar = form.soloEstimar || !iaDisponible;
  const { validos, invalidos } = useMemo(() => leerCodigos(form.codigo), [form.codigo]);
  const codigoValido = validos.length === 1 && !invalidos.length;
  const cambiar = (cambios: Partial<Formulario>) => setForm({ ...form, ...cambios });

  const analizar = async () => {
    const acumulados: HallazgoIA[] = [];
    setHallazgos(SIN_HALLAZGOS);
    setFin(SIN_FIN);
    setTexto(null);
    setRevisadas(0);
    setFiltroGravedad('');
    setFiltroCategoria('');

    const resultado = await ejecutar(
      '/api/analisis',
      { codigo: validos[0], opciones: { curso: form.curso, instrucciones: form.instrucciones, soloEstimar } },
      (tanda) => {
        acumulados.push(...tanda.hallazgos);
        setHallazgos([...acumulados]);
        setRevisadas((n) => n + tanda.revisadas);
      },
    );
    if (resultado) {
      const { texto: enviado, ...resumen } = resultado;
      setFin(resumen);
      setTexto(enviado ?? null);
    }
  };

  const ordenados = useMemo(
    () =>
      [...hallazgos].sort(
        (a, b) => compararCodigos(a.codigo, b.codigo) || ORDEN_GRAVEDAD[a.gravedad] - ORDEN_GRAVEDAD[b.gravedad],
      ),
    [hallazgos],
  );
  const visibles = ordenados.filter(
    (h) => (!filtroGravedad || h.gravedad === filtroGravedad) && (!filtroCategoria || h.categoria === filtroCategoria),
  );
  const porGravedad = (g: GravedadIA) => hallazgos.filter((h) => h.gravedad === g).length;
  const categoriasPresentes = (Object.keys(CATEGORIAS_IA) as CategoriaIA[]).filter((c) => hallazgos.some((h) => h.categoria === c));
  const codigoResultado = fin?.codigo ?? validos[0] ?? 'libro';

  const descargarExcel = () => {
    const filas = ordenados.map((h) => ({
      Código: h.codigo,
      Tipo: h.tipo,
      Gravedad: GRAVEDADES_IA[h.gravedad],
      Categoría: CATEGORIAS_IA[h.categoria],
      Dónde: UBICACIONES_IA[h.ubicacion],
      'Texto original': h.fragmento,
      Sugerencia: h.sugerencia,
      Motivo: h.motivo,
      'Abrir en el editor': h.enlace,
    }));
    const hoja = XLSX.utils.json_to_sheet(filas);
    hoja['!cols'] = [{ wch: 28 }, { wch: 24 }, { wch: 9 }, { wch: 26 }, { wch: 14 }, { wch: 50 }, { wch: 50 }, { wch: 60 }, { wch: 40 }];
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, hoja, 'Revisión IA');
    XLSX.writeFile(libro, nombreArchivo(`Revision_IA_${codigoResultado}`, 'xlsx'));
  };

  const descargarTexto = () => {
    if (texto) descargarBlob(new Blob([texto], { type: 'text/plain;charset=utf-8' }), nombreArchivo(`Texto_IA_${codigoResultado}`, 'txt'));
  };

  return (
    <div className="w-full bg-white rounded-lg border border-slate-200 p-6 shadow-sm space-y-6">
      {!iaDisponible ? (
        <div className="p-4 bg-amber-50 text-amber-800 rounded-lg border border-amber-200 text-sm">
          La revisión con IA todavía no está activada en este servidor: falta la clave de la API de Claude
          (<code>ANTHROPIC_API_KEY</code>). Mientras tanto puedes estimar lo que costaría revisar un libro y descargar el
          texto que se enviaría.
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-4">
          <div>
            <label htmlFor="codigoAnalisis" className="block text-sm font-medium text-slate-700 mb-1">
              Código padre del libro
            </label>
            <input
              id="codigoAnalisis"
              type="text"
              placeholder="Ej: 224679_TIL3"
              className="w-full p-2 font-mono text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#2a40b3] disabled:bg-slate-50"
              value={form.codigo}
              onChange={(e) => cambiar({ codigo: e.target.value })}
              disabled={ejecutando}
            />
            {form.codigo.trim() && !codigoValido ? (
              <p className="mt-1 text-xs text-red-600">Introduce un único código (letras, números, &ldquo;_&rdquo;, &ldquo;-&rdquo; y &ldquo;.&rdquo;).</p>
            ) : null}
          </div>
          <div>
            <label htmlFor="cursoAnalisis" className="block text-sm font-medium text-slate-700 mb-1">
              Curso o edad de los alumnos <span className="font-normal text-slate-500">(opcional)</span>
            </label>
            <input
              id="cursoAnalisis"
              type="text"
              placeholder="Ej: 1.º de Primaria (6-7 años)"
              className="w-full p-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#2a40b3] disabled:bg-slate-50"
              value={form.curso}
              onChange={(e) => cambiar({ curso: e.target.value })}
              disabled={ejecutando}
            />
            <p className="mt-1 text-xs text-slate-500">Se usa cuando la actividad no trae el curso en sus metadatos.</p>
          </div>
          <label className="flex items-start gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              className="mt-0.5 accent-[#2a40b3]"
              checked={soloEstimar}
              onChange={(e) => cambiar({ soloEstimar: e.target.checked })}
              disabled={ejecutando || !iaDisponible}
            />
            <span>
              Solo estimar el coste
              <span className="block text-xs text-slate-500">
                No llama a la IA: prepara el texto que se enviaría y calcula cuánto costaría revisarlo.
              </span>
            </span>
          </label>
        </div>

        <div>
          <label htmlFor="instruccionesAnalisis" className="block text-sm font-medium text-slate-700 mb-1">
            Criterios del libro de estilo <span className="font-normal text-slate-500">(opcional)</span>
          </label>
          <textarea
            id="instruccionesAnalisis"
            rows={8}
            maxLength={MAX_CARACTERES_INSTRUCCIONES}
            placeholder={'Indicaciones para esta revisión. Por ejemplo:\n- Tratar al alumno de tú, nunca de vosotros.\n- Los números del 1 al 10, en letra.\n- Enunciados en imperativo y sin «por favor».'}
            className="w-full p-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#2a40b3] disabled:bg-slate-50"
            value={form.instrucciones}
            onChange={(e) => cambiar({ instrucciones: e.target.value })}
            disabled={ejecutando}
          />
          <p className="mt-1 text-xs text-slate-500">
            Se suman a los criterios generales (solución, ortografía, instrucciones que no encajan con la actividad digital...)
            y prevalecen sobre ellos.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3">
        {ejecutando && !soloEstimar ? (
          <span className="mr-auto text-sm text-slate-600">
            {revisadas} actividades revisadas · {hallazgos.length} hallazgos
          </span>
        ) : null}
        {ejecutando ? (
          <button
            onClick={cancelar}
            className="border border-slate-300 text-slate-700 px-6 py-2 rounded-md font-medium hover:bg-slate-50 transition-colors"
          >
            Cancelar
          </button>
        ) : null}
        <button
          onClick={analizar}
          disabled={ejecutando || !codigoValido}
          className="bg-[#2a40b3] text-white px-6 py-2 rounded-md font-medium hover:bg-[#1e2e85] transition-colors disabled:bg-slate-400 disabled:cursor-not-allowed flex items-center gap-2"
        >
          {ejecutando ? (
            <>
              <span className="animate-spin inline-block w-4 h-4 border-2 border-white border-t-transparent rounded-full" />
              <span>{soloEstimar ? 'Preparando...' : 'Revisando...'}</span>
            </>
          ) : (
            <span>{soloEstimar ? 'Estimar coste' : 'Revisar con IA'}</span>
          )}
        </button>
      </div>

      <Aviso mensaje={error} />

      {ejecutando || logs.length ? <Terminal logs={logs} activa={ejecutando} /> : null}

      {fin ? (
        <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 text-sm text-slate-700 flex flex-wrap items-center justify-between gap-3">
          {fin.soloEstimar ? (
            <span>
              <strong>{fin.codigo}</strong>: {fin.revisables} actividades que revisar. Con {fin.modelo} se enviarían
              ≈{miles(fin.uso.entrada)} tokens y saldrían ≈{miles(fin.uso.salida)}:{' '}
              <strong>≈{dolares(fin.coste)}</strong> (estimación orientativa).
            </span>
          ) : (
            <span>
              <strong>{fin.codigo}</strong>: {fin.revisadas} de {fin.revisables} actividades revisadas
              {fin.conError ? `, ${fin.conError} con error` : ''} · {hallazgos.length} hallazgos ({porGravedad('alta')} de
              gravedad alta) · coste ≈{dolares(fin.coste)}
            </span>
          )}
          <div className="flex gap-2">
            {fin.soloEstimar && texto ? (
              <button
                onClick={descargarTexto}
                className="bg-white border border-slate-300 text-slate-700 px-4 py-2 rounded-md text-sm font-medium hover:bg-slate-100"
              >
                Descargar el texto que se enviaría
              </button>
            ) : null}
            {!fin.soloEstimar && hallazgos.length ? (
              <button
                onClick={descargarExcel}
                className="bg-emerald-600 text-white px-4 py-2 rounded-md text-sm font-medium hover:bg-emerald-700 shadow-sm"
              >
                Descargar Excel ({hallazgos.length})
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {hallazgos.length ? (
        <div className="border border-slate-200 rounded-lg overflow-hidden">
          <div className="bg-slate-50 p-3 border-b border-slate-200 flex flex-wrap items-center gap-3 text-sm">
            <span className="font-medium text-slate-700 mr-auto">
              {visibles.length === hallazgos.length ? `${hallazgos.length} hallazgos` : `${visibles.length} de ${hallazgos.length} hallazgos`}
            </span>
            <select
              className="p-1.5 border border-slate-300 rounded-md bg-white"
              value={filtroGravedad}
              onChange={(e) => setFiltroGravedad(e.target.value as GravedadIA | '')}
            >
              <option value="">Todas las gravedades</option>
              {(Object.keys(GRAVEDADES_IA) as GravedadIA[]).map((g) => (
                <option key={g} value={g}>
                  {GRAVEDADES_IA[g]} ({porGravedad(g)})
                </option>
              ))}
            </select>
            <select
              className="p-1.5 border border-slate-300 rounded-md bg-white"
              value={filtroCategoria}
              onChange={(e) => setFiltroCategoria(e.target.value as CategoriaIA | '')}
            >
              <option value="">Todas las categorías</option>
              {categoriasPresentes.map((c) => (
                <option key={c} value={c}>
                  {CATEGORIAS_IA[c]}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <th className="p-3 font-medium">Actividad</th>
                  <th className="p-3 font-medium">Problema</th>
                  <th className="p-3 font-medium w-1/4">Texto original</th>
                  <th className="p-3 font-medium w-1/4">Sugerencia</th>
                  <th className="p-3 font-medium w-1/4">Motivo</th>
                </tr>
              </thead>
              <tbody>
                {visibles.map((h, i) => (
                  <tr key={`${h.guid}-${i}`} className="border-b border-slate-100 align-top">
                    <td className="p-3">
                      <a href={h.enlace} target="_blank" rel="noreferrer" className="font-medium text-[#2a40b3] hover:underline break-all">
                        {h.codigo}
                      </a>
                      <span className="block text-xs text-slate-500">{h.tipo}</span>
                    </td>
                    <td className="p-3">
                      <span className={`inline-block px-2 py-0.5 rounded-md text-xs font-medium ${ESTILO_GRAVEDAD[h.gravedad]}`}>
                        {GRAVEDADES_IA[h.gravedad]}
                      </span>
                      <span className="block mt-1 text-xs text-slate-700">{CATEGORIAS_IA[h.categoria]}</span>
                      <span className="block text-xs text-slate-500">{UBICACIONES_IA[h.ubicacion]}</span>
                    </td>
                    <td className="p-3 text-slate-600 whitespace-pre-wrap">{h.fragmento}</td>
                    <td className="p-3 text-emerald-800 bg-emerald-50/50 whitespace-pre-wrap">{h.sugerencia}</td>
                    <td className="p-3 text-xs text-slate-600">{h.motivo}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : fin && !fin.soloEstimar && !ejecutando ? (
        <Reposo icono="✅" texto="La IA no ha encontrado problemas en las actividades revisadas" />
      ) : !ejecutando && !logs.length && !fin ? (
        <Reposo icono="🔍" texto="Introduce el código padre de un libro para revisarlo con IA" />
      ) : null}
    </div>
  );
}
