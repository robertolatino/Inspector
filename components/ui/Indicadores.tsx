import type { CSSProperties, ReactNode } from 'react';
import { Icono, type NombreIcono } from './Icono';

/** Cifras de dashboard según el sistema: punto de millares desde cuatro cifras y coma decimal. */
const CIFRAS = new Intl.NumberFormat('es-ES', { useGrouping: 'always' } as Intl.NumberFormatOptions);
export function cifra(n: number): string {
  return CIFRAS.format(n);
}

/**
 * Progreso del sistema: barra de 8 px en naranja-500. Sin `valor`, indeterminado (un tramo que
 * recorre la pista, sin porcentaje).
 */
export function Progreso({ titulo, valor, texto }: { titulo: string; valor?: number; texto?: ReactNode }) {
  const pct = valor === undefined ? undefined : Math.max(0, Math.min(100, Math.round(valor)));
  const estado = pct === undefined ? 'ev-progreso--indeterminado' : pct >= 100 ? 'ev-progreso--completo' : '';
  return (
    <div className={`ev-progreso ${estado}`} style={{ '--progreso': `${pct ?? 0}%` } as CSSProperties}>
      <div className="ev-progreso__cabecera">
        <p className="ev-progreso__titulo" id="progreso-titulo">
          {titulo}
        </p>
        {pct !== undefined ? (
          <span className="ev-progreso__valor">
            <Icono nombre="check-circle" className="" />
            <span className="ev-progreso__num">{pct} %</span>
          </span>
        ) : null}
      </div>
      <div
        className="ev-progreso__barra"
        role="progressbar"
        aria-labelledby="progreso-titulo"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
      >
        <div className="ev-progreso__relleno" />
      </div>
      {texto ? <p className="ev-progreso__texto">{texto}</p> : null}
    </div>
  );
}

/**
 * KPI del sistema. `marca` es el destacado de marca de la pantalla (naranja-100): uno como mucho,
 * para la cifra que pide atención.
 */
export function Kpi({
  titulo,
  valor,
  contexto,
  icono,
  marca,
}: {
  titulo: string;
  valor: string;
  contexto?: ReactNode;
  icono?: NombreIcono;
  marca?: boolean;
}) {
  return (
    <article className={`ev-kpi max-w-none ${marca ? 'ev-kpi--marca' : ''}`}>
      <p className="ev-kpi__titulo">
        {titulo}
        {icono ? <Icono nombre={icono} className="ev-ico-acento" /> : null}
      </p>
      <p className="ev-kpi__cifra">{valor}</p>
      {contexto ? <p className="ev-kpi__contexto">{contexto}</p> : null}
    </article>
  );
}

/** EtiquetaEstado del sistema: punto + texto; informa, no actúa. */
export function Estado({ tipo = 'neutro', children }: { tipo?: 'exito' | 'aviso' | 'error' | 'info' | 'neutro'; children: ReactNode }) {
  return <span className={`ev-estado ev-estado--${tipo}`}>{children}</span>;
}
