/**
 * Sustituir a quien ocupa un puesto — VT-M01-RF-009 (P0), VT-US-0014.
 *
 * Va en su propio componente y no dentro de la pantalla de membresías porque el
 * acto es otro: **revocar deja el puesto vacío y sustituir no lo deja nunca**.
 * Mezclarlos en el mismo formulario invita a pulsar el equivocado.
 *
 * Dos cosas que la pantalla dice y el servidor impone, y que aquí se repiten a
 * propósito para que nadie se entere después:
 *  · el motivo es obligatorio y queda escrito en el registro;
 *  · quien sale pierde el acceso en el acto, no al cerrar sesión.
 *
 * Lo que este componente NO hace es decidir: el servidor comprueba que el
 * sucesor exista, que no sea la misma persona, y que las dos membresías sean del
 * mismo puesto —eso último con dos claves foráneas compuestas, así que no
 * depende de que nadie se acuerde—. Aquí sólo se pide bien y se enseña el error
 * tal cual llega, que ya viene escrito para una persona.
 */

'use client';

import { useEffect, useState } from 'react';
import { ListaCortada } from './ListaCortada';
import {
  Button,
  Input,
  Textarea,
  Dialog,
  DialogClose,
  DialogHeader,
  DialogTitle,
  DialogContent,
  DialogFooter,
} from '@vt/ui';
import {
  replaceMembership,
  searchPersons, TOPE_DE_PERSONAS,
  type AdminMembership,
  type PersonOption,
} from '@/services/memberships';
import { getRoleLabel } from '@/services/roles';
import { FalloDeCarga } from './FalloDeCarga';
import styles from './SubstituteMembership.module.css';

const TITULO_ID = 'sustituir-membresia-titulo';

export function SubstituteMembership({
  membership,
  onDone,
  onCancel,
}: {
  membership: AdminMembership;
  onDone: (mensaje: string) => void;
  onCancel: () => void;
}) {
  const [busqueda, setBusqueda] = useState('');
  const [personas, setPersonas] = useState<PersonOption[]>([]);
  /** Cuántas casan en total. `null` es «no lo sé», y no es cero. */
  const [totalPersonas, setTotalPersonas] = useState<number | null>(null);
  /**
   * La búsqueda falló. Antes el fallo dejaba la lista vacía y no decía nada:
   * quien buscaba a la sustituta concluía que esa persona no existía (#310).
   */
  const [busquedaFallida, setBusquedaFallida] = useState(false);
  const [sucesora, setSucesora] = useState<PersonOption | null>(null);
  const [motivo, setMotivo] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const texto = busqueda.trim();
    setBusquedaFallida(false);
    if (texto.length < 2) {
      setPersonas([]);
      return;
    }
    let vigente = true;
    const t = setTimeout(async () => {
      try {
        const r = await searchPersons(texto);
        if (vigente) {
          setPersonas(r.personas);
          setTotalPersonas(r.total);
        }
      } catch {
        if (!vigente) return;
        setPersonas([]);
        setBusquedaFallida(true);
      }
    }, 250);
    return () => {
      vigente = false;
      clearTimeout(t);
    };
  }, [busqueda]);

  async function confirmar() {
    if (!sucesora || !motivo.trim()) return;
    setGuardando(true);
    try {
      await replaceMembership(membership.membershipId, {
        successorIdentityId: sucesora.vtIdentityId,
        reason: motivo.trim(),
      });
      onDone(
        `${sucesora.fullName} ocupa el puesto de ${getRoleLabel(membership.role)}. ` +
          `${membership.fullName} ya no tiene acceso.`,
      );
    } catch (err) {
      // El mensaje del servidor ya está escrito para una persona: dice si el
      // sucesor no existe, si es la misma, o qué permisos hay que revisar antes.
      setError(err instanceof Error ? err.message : 'No se pudo sustituir.');
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Dialog open onClose={onCancel} titleId={TITULO_ID}>
      <DialogHeader>
        <DialogTitle id={TITULO_ID}>Sustituir a {membership.fullName}</DialogTitle>
        <DialogClose onClick={onCancel} aria-label="Cerrar" />
      </DialogHeader>

      <DialogContent>
        <p>
          Quien entre ocupará el mismo puesto —{getRoleLabel(membership.role)}— en
          esta organización. <strong>{membership.fullName} perderá el acceso en el
          acto</strong>, y lo que ya hizo seguirá figurando a su nombre.
        </p>

        {error && (
          /* `--vt-sem-text-danger` no existe en `tokens.css`, así que esto caía
             SIEMPRE en el literal de reserva: un rojo escrito a mano en el JSX,
             fuera del sistema y sin comprobar en `check:contrast`. El token de
             verdad se llama `--vt-sem-fb-danger-text`. Y vive en la hoja, no en
             un `style`: ahí `check-tokens-existen` sí lo lee. */

          <p role="alert" className={styles.error}>
            {error}
          </p>
        )}

        <Input
          id="sustituta-busqueda"
          label="¿Quién sucede?"
          value={busqueda}
          onChange={(e) => {
            setBusqueda(e.target.value);
            setSucesora(null);
          }}
          aria-describedby="sustituta-busqueda-ayuda"
        />
        <p id="sustituta-busqueda-ayuda">Escribe al menos dos letras del nombre.</p>

        {busquedaFallida && !sucesora && (
          <FalloDeCarga
            tono="nota"
            que="No se pudo buscar personas."
            detalle="No significa que no exista: cambia el texto de la búsqueda para volver a intentarlo."
          />
        )}

        {personas.length > 0 && !sucesora && (
          <>
            <ul role="listbox" aria-label="Personas encontradas">
              {personas.map((p) => (
                <li key={p.vtIdentityId}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={false}
                    onClick={() => {
                      setSucesora(p);
                      setBusqueda(p.fullName);
                    }}
                  >
                    {p.fullName}
                  </button>
                </li>
              ))}
            </ul>
            <ListaCortada
              mostradas={personas.length}
              total={totalPersonas}
              tope={TOPE_DE_PERSONAS}
              sugerencia="Escribe más letras del nombre para acotar."
            />
          </>
        )}

        <Textarea
          id="sustituta-motivo"
          label="Motivo del traspaso"
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          helpText="Obligatorio: queda escrito en el registro de la organización."
          required
        />
      </DialogContent>

      <DialogFooter>
        <Button variant="tertiary" onClick={onCancel}>
          Cancelar
        </Button>
        <Button
          variant="primary"
          onClick={confirmar}
          loading={guardando}
          disabled={!sucesora || !motivo.trim() || guardando}
          aria-label={
            sucesora
              ? `Confirmar: ${sucesora.fullName} sustituye a ${membership.fullName}`
              : 'Elige quién sucede'
          }
        >
          {guardando ? 'Traspasando…' : 'Sustituir'}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
