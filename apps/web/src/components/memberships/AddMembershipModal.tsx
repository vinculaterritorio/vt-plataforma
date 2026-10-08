/**
 * AddMembershipModal — R-2 Modal para crear nueva membresía
 * Incluye búsqueda de personas y selección de rol
 */

'use client';

import { useEffect, useRef, useState } from 'react';
import { ListaCortada } from '../ListaCortada';
import { Dialog, Input, Select, Button } from '@vt/ui';
import { createMembership, searchPersons, TOPE_DE_PERSONAS, type PersonOption } from '@/services/memberships';
import styles from './AddMembershipModal.module.css';
import { rolesQueSePuedenDar, SIN_ROLES_QUE_DAR } from '@/services/roles';
import { mensajeDeErrorDeMembresia } from '@/services/errores-membresia';

interface AddMembershipModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  onError: (error: string) => void;
  /**
   * Tipo de la organización en la que se da la membresía, tal como lo manda el
   * servidor en el contexto activo (#333). De él sale el rol que se ofrece. Sin
   * él —un API anterior— no se ofrece ninguno y el diálogo lo dice.
   */
  organizationKind?: string | null | undefined;
}

/*
 * Las opciones salen del ÚNICO mapa de roles, no de una lista propia.
 *
 * Aquí había una copia con las etiquetas en Title Case —«Gestor Institucional»—
 * mientras `services/roles.ts`, que se declara a sí mismo «único mapa permitido
 * (T-02)», las tiene en mayúscula inicial como `data/roles.md`. Ya habían
 * divergido: el mismo rol se leía distinto según la pantalla, y esta es
 * precisamente la que CREA la membresía.
 *
 * La autoridad de qué roles existen no es ninguna de las dos listas: es el CHECK
 * de `membership.role` en la migración 0001, que admite exactamente esos tres
 * identificadores. El cliente sólo traduce id → etiqueta para enseñarlos; el
 * valor que viaja es siempre el `snake_case`.
 */
// (Desde #333 las opciones no son «todo el catálogo»: son los roles que se
// pueden DAR en el tipo de esta organización —`rolesQueSePuedenDar`—, que salen
// del mismo mapa. Ofrecer los tres era ofrecer dos que el servidor rechaza.)

export function AddMembershipModal({
  open,
  onClose,
  onSuccess,
  onError,
  organizationKind,
}: AddMembershipModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [searchInput, setSearchInput] = useState('');
  const [selectedPersonId, setSelectedPersonId] = useState('');
  const [selectedPersonName, setSelectedPersonName] = useState('');
  const [selectedRole, setSelectedRole] = useState('');
  const rolesParaDar = rolesQueSePuedenDar(organizationKind);
  // Lo elegido vale sólo si se puede dar aquí; si no, el que corresponde al tipo.
  const rolElegido = rolesParaDar.some((r) => r.value === selectedRole)
    ? selectedRole
    : (rolesParaDar[0]?.value ?? '');
  const [persons, setPersons] = useState<PersonOption[]>([]);
  /** Cuántas casan en total. `null` es «no lo sé», y no es cero. */
  const [totalPersonas, setTotalPersonas] = useState<number | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showPersonsList, setShowPersonsList] = useState(false);

  const titleId = 'add-membership-title';
  const descId = 'add-membership-desc';

  // Buscar personas cuando el input cambia
  useEffect(() => {
    if (searchInput.length < 2) {
      setPersons([]);
      setShowPersonsList(false);
      setSelectedPersonId('');
      setSelectedPersonName('');
      return;
    }

    const timer = setTimeout(async () => {
      setSearchLoading(true);
      setSearchError(null);
      try {
        const { personas, total } = await searchPersons(searchInput);
        setPersons(personas);
        setTotalPersonas(total);
        setShowPersonsList(true);
      } catch (err) {
        setSearchError(
          err instanceof Error ? err.message : 'Error buscando personas',
        );
        setPersons([]);
      } finally {
        setSearchLoading(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [searchInput]);

  const handleSelectPerson = (person: PersonOption) => {
    setSelectedPersonId(person.vtIdentityId);
    setSelectedPersonName(person.fullName);
    setSearchInput(person.fullName);
    setShowPersonsList(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // Una membresía a la vez: el envío puede llegar sin pasar por el botón (#338).
    if (submitting) return;

    if (!selectedPersonId) {
      setSearchError('Selecciona una persona de la lista');
      return;
    }

    if (!rolElegido) {
      setSearchError(SIN_ROLES_QUE_DAR);
      return;
    }

    setSubmitting(true);
    setSearchError(null);

    try {
      await createMembership(selectedPersonId, rolElegido);
      setSearchInput('');
      setSelectedPersonId('');
      setSelectedPersonName('');
      setSelectedRole('');
      setPersons([]);
      onSuccess();
      onClose();
    } catch (err) {
      // Qué pasó y qué hacer, nunca el «Error interno del servidor.» a secas (#255).
      const msg = mensajeDeErrorDeMembresia(err, 'otorgar');
      setSearchError(msg);
      onError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = () => {
    setSearchInput('');
    setSelectedPersonId('');
    setSelectedPersonName('');
    setSelectedRole('gestor_institucional');
    setPersons([]);
    setSearchError(null);
    setShowPersonsList(false);
    onClose();
  };

  return (
    <Dialog
      ref={dialogRef}
      open={open}
      onClose={handleClose}
      titleId={titleId}
      descriptionId={descId}
      size="default"
    >
      <div className={styles.header}>
        <h2 id={titleId} className={styles.title}>
          Agregar membresía
        </h2>
      </div>

      <form onSubmit={handleSubmit} className={styles.form}>
        <div className={styles.group}>
          <label htmlFor="person-search" className={styles.label}>
            Buscar persona
          </label>
          <div className={styles.searchContainer}>
            <Input
              id="person-search"
              type="text"
              placeholder="Escribe al menos 2 caracteres"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              aria-autocomplete="list"
              aria-controls="persons-list"
              aria-expanded={showPersonsList && persons.length > 0}
              disabled={submitting}
            />
            {searchLoading && (
              <div className={styles.searching}>Buscando…</div>
            )}
          </div>

          {searchError && (
            <div className={styles.error} role="alert">
              {searchError}
            </div>
          )}

          {showPersonsList && persons.length > 0 && (
            <>
              <ul
                id="persons-list"
                className={styles.personsList}
                role="listbox"
              >
                {persons.map((p) => (
                  <li key={p.vtIdentityId} role="option">
                    <button
                      type="button"
                      className={styles.personItem}
                      onClick={() => handleSelectPerson(p)}
                      disabled={submitting}
                    >
                      <span className={styles.personName}>{p.fullName}</span>
                    </button>
                  </li>
                ))}
              </ul>
              <ListaCortada
                mostradas={persons.length}
                total={totalPersonas}
                tope={TOPE_DE_PERSONAS}
                sugerencia="Escribe más letras del nombre para acotar."
              />
            </>
          )}

          {showPersonsList && persons.length === 0 && searchInput.length >= 2 && !searchLoading && (
            <div className={styles.noResults}>No se encontraron personas</div>
          )}
        </div>

        {selectedPersonName && (
          <div className={styles.selected}>
            <span className={styles.selectedLabel}>Seleccionado:</span>
            <span className={styles.selectedName}>{selectedPersonName}</span>
          </div>
        )}

        <div className={styles.group}>
          <Select
            id="role-select"
            label="Rol"
            value={rolElegido}
            onChange={(e) => setSelectedRole(e.target.value)}
            options={rolesParaDar}
            disabled={submitting}
            required
          />
          {rolesParaDar.length === 0 && (
            <p role="alert" className={styles.error}>
              {SIN_ROLES_QUE_DAR}
            </p>
          )}
        </div>

        <div className={styles.actions}>
          <Button
            type="button"
            variant="secondary"
            onClick={handleClose}
            disabled={submitting}
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            disabled={!selectedPersonId || submitting}
            loading={submitting}
          >
            Crear membresía
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
