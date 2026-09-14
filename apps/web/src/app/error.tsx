/**
 * Lo que se ve cuando una ruta revienta. No existía: esta es la primera.
 *
 * Next exige que sea cliente y que reciba `{ error, reset }`. Lo importante es
 * lo que NO se hace con `error`: no se pinta. Ni el mensaje, ni el `digest`, ni
 * la traza. CLAUDE.md lo prohíbe y, además, el mensaje de una excepción de
 * servidor suele traer el nombre del servicio, la consulta o el valor que la
 * rompió —a veces datos de otra organización—.
 *
 * Sí se registra en la consola del navegador, que es donde puede mirarlo quien
 * depura y no lo ve quien usa el producto.
 */
'use client';

import { useEffect } from 'react';
import { Button } from '@vt/ui';
import { ErrorAccionable } from '@/components/ErrorAccionable';
import { EnlaceAccion } from '@/components/EnlaceAccion';

export default function ErrorDeRuta({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // A la consola, no a la pantalla.
    console.error('Error de ruta:', error.message, error.digest ?? '');
  }, [error]);

  return (
    <ErrorAccionable
      titulo="No pudimos cargar esta pantalla"
      tranquilizador="Lo que hubieras guardado sigue guardado: esto falló al mostrar, no al escribir."
      quePaso="La pantalla pidió datos al servidor y la respuesta no llegó o no se pudo leer. Puede ser la conexión o un problema puntual del servicio."
      queHacer="Vuelve a intentarlo. Si sigue igual, entra a «Mi trabajo» y prueba desde ahí; tu sesión no se ha cerrado."
      acciones={
        <>
          <Button variant="primary" onClick={reset}>
            Reintentar
          </Button>
          <EnlaceAccion href="/mi-trabajo" variante="secundario">
            Ir a Mi trabajo
          </EnlaceAccion>
        </>
      }
    />
  );
}
