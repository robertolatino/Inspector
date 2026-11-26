'use client';

import { useState } from 'react';
import * as XLSX from 'xlsx';
import { useEstadoPersistido } from '@/hooks/useEstadoPersistido';
import { useNdjsonStream } from '@/hooks/useNdjsonStream';
import type { ActividadRef } from '@/lib/types';
import { Registro } from './Registro';
import { Aviso, AvisoError, Vacio } from './ui/Aviso';
import { Boton } from './ui/Boton';
import { CampoTexto } from './ui/Campo';
import { cifra, Progreso } from './ui/Indicadores';
import { Panel } from './ui/Panel';

/** Referencia estable: `useEstadoPersistido` compara identidades. */
const SIN_CODIGOS: ActividadRef[] = [];

/** Listado de códigos: las actividades de un código padre, para descargarlas en Excel. */
export function RecolectorView() {
  const [codigoPadre, setCodigoPadre] = useState('');
  const [codigos, setCodigos] = useEstadoPersistido<ActividadRef[]>(
    'inspector.codigos',
    SIN_CODIGOS,
  );
  const { logs, error, ejecutando, ejecutar, cancelar } = useNdjsonStream<ActividadRef[]>();

  const recolectar = async () => {
    setCodigos([]);
    const resultado = await ejecutar('/api/recolector', { codigoLibro: codigoPadre.trim() });
    if (resultado) setCodigos(resultado);
  };

  const descargarExcel = () => {
    if (codigos.length === 0) return;

    const hoja = XLSX.utils.json_to_sheet(codigos);
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, hoja, 'Hotspots');
    XLSX.writeFile(libro, `export_hotspots_${codigoPadre.trim() || 'actividades'}.xlsx`);
  };

  return (
    <div className="flex flex-col gap-8">
      <form
        className="flex flex-wrap items-end gap-x-4 gap-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!ejecutando && codigoPadre.trim()) recolectar();
        }}
      >
        <CampoTexto
          id="codigoPadre"
          label="Código padre del libro"
          placeholder="225253_MAT1"
          className="w-full max-w-[480px]"
          value={codigoPadre}
          onChange={(e) => setCodigoPadre(e.target.value)}
          disabled={ejecutando}
        />
        <Boton type="submit" variante="primario" disabled={ejecutando || codigoPadre.trim() === ''}>
          {ejecutando ? 'Buscando…' : 'Buscar actividades'}
        </Boton>
        {ejecutando ? <Boton onClick={cancelar}>Cancelar</Boton> : null}
      </form>

      {ejecutando ? <Progreso titulo="Buscando actividades" texto={codigoPadre.trim()} /> : null}

      <AvisoError mensaje={error} />

      {!ejecutando && codigos.length === 0 && logs.length > 0 && !error ? (
        // Terminó sin resultados: se distingue de "aún no has buscado" y el
        // registro sigue a la vista para poder ver por qué.
        <Aviso estado="aviso" titulo="No hay ninguna actividad con ese código">
          Comprueba el código padre: se buscan las actividades cuyo código o nombre empieza por él.
        </Aviso>
      ) : null}

      {!ejecutando && codigos.length > 0 ? (
        <Panel
          titulo="Actividades del libro"
          icono="list"
          subtitulo={`${cifra(codigos.length)} actividades`}
          accion={
            <Boton icono="download" onClick={descargarExcel}>
              Descargar Excel
            </Boton>
          }
        >
          <div className="ev-tabla-contenedor max-h-96 overflow-y-auto">
            <table className="ev-tabla ev-tabla--compacta">
              <thead className="sticky top-0">
                <tr>
                  <th scope="col">Nombre</th>
                  <th scope="col">GUID/ERP</th>
                </tr>
              </thead>
              <tbody>
                {codigos.map((item) => (
                  <tr key={item['GUID/ERP']}>
                    <td>
                      <span className="ev-tabla__principal">{item.Name}</span>
                    </td>
                    <td>
                      <span className="ev-tabla__secundario break-all">{item['GUID/ERP']}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : null}

      {!ejecutando && !codigos.length && !logs.length ? (
        <Vacio titulo="Aún no hay ningún listado" texto="Introduce el código padre de un libro y pulsa Buscar actividades." />
      ) : null}

      {ejecutando || (codigos.length === 0 && logs.length > 0) ? <Registro logs={logs} activa={ejecutando} /> : null}
    </div>
  );
}
