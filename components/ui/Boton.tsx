import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Icono, type NombreIcono } from './Icono';

/**
 * Boton del sistema: cuerpo visual de 40 px dentro de un área táctil de 44 px (48 en el primario).
 * Un solo primario por vista, para la acción principal; el resto, secundarios.
 */
export function Boton({
  variante = 'secundario',
  icono,
  children,
  className = '',
  type = 'button',
  ...resto
}: {
  variante?: 'primario' | 'secundario';
  icono?: NombreIcono;
  children: ReactNode;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type={type} className={`ev-btn ev-btn--${variante} ${className}`} {...resto}>
      <span className="ev-btn__cuerpo">
        {icono ? <Icono nombre={icono} className="" /> : null}
        {children}
      </span>
    </button>
  );
}

/** Botón con aspecto de enlace (`ev-enlace`, naranja-700): acciones menores como «Limpiar». */
export function BotonEnlace({ children, className = '', type = 'button', ...resto }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type={type} className={`ev-enlace ${className}`} {...resto}>
      {children}
    </button>
  );
}
