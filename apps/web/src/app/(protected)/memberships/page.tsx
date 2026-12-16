/**
 * Mantenedor de membresías — R-2. Org = contexto activo (ADR-026).
 * WCAG AA · modal para otorgar · validaciones cliente · tabla responsive
 *
 * Se descarta la version del remoto (origin/main), que reemplazaba esta pantalla
 * por un redirect a '/' alegando que @vt/ui ya no exporta Dialog. Es falso en su
 * propio arbol: `git show origin/main:packages/ui/src/index.ts` sigue exportando
 * Dialog y sus cinco piezas en las lineas 37-42. Y hay pruebas de navegador que
 * dependen de esta pantalla: dialogo.spec.ts, m01-sustitucion.spec.ts,
 * context-switch.spec.ts, accesibilidad.spec.ts y pantallas.spec.ts.
 *
 * #255 — lo que QA midió aquí y cómo queda:
 *  · «Revocar» revocaba al primer clic, sin confirmar. Ahora pide confirmación
 *    con `RevokeConfirmModal`, el mismo que `/admin/memberships`.
 *  · El título «Membresías activas» encabezaba una tabla con revocadas. Ahora
 *    dice lo que lista.
 *  · «Revocar» aparecía en la fila propia aunque el API lo rechaza con 409.
 *  · Tras una acción el aviso quedaba fuera de la vista y el foco en `BODY`:
 *    ahora el foco va al aviso (`useAvisoConFoco`).
 *  · Los errores eran `err.message` tal cual, «Error interno del servidor.»
 *    con un 500: ahora dicen qué pasó y qué hacer.
 *  · Si otorgar fallaba, el error se pintaba en la página, DETRÁS del modal:
 *    ahora sale dentro del modal, que sigue abierto para corregir.
 */

'use client';

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { EnlaceAccion } from '@/components/EnlaceAccion';
import { ListaCortada } from '@/components/ListaCortada';
import {
  Button,
  Input,
  Select,
  Dialog,
  DialogClose,
  DialogHeader,
  DialogTitle,
  DialogContent,
  DialogFooter,
} from '@vt/ui';
import { useSession } from '@/contexts/SessionContext';
import {
  getRoleLabel,
  rolesQueSePuedenDar,
  seConoceElTipo,
  SIN_ROLES_QUE_DAR,
  canViewMemberships,
  ROLES_QUE_VEN_MEMBRESIAS,
} from '@/services/roles';
import { workingOrganization } from '@/services/session';
import {
  changeMembershipRole,
  createMembership,
  listMemberships,
  reactivateMembership,
  revokeMembership,
  searchPersons, TOPE_DE_PERSONAS,
  type AdminMembership,
  type PersonOption,
  listSubstitutions,
  type Sustitucion,
  listInvitations,
  inviteByEmail,
  withdrawInvitation,
  type InvitacionPendiente,
} from '@/services/memberships';
import { listarExportaciones, type Exportacion } from '@/services/audit';
import { membershipStatusLabel, conPunto } from '@/services/labels';
import { SubstituteMembership } from '@/components/SubstituteMembership';
import { RevokeConfirmModal } from '@/components/memberships/RevokeConfirmModal';
import { useAvisoConFoco, devolverFoco } from '@/components/memberships/useAvisoConFoco';
import { mensajeDeErrorDeMembresia } from '@/services/errores-membresia';
import styles from './page.module.css';
import { OtroContextoLoPermite } from '@/components/OtroContextoLoPermite';
import { Cargando } from '@/components/Cargando';
import { FalloDeCarga, detalleDelFallo } from '@/components/FalloDeCarga';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/Badge';
import { EmptyState } from '@vt/ui';

/*
 * Quién ve el botón de llevarse la organización entera. Es EXACTAMENTE el mismo
 * rol que exige el API (`ORGANIZATION_EXPORT_ROLES` en policy.guard.ts), y no el
 * conjunto de arriba, que es más ancho.
 *
 * Enseñar un botón que contesta 403 no es un detalle estético: es la interfaz
 * afirmando que puedes hacer algo que no puedes. Si un día el API se amplía y
 * esto no, el efecto es el contrario y también es una mentira, sólo que en la
 * dirección amable: una función que existe y nadie encuentra.
 */
const ROLES_QUE_SE_LA_LLEVAN = ['gestor_institucional'] as const;

/*
 * AQUÍ HABÍA UN `ROLE_OPTIONS` con los tres roles del catálogo, y los tres
 * selectores de esta pantalla —otorgar, cambiar e invitar— los ofrecían en
 * cualquier organización. Desde #333 (decisión interina I-4) el rol va atado al
 * tipo de la organización, y el servidor rechaza los otros dos: se ofrece sólo
 * el que corresponde (`rolesQueSePuedenDar`, con el tipo que manda el servidor
 * en el contexto activo).
 */

const MIN_SEARCH_LENGTH = 2;

export default function MembershipsPage() {
  const { session, loading: sessionLoading } = useSession();
  const org = workingOrganization(session);
  const role = org?.role;
  const orgName = org?.organizationName ?? 'tu organización';
  /*
   * Desde #342 (decisión del dueño L-196):
   * La administración de membresías (mutaciones) queda reservada a platformAdmin.
   * Quienes tienen roles gestores ven las membresías en sólo lectura (membership.view).
   */
  const canManage = Boolean(session?.platformAdmin);
  const allowed =
    Boolean(org) && canViewMemberships(role, session?.platformAdmin);
  /**
   * Los roles que se pueden DAR aquí: el del tipo de esta organización (#333).
   * Vacío si el API no dijo de qué tipo es; entonces no se ofrece ninguno.
   */
  const rolesParaDar = rolesQueSePuedenDar(org?.organizationKind);
  const elQueCorresponde = rolesParaDar[0]?.value ?? '';
  /**
   * Para CAMBIAR el rol de una fila hay que poder mostrar el que ya tiene, que
   * puede ser anterior a la regla y no estar entre los que se dan. Se pinta,
   * dicho con palabras, junto al que sí corresponde: así quien administra puede
   * ponerla en regla desde aquí.
   */
  const opcionesDeRolPara = (actual: string) => {
    if (rolesParaDar.some((r) => r.value === actual)) return rolesParaDar;
    // «No corresponde» sólo se dice cuando se SABE de qué tipo es la
    // organización. Sin tipo (un API anterior a #333) no se puede saber si el
    // rol encaja: se muestra tal cual, sin rotularlo de nada (QA, 07-10-2026).
    const etiqueta = seConoceElTipo(org?.organizationKind)
      ? `${getRoleLabel(actual)} (no corresponde a este tipo de organización)`
      : getRoleLabel(actual);
    return [{ value: actual, label: etiqueta }, ...rolesParaDar];
  };

  // Estado de tabla
  const [rows, setRows] = useState<AdminMembership[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Estado de búsqueda y modal
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<PersonOption[]>([]);
  /** Cuántas casan en total. `null` es «no lo sé», y no es cero. */
  const [totalPersonas, setTotalPersonas] = useState<number | null>(null);
  const [picked, setPicked] = useState<PersonOption | null>(null);
  const [newRole, setNewRole] = useState('');
  const [saving, setSaving] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  /** La membresía que se está sustituyendo, si hay alguna. VT-M01-RF-009. */
  const [sustituyendo, setSustituyendo] = useState<AdminMembership | null>(null);

  // Validación
  const [searchError, setSearchError] = useState<string | null>(null);
  /** El error de otorgar va DENTRO del modal: la página detrás está inerte. */
  const [errorOtorgar, setErrorOtorgar] = useState<string | null>(null);

  /** La membresía cuya revocación se está confirmando. */
  const [porRevocar, setPorRevocar] = useState<AdminMembership | null>(null);
  const [revocando, setRevocando] = useState(false);
  const disparadorRevocarRef = useRef<HTMLElement | null>(null);
  const otorgarRef = useRef<HTMLButtonElement | null>(null);
  const alCerrarRevocar = useRef<(() => void) | null>(null);
  const { avisoRef, enfocarAviso } = useAvisoConFoco();
  /**
   * La membresía con la que trabaja quien mira. El API rechaza revocarla o
   * cambiarle el rol con 409 («te quedarías sin acceso»); la tabla no lo ofrece.
   */
  const propia = org?.membershipId ?? null;

  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = 'grant-membership-title';
  const descriptionId = 'grant-membership-description';

  const reload = useCallback(async () => {
    setRows(await listMemberships());
  }, []);

  /**
   * La tabla no se pudo leer. Es una RAMA, no un aviso encima (#310): antes se
   * pintaban a la vez el error y «No hay membresías en … aún» con el botón
   * «Otorgar la primera», sobre una organización que quizá tenía veinte.
   */
  const [fallo, setFallo] = useState<{ detalle: string | null } | null>(null);

  /** La carga de la tabla, también para «Reintentar». */
  const cargar = useCallback(async () => {
    try {
      setLoading(true);
      await reload();
      setError(null);
      setFallo(null);
    } catch (err) {
      setFallo({ detalle: detalleDelFallo(err) });
    } finally {
      setLoading(false);
    }
  }, [reload]);

  /** `null` = no se pudo preguntar; `[]` = no ha habido ninguna. */
  const [sustituciones, setSustituciones] = useState<Sustitucion[] | null>(null);
  /** Ídem: `null` es «no se pudo preguntar», no «nadie descargó». */
  const [exportaciones, setExportaciones] = useState<Exportacion[] | null>(null);

  /*
   * Invitaciones por correo. `null` es «no se pudo preguntar» y NO es «no hay
   * ninguna»: la misma regla que arriba. Una lista vacía por un fallo de red
   * diría que nadie tiene el acceso prometido, y alguien volvería a invitar a
   * quien ya estaba invitado.
   */
  const [invitaciones, setInvitaciones] = useState<InvitacionPendiente[] | null>(null);
  const [correoInvitado, setCorreoInvitado] = useState('');
  const [rolInvitado, setRolInvitado] = useState('');
  // Lo elegido vale sólo si sigue siendo un rol que se puede dar aquí; si no
  // —al abrir, o tras cambiar de contexto—, es el que corresponde al tipo.
  const rolAOtorgar = rolesParaDar.some((r) => r.value === newRole) ? newRole : elQueCorresponde;
  const rolAInvitar = rolesParaDar.some((r) => r.value === rolInvitado)
    ? rolInvitado
    : elQueCorresponde;
  const [invitando, setInvitando] = useState(false);
  /* Aparte del error de la tabla: que falle invitar no borra lo que ya se sabía. */
  const [errorInvitacion, setErrorInvitacion] = useState<string | null>(null);

  useEffect(() => {
    if (!allowed) {
      setLoading(false);
      return;
    }
    /*
     * El historial va APARTE y es tolerante: que no se puedan leer las
     * sustituciones no puede dejar sin membresías la pantalla entera. Son dos
     * preguntas distintas y fallan por separado.
     */
    void listarExportaciones()
      .then(setExportaciones)
      .catch(() => setExportaciones(null));
    /*
     * Las invitaciones pendientes y el historial de sustituciones los sirve el
     * API sólo a quien administra (`membership.manage`, #342). A una gestora,
     * que ve la lista en sólo lectura, NO se le piden: respondían 403 en cada
     * visita y la pantalla lo pintaba como «no se pudo consultar… que no se vea
     * no significa que no haya», que es el texto de un fallo de red y aquí era
     * mentira —no falló nada: no le corresponde verlo—.
     */
    if (canManage) {
      void listSubstitutions()
        .then(setSustituciones)
        .catch(() => setSustituciones(null));
      void listInvitations()
        .then(setInvitaciones)
        .catch(() => setInvitaciones(null));
    }

    void cargar();
  }, [allowed, canManage, cargar]);

  async function onSearch(e: FormEvent) {
    e.preventDefault();
    setSearchError(null);
    const trimmed = q.trim();

    if (trimmed.length < MIN_SEARCH_LENGTH) {
      setSearchError(`Escribe al menos ${MIN_SEARCH_LENGTH} caracteres.`);
      setHits([]);
      return;
    }

    try {
      const { personas, total } = await searchPersons(trimmed);
      setHits(personas);
      setTotalPersonas(total);
      if (personas.length === 0) {
        setSearchError('No se encontraron personas.');
      }
    } catch (err) {
      setSearchError(
        err instanceof Error ? err.message : 'No se pudo buscar personas.',
      );
      setHits([]);
    }
  }

  async function onGrant(e: FormEvent) {
    e.preventDefault();

    // Validaciones: dentro del modal, que es donde está la persona.
    if (!picked) {
      setErrorOtorgar('Busca y elige a la persona antes de otorgar la membresía.');
      return;
    }

    if (!rolAOtorgar) {
      setErrorOtorgar(SIN_ROLES_QUE_DAR);
      return;
    }

    setSaving(true);
    setErrorOtorgar(null);
    setError(null);
    setNotice(null);

    try {
      await createMembership(picked.vtIdentityId, rolAOtorgar);
      await reload();

      setNotice(
        `Membresía de ${getRoleLabel(rolAOtorgar)} otorgada a ${picked.fullName} en ${conPunto(orgName)} La persona debe elegir ese contexto; no se publican datos.`,
      );

      // Limpiar modal
      setPicked(null);
      setHits([]);
      setQ('');
      setNewRole('');
      setSearchError(null);
      setModalOpen(false);
      enfocarAviso();
    } catch (err) {
      setErrorOtorgar(mensajeDeErrorDeMembresia(err, 'otorgar'));
    } finally {
      setSaving(false);
    }
  }

  function openModal() {
    setModalOpen(true);
    setErrorOtorgar(null);
    setError(null);
    setSearchError(null);
    setPicked(null);
    setHits([]);
    setQ('');
  }

  function closeModal() {
    setModalOpen(false);
    setErrorOtorgar(null);
    setSearchError(null);
    setPicked(null);
    setHits([]);
    setQ('');
  }

  /*
   * Revocar pasa por una confirmación (#255). Hasta entonces esta pantalla
   * revocaba al primer clic: lo que la persona afectada no puede deshacer no
   * se hace sin preguntar.
   */
  function pedirRevocar(m: AdminMembership, disparador: HTMLElement) {
    disparadorRevocarRef.current = disparador;
    setPorRevocar(m);
  }

  /*
   * El foco se mueve DESPUÉS de que el `<dialog>` se cierre: el efecto del
   * Dialog (hijo) corre antes que éste (padre), y mientras está abierto lo de
   * fuera es inerte.
   */
  useEffect(() => {
    if (porRevocar) return;
    const accion = alCerrarRevocar.current;
    alCerrarRevocar.current = null;
    accion?.();
  }, [porRevocar]);

  function cerrarRevocar(despues: () => void) {
    alCerrarRevocar.current = despues;
    setPorRevocar(null);
  }

  async function confirmarRevocar() {
    if (!porRevocar) return;
    const nombre = porRevocar.fullName;
    setRevocando(true);
    setError(null);
    setNotice(null);
    try {
      await revokeMembership(porRevocar.membershipId);
      await reload();
      setNotice(
        `Membresía de ${nombre} revocada. Ya no puede elegir ${orgName} como contexto; se puede reactivar desde esta tabla.`,
      );
    } catch (err) {
      setError(mensajeDeErrorDeMembresia(err, 'revocar'));
    } finally {
      setRevocando(false);
    }
    cerrarRevocar(enfocarAviso);
  }

  async function alSustituir(mensaje: string) {
    setSustituyendo(null);
    setError(null);
    await reload();
    setNotice(mensaje);
    enfocarAviso();
  }

  async function onChangeRole(id: string, nextRole: string) {
    setError(null);
    setNotice(null);
    try {
      await changeMembershipRole(id, nextRole);
      await reload();
      setNotice('Rol actualizado. El catálogo sigue siendo de tres roles; no se inventan GORE ni CORFO.');
    } catch (err) {
      setError(mensajeDeErrorDeMembresia(err, 'cambiar el rol de'));
    }
    enfocarAviso();
  }

  async function onReactivate(id: string, nombre: string) {
    setError(null);
    setNotice(null);
    try {
      await reactivateMembership(id);
      await reload();
      setNotice(
        `Membresía de ${nombre} reactivada. Puede volver a elegir ${orgName} como contexto.`,
      );
    } catch (err) {
      setError(mensajeDeErrorDeMembresia(err, 'reactivar'));
    }
    enfocarAviso();
  }

  /*
   * Invitar por correo. La lista se recarga del servidor en vez de añadir la fila
   * a mano: si otra persona invitó a alguien mientras esta pantalla estaba abierta,
   * una lista construida en el cliente se lo callaría.
   */
  async function onInvitar(e: FormEvent) {
    e.preventDefault();
    setErrorInvitacion(null);
    setNotice(null);
    setInvitando(true);
    try {
      if (!rolAInvitar) {
        setErrorInvitacion(SIN_ROLES_QUE_DAR);
        return;
      }
      await inviteByEmail(correoInvitado.trim().toLowerCase(), rolAInvitar);
      setCorreoInvitado('');
      setInvitaciones(await listInvitations());
      setNotice(
        'Invitación creada. Avísale tú: la membresía aparecerá sola la primera vez que entre con ese correo, pero nadie le manda un aviso.',
      );
      enfocarAviso();
    } catch (err) {
      setErrorInvitacion(mensajeDeErrorDeMembresia(err, 'invitar'));
    } finally {
      setInvitando(false);
    }
  }

  async function onRetirar(id: string) {
    setErrorInvitacion(null);
    setNotice(null);
    try {
      await withdrawInvitation(id);
      setInvitaciones(await listInvitations());
      setNotice('Invitación retirada. Ese correo ya no dará acceso.');
      enfocarAviso();
    } catch (err) {
      setErrorInvitacion(mensajeDeErrorDeMembresia(err, 'retirar la invitación de'));
    }
  }

  // Sólo la PRIMERA carga de sesión tapa: cambiar de contexto no desmonta.
  if (sessionLoading && !session) {
    return <Cargando />;
  }

  if (!org) {
    return (
      <div className={styles.page}>
        <div className={styles.header}>
          <h1 className={styles.title}>Membresías</h1>
          <p className={styles.caption}>
            Elige un contexto para ver las membresías de esa organización.
          </p>
        </div>
      </div>
    );
  }

  if (!allowed) {
    return (
      <div className={styles.page}>
        <div className={styles.header}>
          <h1 className={styles.title}>Membresías</h1>
          <p className={styles.caption}>
            {role
              ? `Tu rol en ${orgName} es ${getRoleLabel(role)}, y no permite ver las membresías de la organización.`
              : `Estás en ${orgName} sin un rol que permita ver membresías. Ver membresías es de gestor institucional o gestor regional: elige un contexto con uno de esos roles.`}
          </p>
          <OtroContextoLoPermite
            rolesQuePermiten={ROLES_QUE_VEN_MEMBRESIAS}
            accion="ver membresías"
          />
        </div>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <PageHeader
        organizacion={orgName}
        titulo="Membresías"
        bajada={
          canManage
            ? `Administras las membresías como administración de la plataforma. No puedes otorgarte membresías, ni revocar o cambiar el rol de la membresía con la que estás trabajando ahora. Estos cambios los ven quienes administran membresías aquí y la persona afectada; no se publica nada. GORE, CORFO y SERCOTEC no se dan de alta aquí (P-26).`
            : `Las membresías las administra la plataforma. Para dar, cambiar o revocar una membresía, pídeselo a la administración de VinculaTerritorio.`
        }
      />

      {/*
        * Avisos (#255). El contenedor está SIEMPRE, con `tabIndex={-1}`, y el
        * foco se lleva a él tras cada acción: así el aviso nunca queda 567 px
        * por encima de la vista. La región `status` también está siempre, para
        * que el lector de pantalla anuncie el cambio y no un nodo recién nacido.
        */}
      <div
        ref={avisoRef}
        tabIndex={-1}
        className={styles.avisos}
        data-testid="avisos-membresias"
      >
        {error && (
          <div className={styles.error} role="alert">
            {error}
          </div>
        )}
        <div role="status" aria-live="polite">
          {notice && <p className={styles.notice}>{notice}</p>}
        </div>
      </div>

      {(ROLES_QUE_SE_LA_LLEVAN as readonly string[]).includes(role ?? '') && (
        <section className={styles.panelNeutro} aria-labelledby="portabilidad-titulo">
          <h2 id="portabilidad-titulo" className={styles.historialTitulo}>
            Llevarte los datos de {orgName}
          </h2>
          {/*
            * Este párrafo dice lo que el archivo NO trae, y es deliberadamente
            * incómodo: el mismo gesto que en «Descargar mis datos» de la cuenta.
            * Una pantalla que dijera «aquí está todo» sería una afirmación falsa
            * sobre un derecho.
            *
            * La lista concreta de lo que falta NO se repite aquí: viaja DENTRO
            * del archivo, en sus secciones `omitidas` y `pendientes`, que es
            * donde no se puede desincronizar del código que la produce.
            */}
          <p>
            Un archivo JSON con todo lo que la plataforma guarda de esta
            organización: convenios, proyectos, necesidades, desafíos,
            capacidades, indicadores, membresías y la bitácora, entre otras. No
            trae el contenido de los documentos, sólo su ficha. El propio archivo
            enumera qué queda fuera y por qué.
          </p>
          <p>Cada descarga queda registrada en la bitácora de la organización.</p>
          <EnlaceAccion href="/api/v1/mi-organizacion/datos" descarga>
            <Download aria-hidden="true" focusable="false" />
            Descargar los datos de la organización (JSON)
          </EnlaceAccion>
        </section>
      )}

      {canManage && (
        <Button
          ref={otorgarRef}
          variant="primary"
          onClick={openModal}
          aria-label="Abrir diálogo para otorgar membresía"
        >
          Otorgar membresía
        </Button>
      )}

      {/* Modal para otorgar membresía */}
      {canManage && (
        <Dialog
          ref={dialogRef}
          open={modalOpen}
          onClose={closeModal}
          titleId={titleId}
          descriptionId={descriptionId}
          size="tall"
        >
          <DialogHeader>
            <DialogTitle id={titleId}>Otorgar membresía en {orgName}</DialogTitle>
            <DialogClose onClick={closeModal} />
          </DialogHeader>

          <DialogContent>
            <div className={styles.dialogContent}>
              {/*
                El diálogo declara `aria-describedby={descriptionId}`. Hasta el
                06-09-2026 ningún elemento llevaba ese id: el atributo estaba
                puesto, se veía correcto en el código y un lector de pantalla
                anunciaba el diálogo sin descripción. axe no lo detecta; lo caza
                `e2e/dialogo.spec.ts` resolviendo el id contra el documento.
              */}
              <p id={descriptionId} className={styles.dialogDescription}>
                Busca a la persona, elige su rol y confirma. Con la membresía podrá
                elegir {orgName} como contexto de trabajo y verá lo que ese rol permita.
              </p>
              {/* Búsqueda */}
              <div className={styles.formGroup}>
                <label htmlFor="person-q" className={styles.label}>
                  Buscar persona
                </label>
                <form onSubmit={onSearch} className={styles.busqueda}>
                  <Input
                    id="person-q"
                    placeholder={`Mínimo ${MIN_SEARCH_LENGTH} caracteres del nombre`}
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    aria-label="Buscar persona por nombre"
                  />
                  <Button
                    type="submit"
                    variant="secondary"
                    disabled={q.trim().length === 0}
                  >
                    Buscar
                  </Button>
                </form>
                {searchError && (
                  <div className={styles.errorMessage} role="alert">
                    {searchError}
                  </div>
                )}
                {errorOtorgar && (
                  <div className={styles.errorMessage} role="alert">
                    {errorOtorgar}
                  </div>
                )}
                <p className={styles.helpText}>
                  Escribe el nombre completo o parte de él para encontrar la persona.
                </p>
              </div>

              {/* Resultados de búsqueda */}
              {hits.length > 0 && (
                <div className={styles.formGroup}>
                  <label htmlFor="results">Selecciona una persona:</label>
                  <ul
                    className={styles.searchResults}
                    id="results"
                    role="listbox"
                    aria-label="Resultados de búsqueda"
                  >
                    {hits.map((p) => (
                      <li key={p.vtIdentityId} className={styles.searchResultsItem}>
                        <button
                          type="button"
                          className={styles.searchResultsButton}
                          onClick={() => setPicked(p)}
                          aria-pressed={picked?.vtIdentityId === p.vtIdentityId}
                          role="option"
                          aria-selected={picked?.vtIdentityId === p.vtIdentityId}
                        >
                          {p.fullName}
                        </button>
                      </li>
                    ))}
                  </ul>
                  <ListaCortada
                    mostradas={hits.length}
                    total={totalPersonas}
                    tope={TOPE_DE_PERSONAS}
                    sugerencia="Escribe más letras del nombre para acotar."
                  />
                </div>
              )}

              {/* Selección de rol */}
              {picked && (
                <div className={styles.formGroup}>
                  <Select
                    id="grant-role"
                    label="Rol a otorgar"
                    value={rolAOtorgar}
                    options={rolesParaDar}
                    onChange={(e) => setNewRole(e.target.value)}
                    aria-label="Selecciona el rol"
                    aria-describedby="role-help"
                  />
                  <p id="role-help" className={styles.helpText}>
                    {rolesParaDar.length > 0
                      ? `En ${orgName} el rol es ${getRoleLabel(elQueCorresponde)}: es el que corresponde a su tipo de organización. Los permisos se recalculan al cambiar de contexto.`
                      : SIN_ROLES_QUE_DAR}
                  </p>
                </div>
              )}

              {picked && (
                <div className={styles.personaElegida}>
                  Persona seleccionada: <strong>{picked.fullName}</strong>
                </div>
              )}
            </div>
          </DialogContent>

          <DialogFooter className={styles.dialogFooter}>
            <Button variant="tertiary" onClick={closeModal}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              type="submit"
              onClick={onGrant}
              loading={saving}
              disabled={!picked || saving}
              aria-label={
                picked ? `Otorgar rol de ${getRoleLabel(rolAOtorgar)} a ${picked.fullName}` : 'Selecciona una persona'
              }
            >
              {saving ? 'Otorgando…' : 'Otorgar membresía'}
            </Button>
          </DialogFooter>
        </Dialog>
      )}

      {/* Tabla de membresías */}
      <div className={styles.tableContainer}>
        {/*
          * Decía «Membresías activas» y la tabla lista también las revocadas
          * (`GET /admin/memberships` devuelve las dos, y reactivar necesita
          * verlas). El título dice lo que hay debajo (#255).
          */}
        <h2 id="membresias-titulo" className={styles.historialTitulo}>
          Membresías de {orgName}
        </h2>
        <p className={styles.caption}>
          Activas y revocadas; la columna Estado dice cuál es cada una.
        </p>

        {/* Rama única: cargando / fallo / vacío / datos. Nunca dos a la vez. */}
        {loading ? (
          <Cargando>Cargando membresías…</Cargando>
        ) : fallo ? (
          <FalloDeCarga
            que={`No se pudieron cargar las membresías de ${conPunto(orgName)}`}
            detalle={fallo.detalle}
            onReintentar={() => void cargar()}
          />
        ) : rows.length === 0 ? (
          <EmptyState
            headingLevel={2}
            title={`No hay membresías en ${orgName} aún`}
            description={
              canManage
                ? 'Otorga la primera membresía con el botón de arriba.'
                : 'Cuando la plataforma otorgue una, aparecerá aquí.'
            }
          >
            {canManage ? (
              <Button variant="secondary" onClick={openModal}>
                Otorgar la primera
              </Button>
            ) : null}
          </EmptyState>
        ) : (
          <table className={styles.table} aria-labelledby="membresias-titulo">
            <thead>
              <tr>
                <th scope="col">Persona</th>
                <th scope="col">Rol</th>
                <th scope="col">Estado</th>
                {canManage && <th scope="col">Acciones</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.membershipId}>
                  <td data-label="Persona" className={styles.personName}>
                    {m.fullName}
                  </td>
                  <td data-label="Rol">
                    {canManage ? (
                      <Select
                        id={`role-${m.membershipId}`}
                        label="Rol"
                        size="compact"
                        value={m.role}
                        options={opcionesDeRolPara(m.role)}
                        disabled={m.membershipId === propia}
                        onChange={(e) => onChangeRole(m.membershipId, e.target.value)}
                        aria-label={
                          m.membershipId === propia
                            ? `Rol de ${m.fullName}: es tu membresía en este contexto y no se puede cambiar desde aquí`
                            : `Cambiar rol de ${m.fullName}`
                        }
                      />
                    ) : (
                      <span>{getRoleLabel(m.role)}</span>
                    )}
                  </td>
                  <td data-label="Estado" className={styles.status}>
                    <Badge
                      status={
                        m.status === 'active'
                          ? 'converted'
                          : m.status === 'revoked'
                            ? 'archived'
                            : 'draft'
                      }
                    >
                      {membershipStatusLabel(m.status)}
                    </Badge>
                  </td>
                  {canManage && (
                    <td data-label="Acciones" className={styles.actions}>
                      {m.status === 'revoked' ? (
                        <Button
                          type="button"
                          variant="secondary"
                          size="compact"
                          onClick={() => onReactivate(m.membershipId, m.fullName)}
                          aria-label={`Reactivar membresía de ${m.fullName}`}
                        >
                          Reactivar
                        </Button>
                      ) : (
                        <>
                          {/*
                            Sustituir va ANTES que revocar, y no es cosmético: si
                            hay a quien pasarle el puesto, dejarlo vacío casi nunca
                            es lo que se quiere. VT-M01-RF-009.
                          */}
                          <Button
                            type="button"
                            variant="secondary"
                            size="compact"
                            onClick={() => setSustituyendo(m)}
                            aria-label={`Sustituir a ${m.fullName}`}
                          >
                            Sustituir
                          </Button>
                          {m.membershipId === propia ? (
                            <span className={styles.caption}>
                              Tu membresía en este contexto
                            </span>
                          ) : (
                            <Button
                              type="button"
                              variant="danger"
                              size="compact"
                              onClick={(e) => pedirRevocar(m, e.currentTarget)}
                              aria-label={`Revocar membresía de ${m.fullName}`}
                            >
                              Revocar
                            </Button>
                          )}
                        </>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/*
        LAS SUSTITUCIONES YA HECHAS.

        Esta pantalla sabe SUSTITUIR desde M01 y no sabía enseñar lo sustituido: el
        movimiento que más conviene poder auditar --alguien sale de un cargo y otro
        entra en su sitio-- era el único sin rastro visible.

        `null` es «no se pudo preguntar» y `[]` es «no ha habido ninguna». La
        diferencia importa: una lista vacía por un fallo diría que nunca se sustituyó
        a nadie.
      */}
      {/*
        QUIÉN SE HA LLEVADO EL CATÁLOGO.

        Va aquí, junto a las sustituciones, porque esta pantalla es la de gobierno
        de la organización y las dos preguntas son de la misma familia: quién ha
        movido algo que importa. Es el par que le faltaba al botón de descargar --un
        permiso de exportación sin manera de ver quién lo ha usado es media
        auditoría--.

        Del `detail` se enseña sólo el recuento de filas: es lo que responde «se
        llevaron mucho o poco», y lo demás son ids que no dicen nada a quien mira.
      */}
      {/*
        Invitar por correo — VT-M01-RF-007.

        La tabla de arriba sólo sabe otorgar a QUIEN YA ENTRÓ alguna vez: busca sobre
        identidades existentes, y una identidad sólo existe tras el primer ingreso.
        El orden que eso impone es el contrario al que necesita una institución que
        se incorpora: la persona entra, no ve nada, avisa, la añaden, y recarga.

        Aquí se pre-autoriza por correo y la membresía se materializa sola. Lo que NO
        se promete: que baste escribir un correo. Sólo cuenta si el proveedor lo da
        por verificado --un correo sin verificar no prueba que esa persona controle
        esa dirección--, y eso se dice en la pantalla para que nadie lo descubra el
        día que su invitada no entra.
      */}
      {canManage && (
      <div className={styles.historial}>
        <h2 className={styles.historialTitulo}>Invitaciones por correo</h2>
        <p className={styles.caption}>
          Para quien todavía no ha entrado nunca. La membresía se crea sola la primera
          vez que esa persona entre con ese correo, y sólo si su proveedor lo da por
          verificado.
        </p>
        {/*
          Esto NO sobra, y es lo más importante del bloque: VinculaTerritorio no
          manda correos --no hay envío en ninguna parte del producto, medido--. Sin
          esta línea, quien invita se queda esperando a que el sistema avise, la
          persona invitada nunca se entera, y los dos creen que le toca al otro.
        */}
        {canManage && (
          <p className={styles.caption}>
            <strong>Avísale tú.</strong> El sistema no envía ningún correo: la
            invitación queda esperando aquí hasta que esa persona entre por su cuenta.
          </p>
        )}
        {canManage && (
          <form onSubmit={onInvitar} className={styles.formGroup}>
            <Input
              id="correo-invitado"
              label="Correo de la persona"
              type="email"
              required
              value={correoInvitado}
              onChange={(e) => setCorreoInvitado(e.target.value)}
              placeholder="persona@institucion.cl"
            />
            <Select
              id="rol-invitado"
              label="Rol"
              value={rolAInvitar}
              options={rolesParaDar}
              onChange={(e) => setRolInvitado(e.target.value)}
              aria-describedby={rolesParaDar.length === 0 ? 'rol-invitado-sin-tipo' : undefined}
            />
            {rolesParaDar.length === 0 && (
              // El selector vacío, solo, no dice por qué: se dice.
              <p id="rol-invitado-sin-tipo" className={styles.helpText}>
                {SIN_ROLES_QUE_DAR}
              </p>
            )}
            <Button
              type="submit"
              variant="secondary"
              disabled={invitando || correoInvitado.trim().length === 0}
            >
              {invitando ? 'Invitando…' : 'Invitar'}
            </Button>
          </form>
        )}
        {canManage && errorInvitacion && (
          <p className={styles.errorMessage} role="alert">
            {errorInvitacion}
          </p>
        )}
        {invitaciones === null ? (
          <p className={styles.caption}>
            No se pudieron consultar las invitaciones. Que no se vean no significa que
            no haya ninguna.
          </p>
        ) : invitaciones.length === 0 ? (
          <p className={styles.caption}>Ninguna pendiente en esta organización.</p>
        ) : (
          <ul className={styles.caption}>
            {invitaciones.map((i) => (
              <li key={i.id}>
                {`${i.email} · ${getRoleLabel(i.role)} · ${new Date(
                  i.creadaEn,
                ).toLocaleDateString('es-CL')}`}{' '}
                {canManage && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="compact"
                    onClick={() => onRetirar(i.id)}
                    aria-label={`Retirar la invitación de ${i.email}`}
                  >
                    Retirar
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      )}
      <div className={styles.historial}>
        <h2 className={styles.historialTitulo}>Descargas del catálogo</h2>
        {exportaciones === null ? (
          <p className={styles.caption}>
            No se pudo consultar quién se ha llevado el catálogo. Que no se vea no
            significa que nadie lo haya hecho.
          </p>
        ) : exportaciones.length === 0 ? (
          <p className={styles.caption}>Nadie lo ha descargado todavía.</p>
        ) : (
          <ul className={styles.caption}>
            {exportaciones.slice(0, 10).map((e) => (
              <li key={`${e.eventType}-${e.occurredAt}`}>
                {`${new Date(e.occurredAt).toLocaleString('es-CL')} · ${e.eventType}`}
                {typeof e.detail?.rowCount === 'number' ? ` · ${e.detail.rowCount} filas` : ''}
              </li>
            ))}
          </ul>
        )}
      </div>

      {canManage && (
      <div className={styles.historial}>
        <h2 className={styles.historialTitulo}>Sustituciones</h2>
        {sustituciones === null ? (
          <p className={styles.caption}>
            No se pudo consultar el historial de sustituciones. Que no se vea no
            significa que no haya habido.
          </p>
        ) : sustituciones.length === 0 ? (
          <p className={styles.caption}>Ninguna todavía en esta organización.</p>
        ) : (
          <ul className={styles.caption}>
            {sustituciones.map((s) => (
              <li key={s.id}>
                {`${getRoleLabel(s.role)} · ${new Date(s.performedAt).toLocaleDateString('es-CL')}`}
                {s.reason ? ` · ${s.reason}` : ''}
              </li>
            ))}
          </ul>
        )}
      </div>
      )}

      {canManage && (
        <RevokeConfirmModal
          open={porRevocar !== null}
          personName={porRevocar?.fullName ?? ''}
          organizationName={orgName}
          loading={revocando}
          ofreceSustituir
          onConfirm={confirmarRevocar}
          onCancel={() =>
            cerrarRevocar(() =>
              devolverFoco(disparadorRevocarRef.current, otorgarRef.current),
            )
          }
        />
      )}

      {canManage && sustituyendo && (
        <SubstituteMembership
          membership={sustituyendo}
          onDone={alSustituir}
          onCancel={() => setSustituyendo(null)}
        />
      )}
    </div>
  );
}
