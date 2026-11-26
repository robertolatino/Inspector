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
import { Registro } from './Registro';
import { Aviso, AvisoError, Vacio } from './ui/Aviso';
import { Boton } from './ui/Boton';
import { AreaTexto, CampoTexto } from './ui/Campo';
import { cifra, Estado, Kpi, Progreso } from './ui/Indicadores';
import { Opcion } from './ui/Opciones';
import { Panel } from './ui/Panel';
import { Segmentado } from './ui/Segmentado';
import { Selector } from './ui/Selector';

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
const ESTADO_GRAVEDAD = { alta: 'error', media: 'aviso', baja: 'neutro' } as const satisfies Record<GravedadIA, string>;

/** Importe en dólares con coma decimal (cuatro decimales si es menos de un céntimo). */
function dolares(coste: number | null): string {
  if (coste === null) return 'sin precio';
  const decimales = coste < 0.01 && coste > 0 ? 4 : 2;
  return `${coste.toLocaleString('es-ES', { minimumFractionDigits: decimales, maximumFractionDigits: decimales })} $`;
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
  const actividadesConHallazgos = new Set(hallazgos.map((h) => h.guid)).size;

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
    <div className="flex flex-col gap-8">
      {!iaDisponible ? (
        <Aviso estado="info" titulo="La revisión con IA aún no está activada en este servidor">
          Falta la clave de la API de Claude (<code>ANTHROPIC_API_KEY</code>). Mientras tanto puedes estimar lo que
          costaría revisar un libro y descargar el texto que se enviaría.
        </Aviso>
      ) : null}

      <div className="grid gap-8 lg:grid-cols-2">
        <div className="flex flex-col gap-6">
          <CampoTexto
            id="codigoAnalisis"
            label="Código padre del libro"
            placeholder="224679_TIL3"
            value={form.codigo}
            onChange={(e) => cambiar({ codigo: e.target.value })}
            disabled={ejecutando}
            error={
              form.codigo.trim() && !codigoValido
                ? 'Introduce un único código, solo con letras, números, «_», «-» y «.».'
                : undefined
            }
          />
          <CampoTexto
            id="cursoAnalisis"
            label="Curso o edad de los alumnos"
            opcional
            ayuda="Se usa cuando la actividad no trae el curso en sus metadatos."
            placeholder="1.º de Primaria (6-7 años)"
            value={form.curso}
            onChange={(e) => cambiar({ curso: e.target.value })}
            disabled={ejecutando}
          />
          <div>
            <Opcion
              tipo="casilla"
              texto="Solo estimar el coste"
              detalle="No llama a la IA: prepara el texto que se enviaría y calcula cuánto costaría revisarlo."
              checked={soloEstimar}
              onChange={(e) => cambiar({ soloEstimar: e.target.checked })}
              disabled={ejecutando || !iaDisponible}
            />
          </div>
        </div>

        <AreaTexto
          id="instruccionesAnalisis"
          label="Criterios del libro de estilo"
          opcional
          ayuda="Se suman a los criterios generales (solución, ortografía, instrucciones que no encajan con la actividad digital…) y prevalecen sobre ellos."
          rows={8}
          maxLength={MAX_CARACTERES_INSTRUCCIONES}
          placeholder={'Por ejemplo:\n- Tratar al alumno de tú, nunca de vosotros.\n- Los números del 1 al 10, en letra.\n- Enunciados en imperativo y sin «por favor».'}
          value={form.instrucciones}
          onChange={(e) => cambiar({ instrucciones: e.target.value })}
          disabled={ejecutando}
        />
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Boton variante="primario" onClick={analizar} disabled={ejecutando || !codigoValido}>
          {ejecutando ? (soloEstimar ? 'Preparando…' : 'Revisando…') : soloEstimar ? 'Estimar coste' : 'Revisar con IA'}
        </Boton>
        {ejecutando ? <Boton onClick={cancelar}>Cancelar</Boton> : null}
      </div>

      {ejecutando ? (
        <Progreso
          titulo={soloEstimar ? 'Preparando el texto' : 'Revisando con IA'}
          texto={
            soloEstimar
              ? validos[0]
              : `${cifra(revisadas)} actividades revisadas · ${cifra(hallazgos.length)} hallazgos`
          }
        />
      ) : null}

      <AvisoError mensaje={error} />

      {fin ? (
        <section aria-label="Resumen" className="flex flex-col gap-4">
          {fin.soloEstimar ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Kpi titulo="Actividades que revisar" valor={cifra(fin.revisables)} contexto={fin.codigo} icono="file-text" />
              <Kpi titulo="Tokens de entrada" valor={`≈${cifra(fin.uso.entrada)}`} contexto={`Con ${fin.modelo}`} />
              <Kpi titulo="Tokens de salida" valor={`≈${cifra(fin.uso.salida)}`} contexto="Previsión" />
              <Kpi titulo="Coste estimado" valor={`≈${dolares(fin.coste)}`} contexto="Estimación orientativa" marca />
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Kpi
                titulo="Actividades revisadas"
                valor={cifra(fin.revisadas)}
                contexto={`de ${cifra(fin.revisables)}${fin.conError ? `, ${cifra(fin.conError)} con error` : ''}`}
                icono="file-text"
              />
              <Kpi
                titulo="Hallazgos"
                valor={cifra(hallazgos.length)}
                contexto={`en ${cifra(actividadesConHallazgos)} actividades`}
                icono="flag"
              />
              <Kpi
                titulo="Gravedad alta"
                valor={cifra(porGravedad('alta'))}
                contexto={`${cifra(porGravedad('media'))} de gravedad media · ${cifra(porGravedad('baja'))} baja`}
                marca
              />
              <Kpi titulo="Coste" valor={`≈${dolares(fin.coste)}`} contexto={`Con ${fin.modelo}`} />
            </div>
          )}
          {fin.soloEstimar && texto ? (
            <div>
              <Boton icono="download" onClick={descargarTexto}>
                Descargar el texto que se enviaría
              </Boton>
            </div>
          ) : null}
        </section>
      ) : null}

      {hallazgos.length ? (
        <Panel
          titulo="Hallazgos"
          icono="flag"
          subtitulo={
            visibles.length === hallazgos.length
              ? `${cifra(hallazgos.length)} hallazgos`
              : `${cifra(visibles.length)} de ${cifra(hallazgos.length)} hallazgos`
          }
          accion={
            fin && !fin.soloEstimar && !ejecutando ? (
              <Boton icono="download" onClick={descargarExcel}>
                Descargar Excel
              </Boton>
            ) : null
          }
        >
          <div className="flex flex-wrap items-start gap-x-8 gap-y-4 px-5 pb-5">
            <Segmentado<GravedadIA | ''>
              id="filtroGravedad"
              etiqueta="Gravedad"
              valor={filtroGravedad}
              onChange={setFiltroGravedad}
              opciones={[
                { valor: '', texto: 'Todas' },
                ...(Object.keys(GRAVEDADES_IA) as GravedadIA[]).map((g) => ({
                  valor: g,
                  texto: `${GRAVEDADES_IA[g]} (${cifra(porGravedad(g))})`,
                })),
              ]}
            />
            <Selector
              id="filtroCategoria"
              etiqueta="Categoría"
              valor={filtroCategoria}
              onChange={(v) => setFiltroCategoria(v as CategoriaIA | '')}
              opciones={[
                { valor: '', texto: 'Todas las categorías' },
                ...categoriasPresentes.map((c) => ({ valor: c, texto: CATEGORIAS_IA[c] })),
              ]}
            />
          </div>

          <div className="ev-tabla-contenedor">
            <table className="ev-tabla ev-tabla--compacta">
              <thead>
                <tr>
                  <th scope="col">Actividad</th>
                  <th scope="col">Problema</th>
                  <th scope="col">Texto original</th>
                  <th scope="col">Sugerencia</th>
                  <th scope="col">Motivo</th>
                </tr>
              </thead>
              <tbody>
                {visibles.map((h, i) => (
                  <tr key={`${h.guid}-${i}`} className="*:align-top">
                    <td>
                      <span className="ev-tabla__principal whitespace-nowrap">
                        <a href={h.enlace} target="_blank" rel="noreferrer">
                          {h.codigo}
                        </a>
                      </span>
                      <span className="ev-tabla__secundario">{h.tipo}</span>
                    </td>
                    <td>
                      <Estado tipo={ESTADO_GRAVEDAD[h.gravedad]}>{GRAVEDADES_IA[h.gravedad]}</Estado>
                      <span className="ev-tabla__principal mt-1 min-w-40 font-normal">{CATEGORIAS_IA[h.categoria]}</span>
                      <span className="ev-tabla__secundario">{UBICACIONES_IA[h.ubicacion]}</span>
                    </td>
                    <td className="whitespace-pre-wrap">{h.fragmento}</td>
                    <td className="whitespace-pre-wrap">{h.sugerencia}</td>
                    <td className="text-neutro-500">{h.motivo}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : fin && !fin.soloEstimar && !ejecutando ? (
        <Vacio
          icono="check-circle"
          titulo="La IA no ha encontrado problemas"
          texto="Ninguna de las actividades revisadas tiene hallazgos."
        />
      ) : !ejecutando && !logs.length && !fin ? (
        <Vacio titulo="Aún no hay ninguna revisión" texto="Introduce el código padre de un libro y pulsa Revisar con IA." />
      ) : null}

      {ejecutando || logs.length ? <Registro logs={logs} activa={ejecutando} /> : null}
    </div>
  );
}
