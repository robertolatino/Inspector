import { Dashboard } from '@/components/Dashboard';
import { LoginForm } from '@/components/LoginForm';
import { iaConfigurada } from '@/lib/ia/claude';
import { leerSesion } from '@/lib/session';

/**
 * Server Component: la sesión se lee y se verifica en el servidor, así que el
 * panel no llega al navegador si no hay una cookie válida.
 */
export default async function Home() {
  const sesion = await leerSesion();

  if (!sesion) return <LoginForm />;

  // Solo viaja un booleano: la clave no sale nunca del servidor.
  return <Dashboard usuario={sesion.usuario} plataforma={sesion.plataforma} iaDisponible={iaConfigurada()} />;
}
