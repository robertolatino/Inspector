'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { Icono } from './Icono';

/**
 * Modal del sistema sobre `<dialog>` nativo: el navegador atrapa el foco, cierra con Esc y lo
 * devuelve al disparador; el fondo neutro-800 al 50 % lo pinta `::backdrop` (globals.css).
 * Acciones abajo a la derecha; solo para confirmar acciones con consecuencias.
 */
export function Modal({
  abierto,
  titulo,
  children,
  acciones,
  onCerrar,
}: {
  abierto: boolean;
  titulo: string;
  children: ReactNode;
  acciones: ReactNode;
  onCerrar: () => void;
}) {
  const dialogo = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = dialogo.current;
    if (!d) return;
    if (abierto && !d.open) d.showModal();
    if (!abierto && d.open) d.close();
  }, [abierto]);

  return (
    <dialog
      ref={dialogo}
      className="ev-modal"
      aria-labelledby="modal-titulo"
      // Esc: el navegador lo cierra; se sincroniza el estado.
      onClose={onCerrar}
    >
      <h2 className="ev-modal__titulo" id="modal-titulo">
        {titulo}
      </h2>
      <div className="ev-modal__texto">{children}</div>
      <div className="ev-modal__acciones">{acciones}</div>
      <button type="button" className="ev-modal__cerrar" aria-label="Cerrar" onClick={onCerrar}>
        <Icono nombre="x" className="" />
      </button>
    </dialog>
  );
}
