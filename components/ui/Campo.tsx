import type { InputHTMLAttributes, ReactNode, TextareaHTMLAttributes } from 'react';
import { Icono } from './Icono';

interface Comunes {
  id: string;
  label: ReactNode;
  /** Formato esperado o aclaración, siempre visible entre el label y el campo. */
  ayuda?: ReactNode;
  /** Añade «(opcional)» al label: los obligatorios no llevan asterisco. */
  opcional?: boolean;
  /** Mensaje que dice cómo corregir el dato (nunca «dato no válido»). */
  error?: string;
}

function Cabecera({ id, label, ayuda, opcional }: Omit<Comunes, 'error'>) {
  return (
    <>
      <label className="ev-campo__label" htmlFor={id}>
        {label}
        {opcional ? <span className="ev-campo__opcional"> (opcional)</span> : null}
      </label>
      {ayuda ? (
        <p className="ev-campo__ayuda" id={`${id}-ayuda`}>
          {ayuda}
        </p>
      ) : null}
    </>
  );
}

function MensajeError({ id, error }: { id: string; error?: string }) {
  if (!error) return null;
  return (
    <p className="ev-campo__error" id={`${id}-error`}>
      <Icono nombre="alert-circle" className="" />
      {error}
    </p>
  );
}

/**
 * Cifras fuera de los dashboards, según la ortotipografía del sistema: sin separador hasta cuatro
 * cifras y con espacio fino a partir de cinco («20 000»).
 */
function cifraTexto(n: number): string {
  return n < 10000 ? String(n) : String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

function describedBy(id: string, { ayuda, error }: Pick<Comunes, 'ayuda' | 'error'>, extra?: string): string | undefined {
  const ids = [ayuda ? `${id}-ayuda` : '', extra ?? '', error ? `${id}-error` : ''].filter(Boolean);
  return ids.length ? ids.join(' ') : undefined;
}

/** CampoTexto del sistema: input de 40 px con el label encima, ayuda visible y error en línea. */
export function CampoTexto({
  id,
  label,
  ayuda,
  opcional,
  error,
  className = '',
  ...input
}: Comunes & Omit<InputHTMLAttributes<HTMLInputElement>, 'id'>) {
  return (
    <div className={`ev-campo ${error ? 'ev-campo--error' : ''} ${className}`}>
      <Cabecera id={id} label={label} ayuda={ayuda} opcional={opcional} />
      <input
        className="ev-campo__input"
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, { ayuda, error })}
        {...input}
      />
      <MensajeError id={id} error={error} />
    </div>
  );
}

/** AreaTexto del sistema: texto de varias líneas, con contador si hay `maxLength`. */
export function AreaTexto({
  id,
  label,
  ayuda,
  opcional,
  error,
  className = '',
  value,
  maxLength,
  ...textarea
}: Comunes & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id' | 'value'> & { value: string }) {
  const contador = maxLength ? `${id}-contador` : undefined;
  return (
    <div className={`ev-campo max-w-none ${error ? 'ev-campo--error' : ''} ${className}`}>
      <Cabecera id={id} label={label} ayuda={ayuda} opcional={opcional} />
      <textarea
        className="ev-area__input"
        id={id}
        value={value}
        maxLength={maxLength}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, { ayuda, error }, contador)}
        {...textarea}
      />
      {maxLength ? (
        <div className="ev-area__pie">
          <span
            className={`ev-area__contador ${value.length >= maxLength * 0.93 ? 'is-limite' : ''}`}
            id={contador}
            aria-live="polite"
          >
            {cifraTexto(value.length)} / {cifraTexto(maxLength)}
          </span>
        </div>
      ) : null}
      <MensajeError id={id} error={error} />
    </div>
  );
}
