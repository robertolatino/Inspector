'use client';

import { useState } from 'react';
import * as XLSX from 'xlsx';
import { useLibrosGuardados } from '@/hooks/useLibrosGuardados';
import { useNdjsonStream } from '@/hooks/useNdjsonStream';
import { aDescargable } from '@/lib/cliente/archivos';
import {
  esActividadRef,
  OPCIONES_POR_DEFECTO,
  type ActividadRef,
  type OpcionesExtraccion,
  type ResultadoLibro,
} from '@/lib/types';
import { ListaResultados } from './ListaResultados';
import { PanelOpciones } from './PanelOpciones';
import { Registro } from './Registro';
import { Aviso, AvisoError, Vacio } from './ui/Aviso';
import { Boton } from './ui/Boton';
import { Icono } from './ui/Icono';
import { cifra, Progreso } from './ui/Indicadores';

/**
 * Extracción a partir de un Excel de actividades: el que genera el listado de
 * códigos o uno exportado desde Tangerine (las columnas de sobra se ignoran).
 * Da un único Word con las actividades en el orden del Excel.
 */
export function ExtractorView() {
  const [actividades, setActividades] = useState<ActividadRef[]>([]);
  const [nombre, setNombre] = useState('Actividades');
  const [archivo, setArchivo] = useState('');
  const [opciones, setOpciones] = useState<OpcionesExtraccion>(OPCIONES_POR_DEFECTO);
  const { libros, anadir, limpiar } = useLibrosGuardados('excel');
  const [errorLocal, setErrorLocal] = useState('');
  const [descartadas, setDescartadas] = useState(0);
  const { logs, error, ejecutando, ejecutar, cancelar } = useNdjsonStream<ResultadoLibro>();

  const cargarExcel = (e: React.ChangeEvent<HTMLInputElement>) => {
    const fichero = e.target.files?.[0];
    // Permite volver a elegir el mismo archivo tras corregirlo.
    e.target.value = '';
    if (!fichero) return;

    const lector = new FileReader();
    lector.onload = (evento) => {
      setDescartadas(0);
      try {
        const libro = XLSX.read(new Uint8Array(evento.target?.result as ArrayBuffer), { type: 'array' });
        const hoja = libro.Sheets[libro.SheetNames[0]];
        const filas: unknown[] = XLSX.utils.sheet_to_json(hoja);

        // Nos quedamos con las columnas clave e ignoramos el resto (Position, Type, Page...).
        const validas = filas.filter(esActividadRef).map((fila) => ({ 'GUID/ERP': fila['GUID/ERP'], Name: fila.Name }));

        if (validas.length === 0) {
          setErrorLocal('El Excel no tiene ninguna fila con las columnas GUID/ERP y Name.');
          setActividades([]);
          setArchivo('');
          return;
        }

        setActividades(validas);
        setArchivo(fichero.name);
        setNombre(fichero.name.replace(/\.xlsx?$/i, '') || 'Actividades');
        setErrorLocal('');
        setDescartadas(filas.length - validas.length);
      } catch {
        setErrorLocal('No se pudo leer el Excel. Comprueba que el archivo no esté dañado.');
        setActividades([]);
        setArchivo('');
      }
    };
    lector.readAsArrayBuffer(fichero);
  };

  const extraer = async () => {
    limpiar();
    const resultado = await ejecutar('/api/extractor', { actividades, opciones, nombre });
    if (resultado) anadir(await aDescargable(resultado));
  };

  return (
    <div className="flex flex-col gap-8">
      <div className="grid gap-8 lg:grid-cols-2">
        <div className="ev-campo max-w-none">
          <span className="ev-campo__label" id="excel-label">
            Excel de actividades
          </span>
          <p className="ev-campo__ayuda" id="excel-ayuda">
            El del listado de códigos o el exportado desde Tangerine: se usan las columnas GUID/ERP y Name.
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <label className="ev-btn ev-btn--secundario cursor-pointer">
              <input
                type="file"
                accept=".xlsx"
                className="sr-only"
                aria-labelledby="excel-label"
                aria-describedby="excel-ayuda"
                onChange={cargarExcel}
                disabled={ejecutando}
              />
              <span className="ev-btn__cuerpo">
                <Icono nombre="upload" className="" />
                {archivo ? 'Elegir otro archivo' : 'Seleccionar archivo .xlsx'}
              </span>
            </label>
            {archivo ? (
              <span className="flex items-center gap-1">
                <Icono nombre="check-circle" className="ev-icono ev-icono--20 text-verde-dark" />
                <span>
                  <span className="font-semibold">{archivo}</span> · {cifra(actividades.length)} actividades
                </span>
              </span>
            ) : null}
          </div>
          {descartadas ? (
            <p className="text-sm text-neutro-500">
              {descartadas === 1
                ? 'Se ha descartado 1 fila sin GUID/ERP o Name.'
                : `Se han descartado ${cifra(descartadas)} filas sin GUID/ERP o Name.`}
            </p>
          ) : null}
        </div>

        <PanelOpciones opciones={opciones} onChange={setOpciones} deshabilitado={ejecutando} />
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Boton variante="primario" onClick={extraer} disabled={ejecutando || actividades.length === 0}>
          {ejecutando ? 'Extrayendo…' : 'Extraer'}
        </Boton>
        {ejecutando ? <Boton onClick={cancelar}>Cancelar</Boton> : null}
      </div>

      {ejecutando ? <Progreso titulo="Extrayendo actividades" texto={`${cifra(actividades.length)} actividades de ${archivo}`} /> : null}

      <AvisoError mensaje={error} />
      {errorLocal ? <Aviso estado="error" titulo={errorLocal} /> : null}

      {libros.length ? (
        <ListaResultados libros={libros} nombreZip="Inspector_excel.zip" onLimpiar={limpiar} />
      ) : !ejecutando && !logs.length ? (
        <Vacio titulo="Aún no hay ningún Word" texto="Carga un Excel de actividades y pulsa Extraer." />
      ) : null}

      {ejecutando || logs.length ? <Registro logs={logs} activa={ejecutando} /> : null}
    </div>
  );
}
