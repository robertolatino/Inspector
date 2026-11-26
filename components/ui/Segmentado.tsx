'use client';

import { useRef, type KeyboardEvent } from 'react';
import { Icono } from './Icono';

export interface OpcionSegmentada<T extends string> {
  valor: T;
  texto: string;
}

/**
 * ControlSegmentado del sistema: elegir una opción entre 2 y 5 visibles a la vez. Es un radiogroup
 * con un solo tab stop; las flechas mueven y eligen. El activo va en naranja-100 con un check.
 */
export function Segmentado<T extends string>({
  etiqueta,
  etiquetaVisible = true,
  opciones,
  valor,
  onChange,
  disabled,
  id,
}: {
  etiqueta: string;
  /** Sin label visible, la etiqueta queda como `aria-label` (filtros con contexto evidente). */
  etiquetaVisible?: boolean;
  opciones: OpcionSegmentada<T>[];
  valor: T;
  onChange: (valor: T) => void;
  disabled?: boolean;
  id: string;
}) {
  const botones = useRef<(HTMLButtonElement | null)[]>([]);
  const actual = Math.max(
    0,
    opciones.findIndex((o) => o.valor === valor),
  );

  const mover = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const siguiente: Record<string, number> = {
      ArrowRight: i + 1,
      ArrowDown: i + 1,
      ArrowLeft: i - 1,
      ArrowUp: i - 1,
      Home: 0,
      End: opciones.length - 1,
    };
    if (!(e.key in siguiente)) return;
    e.preventDefault();
    const destino = (siguiente[e.key] + opciones.length) % opciones.length;
    onChange(opciones[destino].valor);
    botones.current[destino]?.focus();
  };

  return (
    // En pantallas estrechas la píldora no se comprime: se desplaza en horizontal.
    <div className="flex max-w-full min-w-0 flex-col gap-2">
      {etiquetaVisible ? (
        <span className="ev-campo__label" id={`${id}-etiqueta`}>
          {etiqueta}
        </span>
      ) : null}
      <div
        className="ev-segmentado overflow-x-auto"
        role="radiogroup"
        {...(etiquetaVisible ? { 'aria-labelledby': `${id}-etiqueta` } : { 'aria-label': etiqueta })}
      >
        <div className="ev-segmentado__grupo">
          {opciones.map((o, i) => (
            <button
              key={o.valor}
              ref={(el) => {
                botones.current[i] = el;
              }}
              type="button"
              role="radio"
              className="ev-segmentado__opcion"
              aria-checked={i === actual}
              tabIndex={i === actual ? 0 : -1}
              disabled={disabled}
              onClick={() => onChange(o.valor)}
              onKeyDown={(e) => mover(e, i)}
            >
              <Icono nombre="check" className="" />
              {o.texto}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
