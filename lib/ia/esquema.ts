import { z } from 'zod';
import { CATEGORIAS_IA, GRAVEDADES_IA, UBICACIONES_IA } from '../types.ts';

/**
 * Forma de la respuesta de la IA. Se le exige con salida estructurada
 * (`output_config.format`), así que llega como JSON válido con este esquema;
 * aun así se valida al recibirla (ver `claude.ts`).
 */

function claves<T extends Record<string, string>>(o: T): [keyof T & string, ...(keyof T & string)[]] {
  return Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];
}

export const esquemaRevision = z.object({
  hallazgos: z.array(
    z.object({
      actividad: z.string().describe('El id de la actividad, tal como aparece en <actividad id="...">'),
      ubicacion: z.enum(claves(UBICACIONES_IA)),
      categoria: z.enum(claves(CATEGORIAS_IA)),
      gravedad: z.enum(claves(GRAVEDADES_IA)),
      fragmento: z.string(),
      motivo: z.string(),
      sugerencia: z.string(),
    }),
  ),
});

export type RespuestaRevision = z.infer<typeof esquemaRevision>;
