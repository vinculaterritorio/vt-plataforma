/**
 * AvisoDeIngreso — lo que el ingreso no pudo hacer, dicho a la persona (#253).
 *
 * El callback del API (`auth.controller.ts`) no bloquea la entrada por un paso
 * secundario —aplicar una invitación pendiente—, pero ya no se calla: cuando
 * ese paso falla, redirige al destino con `?aviso=<CÓDIGO>`. Aquí se traduce.
 * Desde #267 también avisa del permiso de plataforma, y puede haber varios.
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
  // QA de #253 (H1): cuando ni siquiera se pudo leer si había invitaciones, no
  // se afirma que la hubiera. Quien no tenía ninguna no debe leer que «no se aplicó».
  VT_INVITATION_UNCHECKED: {
    titulo: 'No pudimos comprobar tus invitaciones',
    mensaje:
      'Entraste, pero no pudimos comprobar si tenías invitaciones pendientes a una organización. Cierra sesión y vuelve a entrar para reintentarlo; si se repite, avisa a quien administra la plataforma.',
  },
  // #267: el permiso de administración de la plataforma (no es una membresía).
  VT_PLATFORM_GRANT_NOT_APPLIED: {
    titulo: 'No pudimos activar tu permiso de administración de la plataforma',
    mensaje:
      'Entraste, pero el permiso de administración de la plataforma que tenías pendiente no se aplicó, así que no verás esas opciones. Cierra sesión y vuelve a entrar para reintentarlo; si se repite, avisa a quien te lo otorgó.',
  },
  VT_PLATFORM_GRANT_UNCHECKED: {
    titulo: 'No pudimos comprobar tu permiso de administración de la plataforma',
    mensaje:
      'Entraste, pero no pudimos comprobar si tenías pendiente un permiso de administración de la plataforma. Cierra sesión y vuelve a entrar para reintentarlo; si se repite, avisa a quien administra la plataforma.',
  },
};

export function AvisoDeIngreso() {
  const [codigos, setCodigos] = useState<string[]>([]);

  useEffect(() => {
    const url = new URL(window.location.href);
    // Puede venir más de uno (#267: la invitación y el permiso de plataforma
    // pueden fallar en el mismo ingreso). `has` y no el valor: un `?aviso=`
    // vacío también se quita de la URL (QA de #253).
    if (!url.searchParams.has('aviso')) return;
    const recibidos = url.searchParams.getAll('aviso');
    url.searchParams.delete('aviso');
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
    const conocidos = recibidos.filter((c) => Object.prototype.hasOwnProperty.call(AVISOS, c));
    setCodigos([...new Set(conocidos)]);
  }, []);

  if (codigos.length === 0) return null;

  return (
    <>
      {codigos.map((codigo) => {
        const aviso = AVISOS[codigo]!;
        return (
          /*
           * `headingLevel="none"` (N5 del CONTRA de #337): este aviso va ANTES
           * del `<h1>` de la página. Con un `h2` quedaba un encabezado por
           * delante del título de la pantalla, colgando de nada. Su título se
           * pinta igual, como párrafo, y el aviso se anuncia entero por su
           * `role`. Es la misma regla que `AvisoDeUltimoContexto`.
           */
          <Alert
            key={codigo}
            variant="warning"
            role="alert"
            headingLevel="none"
            title={aviso.titulo}
            description={aviso.mensaje}
            dismissible
          />
        );
      })}
    </>
  );
}
