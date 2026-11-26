import type { InputHTMLAttributes, ReactNode } from 'react';
import { Icono } from './Icono';

/** Grupo de Opciones del sistema: siempre en vertical, en un fieldset con su legend. */
export function GrupoOpciones({
  titulo,
  children,
  disabled,
  className = '',
}: {
  titulo: ReactNode;
  children: ReactNode;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <fieldset className={`ev-opciones ${className}`} disabled={disabled}>
      <legend className="ev-opciones__titulo">{titulo}</legend>
      {children}
    </fieldset>
  );
}

/**
 * Radio o casilla de 20 px. El input nativo sigue siendo accesible (oculto visualmente) y toda la
 * línea es clicable porque el label lo envuelve.
 */
export function Opcion({
  tipo,
  texto,
  detalle,
  ...input
}: {
  tipo: 'radio' | 'casilla';
  texto: ReactNode;
  detalle?: ReactNode;
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  return (
    <label className={`ev-opcion ev-opcion--${tipo}`}>
      <input type={tipo === 'radio' ? 'radio' : 'checkbox'} {...input} />
      <span className="ev-opcion__marca">{tipo === 'casilla' ? <Icono nombre="check" className="" /> : null}</span>
      <span className="ev-opcion__texto">
        {texto}
        {detalle ? <span className="ev-opcion__detalle">{detalle}</span> : null}
      </span>
    </label>
  );
}
