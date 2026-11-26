'use client';

import type { ModoExtraccion, OpcionesExtraccion } from '@/lib/types';
import { GrupoOpciones, Opcion } from './ui/Opciones';

const MODOS: { id: ModoExtraccion; titulo: string; detalle: string }[] = [
  {
    id: 'completo',
    titulo: 'Toda la información',
    detalle: 'Tipo de actividad, metadatos, vista previa (imagen y texto), solución e imágenes.',
  },
  {
    id: 'captura',
    titulo: 'Solo vistas previas',
    detalle: 'Una imagen de cada actividad tal como la ve el alumno.',
  },
];

/** Qué se extrae: lo comparten la extracción por código y la de Excel. */
export function PanelOpciones({
  opciones,
  onChange,
  deshabilitado,
}: {
  opciones: OpcionesExtraccion;
  onChange: (opciones: OpcionesExtraccion) => void;
  deshabilitado?: boolean;
}) {
  return (
    <div className="flex flex-col gap-6">
      <GrupoOpciones titulo="Qué extraer" disabled={deshabilitado}>
        {MODOS.map((m) => (
          <Opcion
            key={m.id}
            tipo="radio"
            name="modo"
            texto={m.titulo}
            detalle={m.detalle}
            checked={opciones.modo === m.id}
            onChange={() => onChange({ ...opciones, modo: m.id })}
          />
        ))}
      </GrupoOpciones>

      {opciones.modo === 'completo' ? (
        <GrupoOpciones titulo="Incluir también" disabled={deshabilitado}>
          <Opcion
            tipo="casilla"
            texto="Las imágenes de las actividades"
            detalle="En «Completar imagen» y «Selecciona para descubrir», con los huecos numerados dibujados encima."
            checked={opciones.incluirImagenes}
            onChange={(e) => onChange({ ...opciones, incluirImagenes: e.target.checked })}
          />
          <Opcion
            tipo="casilla"
            texto="La vista previa como imagen"
            detalle="Pintada con el propio motor de la plataforma, igual que en el backoffice, sin abrirlo."
            checked={opciones.capturaReal}
            onChange={(e) => onChange({ ...opciones, capturaReal: e.target.checked })}
          />
        </GrupoOpciones>
      ) : null}
    </div>
  );
}
