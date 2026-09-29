/**
 * AvisoDeIngreso — lo que el ingreso no pudo hacer, dicho a la persona (#253).
 *
 * El callback del API (`auth.controller.ts`) no bloquea la entrada por un paso
 * secundario —aplicar una invitación pendiente—, pero ya no se calla: cuando
 * ese paso falla, redirige al destino con `?aviso=<CÓDIGO>`. Aquí se traduce.
 *
 * Sólo se pintan códigos de esta lista, con texto fijo: el parámetro viene en
 * la URL, que cualquiera puede escribir, así que nunca se refleja lo que traiga.
 * Un código desconocido no pinta nada.
 *
 * Tras leerlo se quita de la URL: recargar o copiar el enlace no debe volver a
 * decir que algo falló cuando ya no es cierto.
 *
 * Úsalo cuando: el servidor avisa de algo del ingreso que la persona debe saber.
 * No lo uses para: errores de acceso (van a /login con `reason=`, ADR-070).
 */

'use client';

import { useEffect, useState } from 'react';
import { Alert } from '@vt/ui';

export const AVISOS: Record<string, { titulo: string; mensaje: string }> = {
  VT_INVITATION_NOT_APPLIED: {
    titulo: 'No pudimos agregar tu membresía de la invitación',
    mensaje:
      'Entraste, pero la invitación que tenías pendiente no se aplicó, así que puede que no veas esa organización. Cierra sesión y vuelve a entrar para reintentarlo; si se repite, avisa a quien te invitó.',
  },
};

export function AvisoDeIngreso() {
  const [codigo, setCodigo] = useState<string | null>(null);

  useEffect(() => {
    const url = new URL(window.location.href);
    const aviso = url.searchParams.get('aviso');
    if (!aviso) return;
    url.searchParams.delete('aviso');
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
    if (Object.prototype.hasOwnProperty.call(AVISOS, aviso)) setCodigo(aviso);
  }, []);

  const aviso = codigo ? AVISOS[codigo] : undefined;
  if (!aviso) return null;

  return (
    <Alert
      variant="warning"
      role="alert"
      headingLevel={2}
      title={aviso.titulo}
      description={aviso.mensaje}
      dismissible
    />
  );
}
