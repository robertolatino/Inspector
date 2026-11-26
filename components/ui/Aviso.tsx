import type { ReactNode } from 'react';
import { Icono, type NombreIcono } from './Icono';

type Estado = 'exito' | 'aviso' | 'error' | 'info';

const ICONO: Record<Estado, NombreIcono> = {
  exito: 'check-circle',
  aviso: 'alert-triangle',
  error: 'alert-circle',
  info: 'info',
};

/**
 * Aviso del sistema: feedback en línea con borde izquierdo de 4 px y los colores de estado. El
 * color nunca va solo: siempre icono y texto. `role="alert"` solo para errores.
 */
export function Aviso({
  estado,
  titulo,
  children,
  acciones,
  className = '',
}: {
  estado: Estado;
  titulo: ReactNode;
  children?: ReactNode;
  /** Botones bajo el texto (p. ej. «Continuar con los pendientes»). */
  acciones?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`ev-aviso ev-aviso--${estado} ${className}`} role={estado === 'error' ? 'alert' : 'status'}>
      <Icono nombre={ICONO[estado]} className="ev-aviso__icono" />
      <div>
        <p className="ev-aviso__titulo">{titulo}</p>
        {children ? <div className="ev-aviso__texto">{children}</div> : null}
        {acciones ? <div className="mt-2 flex flex-wrap gap-x-4">{acciones}</div> : null}
      </div>
    </div>
  );
}

/** Error de una operación, con el mismo aspecto en todas las vistas (nada si no hay mensaje). */
export function AvisoError({ mensaje, className }: { mensaje: string; className?: string }) {
  if (!mensaje) return null;
  return <Aviso estado="error" titulo={mensaje} className={className} />;
}

/**
 * Estado vacío del sistema (`ev-vacio`): qué pasa y cómo salir de ahí, nunca un hueco en blanco.
 */
export function Vacio({ titulo, texto, icono = 'inbox' }: { titulo: string; texto?: string; icono?: NombreIcono }) {
  return (
    <div className="rounded-md border border-neutro-300 px-5 py-10">
      <div className="ev-vacio text-center">
        <Icono nombre={icono} className="" />
        <p className="ev-vacio__titulo">{titulo}</p>
        {texto ? <p className="ev-vacio__texto">{texto}</p> : null}
      </div>
    </div>
  );
}
