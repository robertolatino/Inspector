import type { ReactNode } from 'react';
import { Icono, type NombreIcono } from './Icono';

/**
 * Panel de la TablaAmpliada del sistema: cabecera con título (y su icono de acento, siempre el
 * mismo para el mismo concepto), subtítulo y una sola acción secundaria; cuerpo; pie opcional.
 */
export function Panel({
  titulo,
  icono,
  subtitulo,
  accion,
  pie,
  children,
  className = '',
}: {
  titulo: string;
  icono: NombreIcono;
  subtitulo?: ReactNode;
  accion?: ReactNode;
  pie?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`ev-tabla-panel ${className}`}>
      <div className="ev-tabla-panel__cabecera flex-wrap">
        <div>
          <h2 className="ev-tabla-panel__titulo ev-titulo-icono">
            <Icono nombre={icono} className="ev-ico-acento" />
            {titulo}
          </h2>
          {subtitulo ? <p className="ev-tabla-panel__subtitulo">{subtitulo}</p> : null}
        </div>
        {accion}
      </div>
      {children}
      {pie ? <div className="ev-tabla-panel__pie">{pie}</div> : null}
    </section>
  );
}
