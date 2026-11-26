'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Icono } from './Icono';

export interface OpcionSelector {
  valor: string;
  texto: string;
}

/**
 * Selector simple del sistema (patrón WAI-ARIA «select-only combobox»): el campo de 40 px abre la
 * lista dentro del mismo recuadro. ↓/↑ abren y recorren, Inicio/Fin, Intro o Espacio eligen, Esc
 * cierra y Tab sale. La opción elegida va en naranja-100 con su ✓.
 */
export function Selector({
  id,
  etiqueta,
  opciones,
  valor,
  onChange,
  ayuda,
  disabled,
}: {
  id: string;
  etiqueta: string;
  opciones: OpcionSelector[];
  valor: string;
  onChange: (valor: string) => void;
  ayuda?: string;
  disabled?: boolean;
}) {
  const [abierto, setAbierto] = useState(false);
  const [activa, setActiva] = useState(0);
  const raiz = useRef<HTMLDivElement>(null);
  const lista = useRef<HTMLUListElement>(null);
  const elegida = opciones.findIndex((o) => o.valor === valor);

  // Cerrar al pulsar fuera.
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: PointerEvent) => {
      if (!raiz.current?.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener('pointerdown', fuera);
    return () => document.removeEventListener('pointerdown', fuera);
  }, [abierto]);

  // La opción activa por teclado siempre a la vista.
  useEffect(() => {
    if (abierto) lista.current?.children[activa]?.scrollIntoView({ block: 'nearest' });
  }, [abierto, activa]);

  const abrir = () => {
    setActiva(Math.max(0, elegida));
    setAbierto(true);
  };
  const elegir = (i: number) => {
    onChange(opciones[i].valor);
    setAbierto(false);
  };

  const teclado = (e: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    if (!abierto) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
        e.preventDefault();
        abrir();
      }
      return;
    }
    const ultima = opciones.length - 1;
    const destinos: Record<string, number> = {
      ArrowDown: Math.min(ultima, activa + 1),
      ArrowUp: Math.max(0, activa - 1),
      Home: 0,
      End: ultima,
    };
    if (e.key in destinos) {
      e.preventDefault();
      setActiva(destinos[e.key]);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      elegir(activa);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setAbierto(false);
    } else if (e.key === 'Tab') {
      setAbierto(false);
    }
  };

  return (
    <div
      ref={raiz}
      className={`ev-selector ${abierto ? 'is-open' : ''} ${disabled ? 'ev-selector--deshabilitado' : ''}`}
    >
      <span className="ev-selector__label" id={`${id}-etiqueta`}>
        {etiqueta}
      </span>
      <div className="ev-selector__caja">
        <div
          className="ev-selector__campo"
          role="combobox"
          tabIndex={disabled ? -1 : 0}
          aria-labelledby={`${id}-etiqueta`}
          aria-controls={`${id}-lista`}
          aria-expanded={abierto}
          aria-haspopup="listbox"
          aria-disabled={disabled || undefined}
          aria-describedby={ayuda ? `${id}-ayuda` : undefined}
          aria-activedescendant={abierto ? `${id}-opcion-${activa}` : undefined}
          onClick={() => (disabled ? null : abierto ? setAbierto(false) : abrir())}
          onKeyDown={teclado}
        >
          <span className="ev-selector__valor">{opciones[elegida]?.texto ?? ''}</span>
          <Icono nombre="chevron-down" className="ev-selector__chevron" />
        </div>
        <div className="ev-selector__panel" hidden={!abierto}>
          <ul className="ev-selector__lista" role="listbox" id={`${id}-lista`} aria-labelledby={`${id}-etiqueta`} ref={lista}>
            {opciones.map((o, i) => (
              <li
                key={o.valor}
                id={`${id}-opcion-${i}`}
                role="option"
                aria-selected={i === elegida}
                className={`ev-selector__opcion ${i === activa ? 'is-activa' : ''}`}
                onPointerEnter={() => setActiva(i)}
                // Sin esto el campo pierde el foco antes del clic.
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => elegir(i)}
              >
                <span className="ev-selector__opcion-texto">{o.texto}</span>
                <Icono nombre="check" className="ev-selector__marca" />
              </li>
            ))}
          </ul>
        </div>
      </div>
      {ayuda ? (
        <p className="ev-selector__ayuda" id={`${id}-ayuda`}>
          {ayuda}
        </p>
      ) : null}
    </div>
  );
}
