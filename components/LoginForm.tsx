'use client';

import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { PLATAFORMAS_LISTA } from '@/lib/plataformas';
import type { PlataformaId } from '@/lib/types';
import { AvisoError } from './ui/Aviso';
import { Boton } from './ui/Boton';
import { CampoTexto } from './ui/Campo';
import { Modal } from './ui/Modal';
import { Segmentado } from './ui/Segmentado';

const OPCIONES_PLATAFORMA = PLATAFORMAS_LISTA.map((p) => ({ valor: p.id, texto: p.nombre }));

/**
 * Formulario de acceso. El servidor comprueba las credenciales contra el
 * publisher antes de abrir sesión; la contraseña solo viaja en esa petición y
 * el servidor no la guarda.
 */
export function LoginForm() {
  const router = useRouter();
  const [plataforma, setPlataforma] = useState<PlataformaId>('EPD');
  const [usuario, setUsuario] = useState('');
  const [contrasena, setContrasena] = useState('');
  const [error, setError] = useState('');
  const [entrando, setEntrando] = useState(false);
  // El backoffice solo permite una sesión por cuenta: si ya hay una abierta,
  // se pregunta antes de cerrarla (igual que hace el propio backoffice).
  const [sesionActiva, setSesionActiva] = useState(false);

  const acceder = async (forzar = false) => {
    setEntrando(true);
    setError('');
    setSesionActiva(false);

    try {
      const respuesta = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ usuario, contrasena, plataforma, forzar }),
      });

      if (!respuesta.ok) {
        const datos = await respuesta.json().catch(() => null);
        if (respuesta.status === 409 && datos?.codigo === 'SESION_ACTIVA') {
          setSesionActiva(true);
          return;
        }
        setError(datos?.error ?? 'No se pudo iniciar sesión.');
        return;
      }

      // La página es un Server Component: al refrescar lee la cookie y pinta el panel.
      router.refresh();
    } catch {
      setError('Error de conexión con el servidor.');
    } finally {
      setEntrando(false);
    }
  };

  const puedeEnviar = usuario.trim() !== '' && contrasena !== '' && !entrando;

  return (
    <main className="ev-fondo-neutro flex min-h-screen items-center justify-center bg-neutro-100 px-4 py-10">
      <form
        className="ev-tarjeta ev-tarjeta--blanca ev-tarjeta--amplia w-full max-w-[560px]"
        onSubmit={(e) => {
          e.preventDefault();
          if (puedeEnviar) acceder();
        }}
      >
        <span className="ev-logo">
          <Image src="/marca/Edelvives_naranja.png" alt="Edelvives" width={157} height={20} unoptimized priority />
        </span>

        <h1 className="ev-titular-seccion mt-8">Inspector</h1>
        <p className="mt-4 text-neutro-500">Entra con tus credenciales del backoffice.</p>

        <div className="mt-8 flex flex-col gap-6">
          <AvisoError mensaje={error} />

          <Segmentado
            id="plataforma"
            etiqueta="Plataforma"
            opciones={OPCIONES_PLATAFORMA}
            valor={plataforma}
            onChange={setPlataforma}
            disabled={entrando}
          />

          <CampoTexto
            id="usuario"
            label="Usuario"
            type="email"
            autoComplete="username"
            placeholder="correo@edelvives.es"
            value={usuario}
            onChange={(e) => setUsuario(e.target.value)}
            disabled={entrando}
          />

          <CampoTexto
            id="contrasena"
            label="Contraseña"
            type="password"
            autoComplete="current-password"
            value={contrasena}
            onChange={(e) => setContrasena(e.target.value)}
            disabled={entrando}
          />
        </div>

        <div className="ev-form__acciones">
          <Boton type="submit" variante="primario" className="ml-auto" disabled={!puedeEnviar}>
            {entrando ? 'Comprobando credenciales…' : 'Iniciar sesión'}
          </Boton>
        </div>
      </form>

      <Modal
        abierto={sesionActiva}
        titulo="Ya tienes una sesión abierta con esta cuenta"
        onCerrar={() => setSesionActiva(false)}
        acciones={
          <>
            <Boton onClick={() => setSesionActiva(false)}>Cancelar</Boton>
            <Boton variante="primario" onClick={() => acceder(true)}>
              Cerrar la otra sesión y entrar
            </Boton>
          </>
        }
      >
        <p>
          Por ejemplo, en el backoffice. Solo se permite una a la vez: si continúas, esa otra sesión se cerrará. Al
          salir de Inspector podrás volver a entrar en el backoffice.
        </p>
      </Modal>
    </main>
  );
}
