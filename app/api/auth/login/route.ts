import { NextResponse } from 'next/server';
import { esPlataformaId } from '@/lib/plataformas';
import { iniciarSesion } from '@/lib/publisher/api/auth';
import { CredencialesInvalidasError, SesionActivaError } from '@/lib/publisher/errores';
import { guardarSesion, SesionDemasiadoGrandeError } from '@/lib/session';

export const maxDuration = 60;

/**
 * Valida las credenciales contra la API del publisher y sella la sesión.
 *
 * La contraseña se usa una vez, aquí; lo que se guarda es el token que
 * devuelve la plataforma.
 *
 * Si la cuenta ya tiene una sesión abierta (el backoffice solo permite una),
 * se responde 409 con `codigo: 'SESION_ACTIVA'` y el formulario pregunta si
 * se quiere continuar; en ese caso repite la petición con `forzar: true`, que
 * cierra la otra sesión.
 */
export async function POST(request: Request) {
  const cuerpo = await request.json().catch(() => null);
  const { usuario, contrasena, plataforma, forzar } = cuerpo ?? {};

  if (typeof usuario !== 'string' || !usuario.trim() || typeof contrasena !== 'string' || !contrasena) {
    return NextResponse.json({ error: 'Falta el usuario o la contraseña.' }, { status: 400 });
  }
  if (!esPlataformaId(plataforma)) {
    return NextResponse.json({ error: 'Plataforma no válida.' }, { status: 400 });
  }

  try {
    const email = usuario.trim();
    const { token, expira } = await iniciarSesion(plataforma, email, contrasena, forzar === true);
    await guardarSesion({ usuario: email, plataforma, token, expira });
    return NextResponse.json({ usuario: email, plataforma });
  } catch (e) {
    if (e instanceof SesionActivaError) {
      return NextResponse.json({ error: e.message, codigo: 'SESION_ACTIVA' }, { status: 409 });
    }
    if (e instanceof CredencialesInvalidasError) {
      return NextResponse.json({ error: e.message }, { status: 401 });
    }
    if (e instanceof SesionDemasiadoGrandeError) {
      return NextResponse.json({ error: e.message }, { status: 413 });
    }
    // Fallo de la plataforma o de red, no del usuario.
    console.error('[login]', e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'No se pudo iniciar sesión.' },
      { status: 502 },
    );
  }
}
