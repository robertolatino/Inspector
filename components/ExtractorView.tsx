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
import { Aviso, Reposo } from './Aviso';
import { ListaResultados } from './ListaResultados';
import { PanelOpciones } from './PanelOpciones';
import { Terminal } from './Terminal';

/**
 * Extracción a partir de un Excel de actividades: el que genera el listado de
 * códigos o uno exportado desde Tangerine (las columnas de sobra se ignoran).
 * Da un único Word con las actividades en el orden del Excel.
 */
export function ExtractorView() {
  const [actividades, setActividades] = useState<ActividadRef[]>([]);
  const [nombre, setNombre] = useState('Actividades');
  const [opciones, setOpciones] = useState<OpcionesExtraccion>(OPCIONES_POR_DEFECTO);
  const { libros, anadir, limpiar } = useLibrosGuardados('excel');
  const [errorLocal, setErrorLocal] = useState('');
  const { logs, error, ejecutando, ejecutar, cancelar } = useNdjsonStream<ResultadoLibro>();

  const cargarExcel = (e: React.ChangeEvent<HTMLInputElement>) => {
    const archivo = e.target.files?.[0];
    if (!archivo) return;

    const lector = new FileReader();
    lector.onload = (evento) => {
      try {
        const libro = XLSX.read(new Uint8Array(evento.target?.result as ArrayBuffer), { type: 'array' });
        const hoja = libro.Sheets[libro.SheetNames[0]];
        const filas: unknown[] = XLSX.utils.sheet_to_json(hoja);

        // Nos quedamos con las columnas clave e ignoramos el resto (Position, Type, Page...).
        const validas = filas.filter(esActividadRef).map((fila) => ({ 'GUID/ERP': fila['GUID/ERP'], Name: fila.Name }));

        if (validas.length === 0) {
          setErrorLocal('El Excel no tiene ninguna fila con las columnas GUID/ERP y Name.');
          setActividades([]);
          return;
        }

        setActividades(validas);
        setNombre(archivo.name.replace(/\.xlsx?$/i, '') || 'Actividades');
        setErrorLocal(
          validas.length < filas.length ? `Se han descartado ${filas.length - validas.length} filas sin GUID/ERP o Name.` : '',
        );
      } catch {
        setErrorLocal('No se pudo leer el Excel. Comprueba que el archivo no esté dañado.');
        setActividades([]);
      }
    };
    lector.readAsArrayBuffer(archivo);
  };

  const extraer = async () => {
    limpiar();
    const resultado = await ejecutar('/api/extractor', { actividades, opciones, nombre });
    if (resultado) anadir(await aDescargable(resultado));
  };

  return (
    <div className="w-full bg-white rounded-lg border border-slate-200 p-6 shadow-sm space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="relative self-start">
          <input
            type="file"
            accept=".xlsx"
            onChange={cargarExcel}
            disabled={ejecutando}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
          />
          <div
            className={`border-2 border-dashed rounded-lg p-6 transition-colors ${
              actividades.length > 0
                ? 'border-emerald-400 bg-emerald-50'
                : 'border-[#2a40b3]/30 bg-[#2a40b3]/5 hover:bg-[#2a40b3]/10'
            }`}
          >
            <p className="text-slate-700 font-medium">
              {actividades.length > 0 ? `${nombre}: ${actividades.length} actividades` : 'Seleccionar archivo .xlsx'}
            </p>
            <p className="text-sm text-slate-500">
              El Excel del listado de códigos o el exportado desde Tangerine (columnas GUID/ERP y Name).
            </p>
          </div>
        </div>

        <PanelOpciones opciones={opciones} onChange={setOpciones} deshabilitado={ejecutando} />
      </div>

      <div className="flex justify-end gap-3">
        {ejecutando ? (
          <button
            onClick={cancelar}
            className="border border-slate-300 text-slate-700 px-6 py-2 rounded-md font-medium hover:bg-slate-50 transition-colors"
          >
            Cancelar
          </button>
        ) : null}
        <button
          onClick={extraer}
          disabled={ejecutando || actividades.length === 0}
          className="bg-[#2a40b3] text-white px-6 py-2 rounded-md font-medium hover:bg-[#1e2e85] transition-colors disabled:bg-slate-400 disabled:cursor-not-allowed flex items-center gap-2"
        >
          {ejecutando ? (
            <>
              <span className="animate-spin inline-block w-4 h-4 border-2 border-white border-t-transparent rounded-full" />
              <span>Extrayendo...</span>
            </>
          ) : (
            <span>Extraer</span>
          )}
        </button>
      </div>

      <Aviso mensaje={error || errorLocal} />

      {ejecutando || logs.length ? <Terminal logs={logs} activa={ejecutando} /> : null}

      {libros.length ? (
        <ListaResultados libros={libros} nombreZip="Inspector_excel.zip" onLimpiar={limpiar} />
      ) : !ejecutando && !logs.length ? (
        <Reposo icono="📝" texto="Carga un Excel de actividades" />
      ) : null}
    </div>
  );
}
