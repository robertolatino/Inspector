import { NextResponse } from 'next/server';
import { cerrarSesionPlataforma } from '@/lib/publisher/api/auth';
import { borrarSesion, leerSesion } from '@/lib/session';

/**
 * Cierra la sesión de Inspector y, de paso, la de la plataforma: como solo se
 * permite una por cuenta, así el usuario puede volver a entrar al backoffice
 * sin el aviso de "sesión activa".
 */
export async function POST() {
  const sesion = await leerSesion();
  if (sesion) await cerrarSesionPlataforma(sesion.plataforma, sesion.token);
  await borrarSesion();
  return NextResponse.json({ ok: true });
}
