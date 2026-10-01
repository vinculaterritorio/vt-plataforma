/**
 * RF-013 «Diferenciar roles de beneficiario, asesor, operador y financiador» —
 * con quién se está postulando.
 *
 * ─── Por qué existe ─────────────────────────────────────────────────────────
 *
 * `POST /funding/applications/:id/parties` llevaba tiempo escribiendo en la
 * base y el `GET` se añadió hoy; lo que seguía sin existir era dónde mirarlo.
 * El requisito no dice «guardar los roles», dice DIFERENCIARLOS: cuatro nombres
 * de organización sin decir cuál pone el dinero y cuál sólo asesora no
 * satisfacen nada, por muy correcta que sea la tabla.
 *
 * ─── Las dos decisiones que no son evidentes ────────────────────────────────
 *
 * 1. LA CLAVE SON TRES CAMPOS, no dos. `funding_application_party` tiene
 *    PRIMARY KEY (application_id, organization_id, role): la misma universidad
 *    puede asesorar y financiar a la vez. Por eso cada fila es una PAREJA
 *    (organización, papel) y «Quitar» manda también el papel; sin él se
 *    borrarían los dos de golpe.
 *
 * 2. UNA PAREJA QUE YA EXISTE NO SE OFRECE. El servicio inserta con
 *    `ON CONFLICT DO NOTHING`: repetirla responde 201 y **no escribe nada**.
 *    Una pantalla que dijese «parte añadida» estaría anunciando algo que no
 *    ocurrió, y quien lo lea contará con un financiador que no está.
 *
 * El nombre de la organización puede venir nulo —`listarPartes` usa LEFT JOIN a
 * propósito, para que la parte no desaparezca si su organización no es visible—
 * y eso se dice, no se pinta como «null».
 */

'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, RequiredLegend, Select } from '@vt/ui';
import {
  listParties,
  addParty,
  removeParty,
  partyRoleLabel,
  PARTY_ROLES,
  type FundingParty,
} from '@/services/funding';
import { listOrganizationDirectory, type OrganizationOption } from '@/services/organizations';
import { Cargando } from './Cargando';
import { FalloDeCarga, detalleDelFallo } from './FalloDeCarga';
import styles from './NeedsList.module.css';
import propio from './ChallengeMatching.module.css';
import mio from './ProjectFunding.module.css';

const OPCIONES_DE_PAPEL = PARTY_ROLES.map((r) => ({ value: r, label: partyRoleLabel(r) }));

export function FundingParties({ applicationId }: { applicationId: string }) {
  const [partes, setPartes] = useState<FundingParty[]>([]);
  /**
   * El directorio para ELEGIR contraparte. `null` = no se pudo leer (#310): con
   * `[]` el desplegable salía con una sola opción —«Elige la organización»— y
   * nada decía por qué no había ninguna que elegir.
   */
  const [organizaciones, setOrganizaciones] = useState<OrganizationOption[] | null>([]);
  /** La carga de las partes falló: ni lista ni «todavía no se ha declarado». */
  const [fallo, setFallo] = useState<{ detalle: string | null } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [abierto, setAbierto] = useState(false);
  const [organizacion, setOrganizacion] = useState('');
  const [papel, setPapel] = useState<string>(PARTY_ROLES[0]);

  const recargar = useCallback(async () => {
    setPartes(await listParties(applicationId));
  }, [applicationId]);

  const cargar = useCallback(async () => {
    try {
      setLoading(true);
      await recargar();
      setError(null);
      setFallo(null);
    } catch (err) {
      setFallo({ detalle: detalleDelFallo(err) });
    } finally {
      setLoading(false);
    }
    // El directorio sólo sirve para ELEGIR una contraparte, y va APARTE: si
    // falla, lo que ya está declarado se sigue viendo —perder el alta es menos
    // que perder la lista—. El fallo se recuerda (`null`), no se disfraza de
    // vacío.
    try {
      setOrganizaciones(await listOrganizationDirectory());
    } catch {
      setOrganizaciones(null);
    }
  }, [recargar]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const accion = async (fn: () => Promise<unknown>) => {
    setError(null);
    setGuardando(true);
    try {
      await fn();
      await recargar();
    } catch (err) {
      // El API explica la regla —qué papeles valen, qué organización no existe—
      // mejor de lo que puede hacerlo esta pantalla.
      setError(err instanceof Error ? err.message : 'No se pudo guardar.');
    } finally {
      setGuardando(false);
    }
  };

  /** La pareja elegida, tal como la ve la clave primaria de 0018. */
  const yaConsta = useMemo(
    () => partes.some((p) => p.organizationId === organizacion && p.role === papel),
    [partes, organizacion, papel],
  );

  const nombreElegido =
    (organizaciones ?? []).find((o) => o.id === organizacion)?.legalName ??
    'Esa organización';

  if (loading) return <Cargando variante="linea">Cargando quién participa…</Cargando>;

  if (fallo) {
    return (
      <div className={mio.checklist}>
        <p className={mio.subtitulo}>Con quién se postula</p>
        <FalloDeCarga
          que="No se pudo cargar con quién se postula."
          detalle={fallo.detalle}
          onReintentar={() => void cargar()}
        />
      </div>
    );
  }

  return (
    <div className={mio.checklist}>
      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}

      <p className={mio.subtitulo}>Con quién se postula</p>

      {partes.length === 0 ? (
        <p className={propio.meta}>
          Todavía no se ha declarado con quién se postula. Sin eso no consta quién
          recibe el dinero, quién asesora, quién ejecuta y quién financia.
        </p>
      ) : (
        <ul className={mio.itemLista}>
          {partes.map((p) => (
            <li
              key={`${p.organizationId}-${p.role}`}
              className={mio.item}
              data-testid={`parte-${p.organizationId}-${p.role}`}
            >
              <span className={propio.texto}>
                <span className={propio.titulo}>
                  {p.organizationName ?? 'Una organización que no se puede ver desde aquí'}
                </span>
                {/* El papel, siempre y traducido: es LO que pide el requisito. */}
                <span className={propio.meta}>{partyRoleLabel(p.role)}</span>
              </span>
              <Button
                type="button"
                variant="tertiary"
                disabled={guardando}
                onClick={() =>
                  void accion(() => removeParty(applicationId, p.organizationId, p.role))
                }
              >
                Quitar
              </Button>
            </li>
          ))}
        </ul>
      )}

      {organizaciones === null ? (
        <FalloDeCarga
          tono="nota"
          que="No se pudo cargar el directorio de organizaciones, así que ahora no se puede sumar una parte."
          onReintentar={() => void cargar()}
        />
      ) : abierto ? (
        <form
          className={propio.formulario}
          onSubmit={(e) => {
            e.preventDefault();
            void accion(async () => {
              await addParty(applicationId, organizacion, papel);
              setAbierto(false);
              setOrganizacion('');
              setPapel(PARTY_ROLES[0]);
            });
          }}
        >
          <RequiredLegend />
          <Select
            id={`parte-organizacion-${applicationId}`}
            label="Organización"
            value={organizacion}
            onChange={(e) => setOrganizacion(e.target.value)}
            required
            options={[
              { value: '', label: 'Elige la organización' },
              ...organizaciones.map((o) => ({ value: o.id, label: o.legalName })),
            ]}
          />
          <Select
            id={`parte-papel-${applicationId}`}
            label="Papel en esta postulación"
            value={papel}
            onChange={(e) => setPapel(e.target.value)}
            options={OPCIONES_DE_PAPEL}
          />
          {yaConsta && (
            <p className={propio.meta}>
              {nombreElegido} ya consta como {partyRoleLabel(papel)} en esta
              postulación. Puede tener otro papel además de ése, pero no dos veces
              el mismo.
            </p>
          )}
          <div className={propio.acciones}>
            <Button type="submit" disabled={guardando || !organizacion || yaConsta}>
              Sumar a la postulación
            </Button>
            <Button type="button" variant="secondary" onClick={() => setAbierto(false)}>
              Cancelar
            </Button>
          </div>
        </form>
      ) : (
        <div className={propio.acciones}>
          <Button
            type="button"
            variant="tertiary"
            onClick={() => {
              setAbierto(true);
              setOrganizacion('');
              setPapel(PARTY_ROLES[0]);
            }}
          >
            Sumar parte
          </Button>
        </div>
      )}
    </div>
  );
}
