'use client';

import { useMemo, useRef, useState } from 'react';
import { useLibrosGuardados } from '@/hooks/useLibrosGuardados';
import { useNdjsonStream } from '@/hooks/useNdjsonStream';
import { leerCodigos } from '@/lib/actividad/codigos';
import { aDescargable } from '@/lib/cliente/archivos';
import { colaTrasTanda, numeroDeTandas, siguienteTanda, sinProcesar } from '@/lib/tandas';
import {
  CODIGOS_POR_TANDA,
  OPCIONES_POR_DEFECTO,
  type FinTanda,
  type OpcionesExtraccion,
  type ResultadoLibro,
} from '@/lib/types';
import { Aviso, Reposo } from './Aviso';
import { ListaResultados } from './ListaResultados';
import { PanelOpciones } from './PanelOpciones';
import { Terminal } from './Terminal';

interface Progreso {
  tanda: number;
  tandas: number;
  hechos: number;
  total: number;
}

/**
 * Extracción por lotes: se pegan uno o varios códigos padre y se obtiene un
 * Word por código (cada uno con todas las actividades que empiezan por él),
 * descargables uno a uno o en un ZIP.
 *
 * No hay límite de códigos: se mandan al servidor en tandas de
 * `CODIGOS_POR_TANDA` (una petición por tanda, porque cada petición puede
 * durar como mucho una hora) y los resultados se van sumando a la misma lista.
 */
export function LotesView() {
  const [texto, setTexto] = useState('');
  const [opciones, setOpciones] = useState<OpcionesExtraccion>(OPCIONES_POR_DEFECTO);
  const { libros, anadir, limpiar } = useLibrosGuardados('lote');
  const { logs, error, ejecutar, cancelar, anotar, vaciarLogs } = useNdjsonStream<FinTanda, ResultadoLibro>();
  const [enCurso, setEnCurso] = useState(false);
  const [progreso, setProgreso] = useState<Progreso | null>(null);
  const [pendientes, setPendientes] = useState<string[]>([]);
  const canceladoRef = useRef(false);

  const { validos, invalidos } = useMemo(() => leerCodigos(texto), [texto]);
  const tandasPrevistas = numeroDeTandas(validos.length, CODIGOS_POR_TANDA);
  const puedeExtraer = !enCurso && validos.length > 0 && !invalidos.length;

  const procesar = async (codigos: string[], nuevoLote: boolean) => {
    canceladoRef.current = false;
    setEnCurso(true);
    setPendientes([]);
    vaciarLogs();
    if (nuevoLote) limpiar();

    const total = codigos.length;
    const terminados = new Set<string>();
    let cola = [...codigos];
    let hechos = 0;
    let tanda = 0;
    // Los Word se convierten y guardan en orden, aunque lleguen seguidos.
    let conversiones = Promise.resolve();

    try {
      while (cola.length && !canceladoRef.current) {
        tanda++;
        const enviados = siguienteTanda(cola, CODIGOS_POR_TANDA);
        const tandas = tanda - 1 + numeroDeTandas(cola.length, CODIGOS_POR_TANDA);
        setProgreso({ tanda, tandas, hechos, total });
        if (tandas > 1) anotar(`══════ Tanda ${tanda} de ${tandas}: ${enviados.length} códigos ══════`);

        const fin = await ejecutar(
          '/api/lote',
          { codigos: enviados, opciones },
          (resultado) => {
            hechos++;
            terminados.add(resultado.codigo.toLocaleUpperCase('es'));
            setProgreso((p) => (p ? { ...p, hechos } : p));
            conversiones = conversiones.then(async () => anadir(await aDescargable(resultado)));
          },
          { conservarLogs: true },
        );

        // Error o cancelación: lo que falte queda como pendiente (ver `finally`).
        if (!fin) break;
        // El servidor no pudo avanzar nada: no reintentar en bucle.
        if (fin.procesados === 0 && fin.pendientes.length) break;
        cola = colaTrasTanda(cola, enviados.length, fin.pendientes);
      }
      if (!cola.length) anotar(`Lote terminado: ${hechos} de ${total} códigos procesados.`);
    } finally {
      await conversiones;
      setPendientes(sinProcesar(cola, terminados));
      setProgreso(null);
      setEnCurso(false);
    }
  };

  const parar = () => {
    canceladoRef.current = true;
    cancelar();
  };

  return (
    <div className="w-full bg-white rounded-lg border border-slate-200 p-6 shadow-sm space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <label htmlFor="codigos" className="block text-sm font-medium text-slate-700 mb-1">
            Códigos padre
          </label>
          <textarea
            id="codigos"
            rows={7}
            placeholder={'Uno por línea (o separados por comas). Por ejemplo:\n199390_LLENCAT\nENTRE_L1_LET_CQU'}
            className="w-full p-2 font-mono text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#2a40b3] disabled:bg-slate-50"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            disabled={enCurso}
          />
          <p className="mt-1 text-xs text-slate-500">
            {validos.length === 1 ? '1 código' : `${validos.length} códigos`}
            {tandasPrevistas > 1 ? ` (se procesarán en ${tandasPrevistas} tandas de hasta ${CODIGOS_POR_TANDA})` : ''}. Cada
            uno da un Word con todas las actividades cuyo código empieza por él.
          </p>
          {invalidos.length ? (
            <p className="mt-1 text-xs text-red-600">
              Códigos no válidos (solo letras, números, &ldquo;_&rdquo;, &ldquo;-&rdquo; y &ldquo;.&rdquo;):{' '}
              {invalidos.slice(0, 5).join(', ')}
            </p>
          ) : null}
        </div>

        <PanelOpciones opciones={opciones} onChange={setOpciones} deshabilitado={enCurso} />
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3">
        {progreso ? (
          <span className="mr-auto text-sm text-slate-600">
            {progreso.tandas > 1 ? `Tanda ${progreso.tanda} de ${progreso.tandas} · ` : ''}
            {progreso.hechos} de {progreso.total} libros
          </span>
        ) : null}
        {enCurso ? (
          <button
            onClick={parar}
            className="border border-slate-300 text-slate-700 px-6 py-2 rounded-md font-medium hover:bg-slate-50 transition-colors"
          >
            Cancelar
          </button>
        ) : null}
        <button
          onClick={() => procesar(validos, true)}
          disabled={!puedeExtraer}
          className="bg-[#2a40b3] text-white px-6 py-2 rounded-md font-medium hover:bg-[#1e2e85] transition-colors disabled:bg-slate-400 disabled:cursor-not-allowed flex items-center gap-2"
        >
          {enCurso ? (
            <>
              <span className="animate-spin inline-block w-4 h-4 border-2 border-white border-t-transparent rounded-full" />
              <span>Extrayendo...</span>
            </>
          ) : (
            <span>Extraer {validos.length > 1 ? `${validos.length} libros` : ''}</span>
          )}
        </button>
      </div>

      {progreso ? (
        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full bg-[#2a40b3] transition-all"
            style={{ width: `${Math.round((progreso.hechos / Math.max(1, progreso.total)) * 100)}%` }}
          />
        </div>
      ) : null}

      <Aviso mensaje={error} />

      {!enCurso && pendientes.length ? (
        <div className="p-4 bg-amber-50 text-amber-800 rounded-lg border border-amber-200 text-sm flex flex-wrap items-center justify-between gap-3">
          <span>
            Han quedado {pendientes.length} códigos sin procesar (el lote se interrumpió). Los Word ya generados se
            conservan.
          </span>
          <button
            onClick={() => procesar(pendientes, false)}
            className="px-4 py-2 rounded-md bg-amber-600 text-white font-medium hover:bg-amber-700"
          >
            Continuar con los {pendientes.length} pendientes
          </button>
        </div>
      ) : null}

      {enCurso || logs.length ? <Terminal logs={logs} activa={enCurso} /> : null}

      {libros.length ? (
        <ListaResultados libros={libros} nombreZip="Inspector_lote.zip" onLimpiar={limpiar} enCurso={enCurso} />
      ) : !enCurso && !logs.length ? (
        <Reposo icono="📚" texto="Introduce uno o varios códigos padre para empezar" />
      ) : null}
    </div>
  );
}
