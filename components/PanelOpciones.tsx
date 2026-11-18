'use client';

import type { ModoExtraccion, OpcionesExtraccion } from '@/lib/types';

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
    <fieldset disabled={deshabilitado} className="space-y-3 disabled:opacity-60">
      <legend className="block text-sm font-medium text-slate-700 mb-2">Qué extraer</legend>

      <div className="grid gap-2 sm:grid-cols-2">
        {MODOS.map((m) => (
          <label
            key={m.id}
            className={`flex cursor-pointer gap-3 rounded-lg border p-3 transition-colors ${
              opciones.modo === m.id ? 'border-[#2a40b3] bg-[#2a40b3]/5' : 'border-slate-200 hover:bg-slate-50'
            }`}
          >
            <input
              type="radio"
              name="modo"
              className="mt-1 accent-[#2a40b3]"
              checked={opciones.modo === m.id}
              onChange={() => onChange({ ...opciones, modo: m.id })}
            />
            <span>
              <span className="block text-sm font-medium text-slate-800">{m.titulo}</span>
              <span className="block text-xs text-slate-500">{m.detalle}</span>
            </span>
          </label>
        ))}
      </div>

      {opciones.modo === 'completo' ? (
        <div className="space-y-2 pl-1">
          <label className="flex items-start gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              className="mt-0.5 accent-[#2a40b3]"
              checked={opciones.incluirImagenes}
              onChange={(e) => onChange({ ...opciones, incluirImagenes: e.target.checked })}
            />
            <span>
              Incluir las imágenes de las actividades
              <span className="block text-xs text-slate-500">
                En &ldquo;Completar imagen&rdquo; y &ldquo;Selecciona para descubrir&rdquo;, con los huecos numerados
                dibujados encima.
              </span>
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              className="mt-0.5 accent-[#2a40b3]"
              checked={opciones.capturaReal}
              onChange={(e) => onChange({ ...opciones, capturaReal: e.target.checked })}
            />
            <span>
              Incluir la vista previa como imagen
              <span className="block text-xs text-slate-500">
                Pintada con el propio motor de la plataforma, igual que en el backoffice, sin abrirlo.
              </span>
            </span>
          </label>
        </div>
      ) : null}
    </fieldset>
  );
}
