/**
 * Mantenedor de personas — habilitar / deshabilitar una cuenta, y colocar a
 * quien entró sin organización (C-16).
 *
 * ──────────────────────────────────────────────── QUÉ CAMBIÓ Y POR QUÉ
 *
 * Esta pantalla enseñaba el nombre y nada más. Con dos «Juan Pérez» en la
 * tabla no había forma de saber cuál era cuál, y la única acción posible era
 * deshabilitar a una de las dos —a ciegas—. Ahora enseña el correo con el que
 * cada una entra, que es lo que las distingue.
 *
 * El correo NO es un campo nuevo: vive en `authentication_identity.email`
 * desde la migración 0001, lo escribe el intercambio OIDC, y hasta hoy no lo
 * leía ninguna pantalla. Se muestra para reconocer a una persona; jamás para
 * autorizar, que es cosa de `vtIdentityId`.
 *
 * ─────────────────────────────────────────── EL CALLEJÓN QUE SE ABRE AQUÍ
 *
 * Alguien entra con Google, se crea su identidad, y se queda **sin
 * organización**. Eso es válido —es el rato que pasa entre registrarse y que
 * alguien la ubique— pero era un callejón sin salida: la pantalla la veía y no
 * ofrecía nada que hacer con ella. «Asignar organización» es esa salida.
 *
 * ORGANIZACIÓN NO ES ROL, y la pantalla no los mezcla: la organización dice a
 * qué entidad pertenece; el rol, qué puede hacer. Se piden los dos porque el
 * modelo los exige juntos, pero el rol lo ELIGE quien administra. No hay valor
 * por defecto a propósito: ponerlo sería inventar una política de producto que
 * nadie ha decidido (P-05 sigue abierta).
 *
 * Y no se destruye nada: una persona puede tener varias membresías, así que
 * asignar una organización SUMA. No existe «cambiar de organización» en esta
 * pantalla porque quitar una membresía es revocarla, que se hace donde se
 * revoca y deja rastro.
 */

'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  RequiredLegend,
  Select,
} from '@vt/ui';
import { useSession } from '@/contexts/SessionContext';
import { ListFilters } from '@/components/ListFilters';
import { getRoleLabel } from '@/services/roles';
import { COLUMNA_MEMBRESIAS, MembresiasDePersona } from '@/components/MembresiasDePersona';
import {
  assignPersonToOrganization,
  deactivatePerson,
  listPersonDirectory,
  reactivatePerson,
  type PlatformPerson,
} from '@/services/platform';
import {
  listOrganizationDirectory,
  type OrganizationOption,
} from '@/services/organizations';
import styles from '../../needs/page.module.css';
import listStyles from '@/components/NeedsList.module.css';
import formStyles from '../../needs/[id]/page.module.css';
import { Cargando } from '@/components/Cargando';
import { FalloDeCarga, detalleDelFallo } from '@/components/FalloDeCarga';

/** El catálogo de `data/roles.md`, que es el mismo CHECK que impone la base. */
const ROLES = [
  'gestor_institucional',
  'gestor_regional',
  'representante_empresarial',
] as const;

export default function PlatformUsersPage() {
  const { session, loading: sessionLoading } = useSession();
  const [rows, setRows] = useState<PlatformPerson[]>([]);
  const [orgs, setOrgs] = useState<OrganizationOption[]>([]);
  /**
   * El catálogo de organizaciones no se pudo leer. NO es lo mismo que un
   * catálogo que respondió vacío (#310): con un solo `orgs.length === 0` el
   * diálogo decía «no se pudo cargar» también cuando no había ninguna
   * organización dada de alta, y en ninguno de los dos casos dejaba reintentar.
   */
  const [falloCatalogo, setFalloCatalogo] = useState<{ detalle: string | null } | null>(null);
  const [loading, setLoading] = useState(true);
  /**
   * La carga del directorio falló. Es una RAMA (#310): antes el aviso iba
   * encima y debajo seguía «0 personas» con la tabla vacía, que afirma que no
   * hay nadie sobre algo que no se pudo leer.
   */
  const [fallo, setFallo] = useState<{ detalle: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState('');

  // Asignación en curso: qué persona, a qué organización, con qué rol.
  const [asignando, setAsignando] = useState<PlatformPerson | null>(null);
  const [orgElegida, setOrgElegida] = useState('');
  const [rolElegido, setRolElegido] = useState('');
  const [guardando, setGuardando] = useState(false);

  const reload = useCallback(async () => {
    setRows(await listPersonDirectory());
  }, []);

  /**
   * El catálogo de organizaciones se carga una vez: es lo que se ofrece en el
   * desplegable, y pedirlo al abrir cada diálogo sería una petición por clic
   * para la misma lista. Que falle no puede tumbar la pantalla: sin él no se
   * puede asignar, pero sí ver y habilitar. El fallo se RECUERDA y el diálogo
   * lo dice, con «Reintentar».
   */
  const cargarCatalogo = useCallback(async () => {
    try {
      setOrgs(await listOrganizationDirectory());
      setFalloCatalogo(null);
    } catch (err) {
      setOrgs([]);
      setFalloCatalogo({ detalle: detalleDelFallo(err) });
    }
  }, []);

  const cargar = useCallback(async () => {
    try {
      setLoading(true);
      await reload();
      await cargarCatalogo();
      setError(null);
      setFallo(null);
    } catch (err) {
      setFallo({ detalle: detalleDelFallo(err) });
    } finally {
      setLoading(false);
    }
  }, [reload, cargarCatalogo]);

  useEffect(() => {
    if (!session?.platformAdmin) {
      setLoading(false);
      return;
    }
    void cargar();
  }, [session?.platformAdmin, cargar]);

  /*
   * La búsqueda filtra sobre lo ya cargado —nombre Y correo— y no monta un
   * mecanismo paralelo: el endpoint devuelve el directorio entero y una
   * segunda ruta de búsqueda sería otra cosa que mantener a la par.
   */
  const visibles = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (p) =>
        p.fullName.toLowerCase().includes(q) ||
        (p.email ?? '').toLowerCase().includes(q) ||
        p.memberships.some((m) => m.organizationName.toLowerCase().includes(q)),
    );
  }, [rows, busqueda]);

  async function onToggle(p: PlatformPerson) {
    setError(null);
    setNotice(null);
    try {
      if (p.deactivated) {
        await reactivatePerson(p.personId);
        setNotice(`${p.fullName} vuelve a poder ingresar.`);
      } else {
        await deactivatePerson(p.personId);
        setNotice(
          `${p.fullName} queda deshabilitada: no podrá ingresar hasta que la habilites de nuevo.`,
        );
      }
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cambiar el estado.');
    }
  }

  function abrirAsignacion(p: PlatformPerson) {
    setError(null);
    setNotice(null);
    setAsignando(p);
    setOrgElegida('');
    setRolElegido('');
  }

  async function confirmarAsignacion() {
    if (!asignando || !orgElegida || !rolElegido || guardando) return;
    setGuardando(true);
    setError(null);
    try {
      const r = await assignPersonToOrganization(
        asignando.personId,
        orgElegida,
        rolElegido,
      );
      const donde = r.organizationName ?? 'la organización';
      setNotice(
        r.resultado === 'ya_existia'
          ? `${asignando.fullName} ya tenía esa membresía en ${donde}. No se duplicó nada.`
          : `${asignando.fullName} queda en ${donde} como ${getRoleLabel(r.role).toLowerCase()}.`,
      );
      setAsignando(null);
      await reload();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo asignar la organización.',
      );
    } finally {
      setGuardando(false);
    }
  }

  // Sólo la PRIMERA carga de sesión tapa (#311). Cambiar de contexto vuelve a
  // poner `loading` en true con la sesión ya presente, y tapar entonces
  // desmontaría la pantalla entera. Mismo criterio que `SessionGuard`.
  if (sessionLoading && !session) {
    return <Cargando />;
  }

  if (!session?.platformAdmin) {
    return (
      <div className={styles.page}>
        <h1 className={styles.title}>Personas</h1>
        <p className={styles.subtitle}>
          Solo quien administra la plataforma habilita o deshabilita una cuenta.
        </p>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>Personas</h1>
        <p className={formStyles.caption}>
          Quién ha entrado a la plataforma y dónde está colocada. Una persona
          deshabilitada no inicia sesión, y no puedes deshabilitarte a ti mismo.
          El nombre y el correo son visibles solo aquí.
        </p>
      </div>

      {error && (
        <div className={listStyles.error} role="alert">
          {error}
        </div>
      )}
      {notice && (
        <p className={formStyles.notice} role="status">
          {notice}
        </p>
      )}

      <ListFilters etiqueta="Buscar personas">
        <Input
          id="personas-buscar"
          label="Buscar por nombre, correo u organización"
          type="search"
          size="compact"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
        />
      </ListFilters>

      {loading ? (
        <Cargando>Cargando personas…</Cargando>
      ) : fallo ? (
        <FalloDeCarga
          que="No se pudieron cargar las personas."
          detalle={fallo.detalle}
          onReintentar={() => void cargar()}
        />
      ) : (
        <>
          <p className={listStyles.recuento}>
            {visibles.length === 1 ? '1 persona' : `${visibles.length} personas`}
            {busqueda.trim() && ` de ${rows.length}`}
          </p>
          <div className={listStyles.list}>
            <table className={listStyles.table}>
              <thead>
                <tr>
                  <th scope="col">Persona</th>
                  <th scope="col">Correo</th>
                  <th scope="col" className={COLUMNA_MEMBRESIAS}>
                    Organizaciones y rol
                  </th>
                  <th scope="col">Estado</th>
                  <th scope="col">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {visibles.map((p) => {
                  const sinOrg = p.memberships.length === 0;
                  return (
                    <tr key={p.personId} data-testid={`persona-${p.personId}`}>
                      <td data-label="Persona">{p.fullName}</td>
                      {/* El correo no se recorta: es lo que distingue a dos
                          personas con el mismo nombre, y cortado no distingue. */}
                      <td data-label="Correo">
                        {p.email ?? (
                          <span className={listStyles.visibility}>
                            El proveedor no lo entregó
                          </span>
                        )}
                      </td>
                      {/* #230: una línea por fila. Organización y rol juntos en
                          pastillas; lo que no cabe, tras «+N más», con el tipo. */}
                      <td data-label="Organizaciones y rol" className={COLUMNA_MEMBRESIAS}>
                        {sinOrg ? (
                          <span className={listStyles.visibility}>Sin organización</span>
                        ) : (
                          <MembresiasDePersona
                            membresias={p.memberships}
                            persona={p.fullName}
                          />
                        )}
                      </td>
                      <td data-label="Estado">
                        {p.deactivated
                          ? 'Deshabilitada'
                          : sinOrg
                            ? 'Pendiente de asignación'
                            : 'Habilitada'}
                      </td>
                      <td data-label="Acciones">
                        <Button
                          type="button"
                          variant={sinOrg ? 'primary' : 'secondary'}
                          size="compact"
                          onClick={() => abrirAsignacion(p)}
                        >
                          {sinOrg ? 'Asignar organización' : 'Añadir organización'}
                        </Button>{' '}
                        <Button
                          type="button"
                          variant="tertiary"
                          size="compact"
                          onClick={() => onToggle(p)}
                        >
                          {p.deactivated ? 'Habilitar' : 'Deshabilitar'}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {asignando && (
        <Dialog open onClose={() => setAsignando(null)} titleId="titulo-asignar">
          <DialogHeader>
            <DialogTitle id="titulo-asignar">
              Asignar organización a {asignando.fullName}
            </DialogTitle>
          </DialogHeader>
          <DialogContent>
            <p className={formStyles.caption}>
              La organización dice a qué entidad pertenece; el rol, qué puede
              hacer. Se piden los dos porque una membresía necesita ambos, y el
              rol no viene puesto: elígelo.
            </p>
            {asignando.memberships.length > 0 && (
              <p className={formStyles.caption}>
                Ya pertenece a{' '}
                {asignando.memberships.map((m) => m.organizationName).join(', ')}.
                Esto se suma; no reemplaza ni retira nada.
              </p>
            )}
            {falloCatalogo ? (
              <FalloDeCarga
                que="No se pudo cargar el catálogo de organizaciones, así que no hay de dónde elegir."
                detalle={falloCatalogo.detalle}
                onReintentar={() => void cargarCatalogo()}
              />
            ) : orgs.length === 0 ? (
              /* Respondió y vino vacío: no es un fallo y reintentar no sirve. */
              <p className={formStyles.caption} data-testid="catalogo-vacio">
                Todavía no hay ninguna organización dada de alta, así que no hay
                a cuál asignar. Da de alta la primera en «Organizaciones» y
                vuelve a esta pantalla.
              </p>
            ) : (
              <>
                <RequiredLegend />
                <Select
                  id="asignar-org"
                  required
                  label="Organización"
                  value={orgElegida}
                  onChange={(e) => setOrgElegida(e.target.value)}
                  options={[
                    { value: '', label: 'Elige una organización' },
                    ...orgs.map((o) => ({ value: o.id, label: o.legalName })),
                  ]}
                />
                <Select
                  id="asignar-rol"
                  required
                  label="Rol con el que entra"
                  value={rolElegido}
                  onChange={(e) => setRolElegido(e.target.value)}
                  options={[
                    { value: '', label: 'Elige un rol' },
                    ...ROLES.map((r) => ({ value: r, label: getRoleLabel(r) })),
                  ]}
                />
              </>
            )}
          </DialogContent>
          <DialogFooter>
            <Button
              type="button"
              variant="primary"
              disabled={!orgElegida || !rolElegido || guardando}
              aria-describedby={
                !orgElegida || !rolElegido ? 'asignar-motivo' : undefined
              }
              onClick={() => void confirmarAsignacion()}
            >
              {guardando ? 'Asignando…' : 'Asignar'}
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setAsignando(null)}
            >
              Cancelar
            </Button>
            {(!orgElegida || !rolElegido) && (
              <p id="asignar-motivo" className={formStyles.caption}>
                Elige organización y rol para poder asignar.
              </p>
            )}
          </DialogFooter>
        </Dialog>
      )}
    </div>
  );
}
