'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Icono } from './ui/Icono';

export interface EnlaceCabecera<T extends string> {
  id: T;
  etiqueta: string;
}

/**
 * CabeceraInterna del sistema (herramientas para empleados): isotipo y nombre de producto a la
 * izquierda, enlaces y cuenta a la derecha; por debajo de 1024 px, hamburguesa y drawer blanco.
 * Las vistas no son rutas, así que los enlaces son botones con `aria-current`.
 */
export function Cabecera<T extends string>({
  enlaces,
  actual,
  onElegir,
  usuario,
  plataforma,
  onSalir,
}: {
  enlaces: EnlaceCabecera<T>[];
  actual: T;
  onElegir: (id: T) => void;
  usuario: string;
  plataforma: string;
  onSalir: () => void;
}) {
  const [drawer, setDrawer] = useState(false);
  const hamburguesa = useRef<HTMLButtonElement>(null);
  // Estable: el efecto del drawer depende de ella y no debe repetirse en cada render.
  const cerrarDrawer = useCallback(() => setDrawer(false), []);

  const elegir = (id: T) => {
    onElegir(id);
    setDrawer(false);
  };

  return (
    <>
      <header className="hi-bar fixed inset-x-0 top-0">
        <div className="hi-bar__inner">
          <div className="hi-identity">
            <Link href="/" className="hi-isotype" aria-label="Inspector, inicio">
              <Image src="/marca/Isotipo_Ev_movil.png" alt="Edelvives" width={30} height={30} unoptimized priority />
            </Link>
            <span className="hi-product">Inspector</span>
          </div>

          <nav className="hi-nav" aria-label="Navegación principal">
            {enlaces.map((e) => (
              <button
                key={e.id}
                type="button"
                className="hi-nav__link cursor-pointer"
                aria-current={e.id === actual ? 'page' : undefined}
                onClick={() => elegir(e.id)}
              >
                {e.etiqueta}
              </button>
            ))}
          </nav>

          <div className="hi-icons">
            <MenuCuenta usuario={usuario} plataforma={plataforma} onSalir={onSalir} />
            <button
              ref={hamburguesa}
              type="button"
              className="hi-icons__link hi-burger"
              aria-label="Abrir menú"
              aria-expanded={drawer}
              aria-controls="cabecera-drawer"
              onClick={() => setDrawer(true)}
            >
              <Icono nombre="menu" className="" />
            </button>
          </div>
        </div>
      </header>

      <Drawer abierto={drawer} onCerrar={cerrarDrawer} vuelta={hamburguesa}>
        <nav className="hi-drawer__l1-list" aria-label="Navegación principal">
          {enlaces.map((e) => (
            <button
              key={e.id}
              type="button"
              className="hi-drawer__l1-item"
              aria-current={e.id === actual ? 'page' : undefined}
              onClick={() => elegir(e.id)}
            >
              <span>{e.etiqueta}</span>
            </button>
          ))}
        </nav>
      </Drawer>
    </>
  );
}

/** Drawer de la cabecera: foco atrapado, Esc, scroll bloqueado y cierre al pasar a escritorio. */
function Drawer({
  abierto,
  onCerrar,
  vuelta,
  children,
}: {
  abierto: boolean;
  onCerrar: () => void;
  vuelta: RefObject<HTMLButtonElement | null>;
  children: ReactNode;
}) {
  const raiz = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!abierto) return;
    const el = raiz.current;
    const boton = vuelta.current;
    (el?.querySelector<HTMLElement>('[aria-current="page"]') ?? el?.querySelector<HTMLElement>('button'))?.focus();

    const scroll = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const teclado = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCerrar();
      if (e.key !== 'Tab' || !el) return;
      const focos = [...el.querySelectorAll<HTMLElement>('button, a[href]')];
      const primero = focos[0];
      const ultimo = focos[focos.length - 1];
      if (e.shiftKey && document.activeElement === primero) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && document.activeElement === ultimo) {
        e.preventDefault();
        primero.focus();
      }
    };
    const escritorio = window.matchMedia('(min-width: 1024px)');
    const alCambiar = () => escritorio.matches && onCerrar();

    document.addEventListener('keydown', teclado);
    escritorio.addEventListener('change', alCambiar);
    return () => {
      document.removeEventListener('keydown', teclado);
      escritorio.removeEventListener('change', alCambiar);
      document.body.style.overflow = scroll;
      boton?.focus();
    };
  }, [abierto, onCerrar, vuelta]);

  return (
    <div
      ref={raiz}
      id="cabecera-drawer"
      className={`hi-drawer ${abierto ? 'is-open' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="Menú"
    >
      <div className="hi-drawer__topbar justify-end">
        <button type="button" className="hi-icons__link hi-drawer__close" aria-label="Cerrar menú" onClick={onCerrar}>
          <Icono nombre="x" className="" />
        </button>
      </div>
      <div className="hi-drawer__panel">{children}</div>
    </div>
  );
}

/** Cuenta: quién ha iniciado sesión, en qué plataforma, y salir. Patrón «menu button». */
function MenuCuenta({ usuario, plataforma, onSalir }: { usuario: string; plataforma: string; onSalir: () => void }) {
  const [abierto, setAbierto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const disparador = useRef<HTMLButtonElement>(null);
  const salir = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!abierto) return;
    salir.current?.focus();
    const fuera = (e: PointerEvent) => {
      if (!raiz.current?.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener('pointerdown', fuera);
    return () => document.removeEventListener('pointerdown', fuera);
  }, [abierto]);

  const cerrar = () => {
    setAbierto(false);
    disparador.current?.focus();
  };

  return (
    <div className="ev-menu" ref={raiz}>
      <button
        ref={disparador}
        type="button"
        className="hi-icons__link"
        aria-label={`Cuenta: ${usuario}`}
        aria-haspopup="menu"
        aria-expanded={abierto}
        aria-controls="menu-cuenta"
        onClick={() => setAbierto((a) => !a)}
      >
        <Icono nombre="user" className="" />
      </button>
      <ul
        className="ev-menu__lista"
        id="menu-cuenta"
        role="menu"
        aria-label="Cuenta"
        hidden={!abierto}
        onKeyDown={(e) => {
          if (e.key === 'Escape') cerrar();
          if (e.key === 'Tab') setAbierto(false);
        }}
      >
        <li role="none" className="px-3 pt-2 pb-3">
          <span className="block truncate font-semibold">{usuario}</span>
          <span className="block text-sm text-neutro-500">{plataforma}</span>
        </li>
        <li role="none" className="ev-menu__separador" />
        <li role="none">
          <button ref={salir} type="button" role="menuitem" className="ev-menu__item" onClick={onSalir}>
            <Icono nombre="log-out" className="" />
            Cerrar sesión
          </button>
        </li>
      </ul>
    </div>
  );
}
