'use client';

import { useEffect, useRef } from 'react';
import { Panel } from './ui/Panel';

/**
 * Registro de progreso de una ejecución, con auto-scroll. `activa = false` lo deja como registro de
 * la última ejecución.
 */
export function Registro({ logs, activa = true }: { logs: string[]; activa?: boolean }) {
  const contenedor = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = contenedor.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [logs]);

  return (
    <Panel titulo="Registro" icono="terminal" subtitulo={activa ? 'En curso…' : 'Última ejecución'}>
      <div
        ref={contenedor}
        role="log"
        className="h-72 overflow-y-auto border-t border-neutro-300 bg-neutro-100 px-5 py-4 text-sm leading-5 tabular-nums break-words"
      >
        {logs.map((log, i) => (
          <p key={i}>{log}</p>
        ))}
      </div>
    </Panel>
  );
}
