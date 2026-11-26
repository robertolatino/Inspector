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
import { ListaResultados } from './ListaResultados';
import { PanelOpciones } from './PanelOpciones';
import { Registro } from './Registro';
import { Aviso, AvisoError, Vacio } from './ui/Aviso';
import { Boton } from './ui/Boton';
import { AreaTexto } from './ui/Campo';
import { cifra, Progreso } from './ui/Indicadores';

interface Avance {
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
  const [avance, setAvance] = useState<Avance | null>(null);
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
        setAvance({ tanda, tandas, hechos, total });
        if (tandas > 1) anotar(`══════ Tanda ${tanda} de ${tandas}: ${enviados.length} códigos ══════`);

        const fin = await ejecutar(
          '/api/lote',
          { codigos: enviados, opciones },
          (resultado) => {
            hechos++;
            terminados.add(resultado.codigo.toLocaleUpperCase('es'));
            setAvance((p) => (p ? { ...p, hechos } : p));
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
      setAvance(null);
      setEnCurso(false);
    }
  };

  const parar = () => {
    canceladoRef.current = true;
    cancelar();
  };

  const recuento =
    (validos.length === 1 ? '1 código' : `${cifra(validos.length)} códigos`) +
    (tandasPrevistas > 1 ? `, en ${tandasPrevistas} tandas de hasta ${CODIGOS_POR_TANDA}` : '');

  return (
    <div className="flex flex-col gap-8">
      <div className="grid gap-8 lg:grid-cols-2">
        <AreaTexto
          id="codigos"
          label="Códigos padre"
          ayuda="Uno por línea o separados por comas. Cada uno da un Word con todas las actividades cuyo código empieza por él."
          rows={7}
          placeholder={'199390_LLENCAT\nENTRE_L1_LET_CQU'}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          disabled={enCurso}
          error={
            invalidos.length
              ? `Solo se admiten letras, números, «_», «-» y «.». Revisa: ${invalidos.slice(0, 5).join(', ')}`
              : undefined
          }
        />

        <PanelOpciones opciones={opciones} onChange={setOpciones} deshabilitado={enCurso} />
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Boton variante="primario" onClick={() => procesar(validos, true)} disabled={!puedeExtraer}>
          {enCurso ? 'Extrayendo…' : validos.length > 1 ? `Extraer ${cifra(validos.length)} libros` : 'Extraer'}
        </Boton>
        {enCurso ? <Boton onClick={parar}>Cancelar</Boton> : null}
        {!enCurso && validos.length ? <span className="text-sm text-neutro-500">{recuento}</span> : null}
      </div>

      {avance ? (
        <Progreso
          titulo="Extrayendo libros"
          valor={(avance.hechos / Math.max(1, avance.total)) * 100}
          texto={`${avance.tandas > 1 ? `Tanda ${avance.tanda} de ${avance.tandas} · ` : ''}${cifra(avance.hechos)} de ${cifra(avance.total)} libros`}
        />
      ) : null}

      <AvisoError mensaje={error} />

      {!enCurso && pendientes.length ? (
        <Aviso
          estado="aviso"
          titulo={`Han quedado ${cifra(pendientes.length)} códigos sin procesar`}
          acciones={
            <Boton onClick={() => procesar(pendientes, false)}>Continuar con los {cifra(pendientes.length)} pendientes</Boton>
          }
        >
          El lote se interrumpió. Los Word ya generados se conservan.
        </Aviso>
      ) : null}

      {libros.length ? (
        <ListaResultados libros={libros} nombreZip="Inspector_lote.zip" onLimpiar={limpiar} enCurso={enCurso} />
      ) : !enCurso && !logs.length ? (
        <Vacio titulo="Aún no hay libros extraídos" texto="Introduce uno o varios códigos padre y pulsa Extraer." />
      ) : null}

      {enCurso || logs.length ? <Registro logs={logs} activa={enCurso} /> : null}
    </div>
  );
}
