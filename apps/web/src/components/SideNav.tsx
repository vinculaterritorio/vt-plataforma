/**
 * Navegación — cada ítem abre una pantalla que habla con el API.
 *
 * VT-UX-PR-001 (P0), «organizar la navegación prioritariamente por tareas y
 * objetivos, no por módulos técnicos»: por eso los rótulos son «Necesidades»,
 * «Desafíos» o «Estructura» y no M03, M04 ni M01. El primero es «Mi trabajo»,
 * que es una tarea y no un objeto.
 *
 * VT-UX-NAV-001 (P0), «mostrar navegación según permisos y relevancia»: la lista
 * se arma con el contexto de la sesión —`hasTenant`, el rol y la capacidad de
 * plataforma— así que nadie ve una puerta que le va a devolver 403. Es cortesía,
 * no control: el control está en el guard del API.
 *
 * ─────────────────────────────────── POR QUÉ HAY GRUPOS, Y POR QUÉ HAY ICONOS
 *
 * Hasta el 13-09-2026 esto era una lista PLANA de dieciséis rótulos de texto,
 * todos del mismo peso y sin una sola marca visual. Dos consecuencias medidas
 * sobre la pantalla real:
 *
 *   · No se podía barrer con la vista. Encontrar «Convenios» exigía LEER, en
 *     orden, los rótulos anteriores. Un icono estable convierte esa lectura en
 *     un reconocimiento, y es la diferencia entre una herramienta que se usa
 *     diez veces al día y una que se sufre.
 *   · Dieciséis destinos sin jerarquía dicen que los dieciséis importan igual, y
 *     no es cierto: «Mi trabajo» es donde se empieza y «Panel de plataforma» es
 *     para tres personas en todo Ñuble.
 *
 * `SideNav.module.css` ya traía una clase `.icon` completa —20px, `currentColor`,
 * `stroke-width: 2`— que NINGÚN elemento usaba. El enganche llevaba tiempo
 * puesto y vacío; esto lo ejerce.
 *
 * **Los grupos son una decisión de producto, y se toma aquí a la vista.** La
 * propia hoja de estilos lo dejó anotado («agrupar o priorizar (…) no la toma
 * una hoja de estilos»). El criterio es el de VT-UX-PR-001 —tarea, no módulo—:
 *
 *   (sin encabezado)  dónde se empieza y con qué identidad
 *   Territorio        lo que el territorio pide y lo que el ecosistema sabe hacer
 *   Ejecución         lo que ya está en marcha y con qué se paga
 *   Gestión           la casa propia: estructura, quién es quién, cómo va
 *   Tu cuenta         la propia persona: quién eres, dónde estás, cómo entras
 *   Plataforma        operar el producto para todos los inquilinos (C-16)
 *
 * Es ratificable: si el dueño reordena, se reordena `GRUPOS` y nada más.
 *
 * ───────────────────────── POR QUÉ ENTRA «TU CUENTA», Y POR QUÉ SIN CONDICIÓN
 *
 * Medido el 14-09-2026 con las tres personas del corpus sobre el producto en
 * marcha: Rodrigo veía trece enlaces, María catorce y Carla diecisiete, y
 * NINGUNO de los diecisiete hablaba de la propia persona. Quien opera el SaaS no
 * tenía dónde ver con qué identidad entró, en qué organización está actuando ni
 * cuándo caduca su sesión. Cerrar sesión existía —el botón de la barra
 * superior—, pero era la única acción sobre uno mismo en todo el producto.
 *
 * Va SIN condición de rol y SIN condición de contexto a propósito. Las otras
 * entradas se esconden porque llevan a un 403; ésta no puede llevar a uno: sólo
 * enseña lo que el servidor YA contestó a `GET /session`, que es la petición que
 * hace posible pintar el menú. Y el caso en el que más falta hace es
 * precisamente el que no tiene contexto: ahí la pantalla dice que no lo hay y por
 * dónde se elige, en vez de dejar a la persona mirando un menú corto sin saber
 * por qué.
 *
 * No se abre un grupo «Configuración». Lo que iría dentro —Membresías,
 * Estructura, Cifras— ya vive en «Gestión», y duplicarlo sería el antipatrón de
 * los módulos bonitos: dos puertas al mismo cuarto obligan a elegir entre dos
 * caminos que no se distinguen. La configuración de la organización se resuelve
 * como bloque DENTRO de `/cuenta`, con enlaces a esas mismas pantallas y una
 * línea que dice qué es cada una.
 *
 * ────────────────────────────── POR QUÉ «SEGURIDAD» VA DENTRO DE «PLATAFORMA»
 *
 * Porque lo que informa es del despliegue entero, no del inquilino: en qué modo
 * está el proveedor de identidad, cuánto dura una sesión, si el atajo de acceso
 * de desarrollo quedó encendido. Eso no lo puede leer un gestor institucional y
 * el guard del API tampoco se lo va a dar. Va después de «Plataforma» y antes
 * del panel porque el orden del grupo va de operar (personas, altas) a observar
 * (postura, cifras).
 *
 * `/admin` empareja con `p === '/admin'` y no por prefijo, así que abrir
 * `/admin/seguridad` no deja dos entradas marcadas como activas.
 *
 * **Iconografía Lucide** por CLAUDE.md. La ratificación del set es P-20 y sigue
 * abierta: aquí se CITA, no se decide. Si P-20 cierra con otro set, lo que
 * cambia es el `import` y el campo `icono` de cada entrada.
 *
 * El icono es DECORATIVO y va con `aria-hidden`: el nombre accesible del enlace
 * es su rótulo, que sigue visible. Un icono nunca queda solo — el color y la
 * forma no son los únicos portadores de significado.
 */

'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Banknote,
  BookOpen,
  Building2,
  ChartColumn,
  CircleUser,
  ClipboardList,
  Eye,
  FileCheck,
  FolderTree,
  FolderKanban,
  Gauge,
  GraduationCap,
  LayoutDashboard,
  MapPinned,
  Library,
  Network,
  Plus,
  Settings,
  ShieldCheck,
  Signature,
  Target,
  UserCheck,
  UserCog,
  Users,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { useSession } from '@/contexts/SessionContext';
// Reintroducido a mano: el auto-merge se comio este import junto con la entrada de
// Membresias. Medido sobre el arbol mezclado: 16 href y CERO /memberships.
import {
  canManageMemberships,
  canRegisterNeed,
  canSeeMembershipsNav,
  puedeVerCifrasDelTerritorio,
  puedeVerProcesosDeLaRegion,
} from '@/services/roles';
import { EnlaceAccion } from './EnlaceAccion';
import styles from './SideNav.module.css';

interface Entrada {
  href: string;
  label: string;
  icono: LucideIcon;
  match: (_pathname: string) => boolean;
  // Del remoto. Hoy NINGUN item lo pone: el campo y la clase .linkCta existen y
  // no los ejerce nada. Se conserva porque es el enganche para destacar una
  // entrada, pero que conste que entra sin uso y sin prueba.
  isCta?: boolean;
}

interface Grupo {
  /** `null` = sin encabezado. Sólo el primer grupo puede no tenerlo. */
  titulo: string | null;
  entradas: Entrada[];
}

export function SideNav({
  placement = 'side',
}: {
  placement?: 'side' | 'bottom';
}) {
  const pathname = usePathname();
  const { session } = useSession();
  const role = session?.activeContext?.role;
  const platformAdmin = Boolean(session?.platformAdmin);
  /* El nombre que se enseña al pie: el del contexto activo, o el de la
     organización en la que se está actuando si hay un act-as en curso. */
  const nombreDelContexto =
    session?.actingOrganization?.organizationName ??
    session?.activeContext?.organizationName ??
    null;
  // «¿Le enseño la entrada?», que NO es «¿puede gestionar?». El porqué, y el
  // caso en que las dos respuestas difieren, están en `canSeeMembershipsNav`.
  const showMemberships = canSeeMembershipsNav(role, platformAdmin);
  const hasTenant = Boolean(
    session?.activeContext?.organizationId || session?.actingOrganization?.organizationId,
  );
  // #331: la bandeja de procesos de la región la ve el gobierno regional —
  // gestor_regional en una organización `estado` (I-2/I-3/I-4). Cortesía, no
  // control: la relación de observación vigente la exige el servidor, y sin
  // ella la entrada lleva a una pantalla que lo dice con la frase del API.
  const showProcesosDeLaRegion = puedeVerProcesosDeLaRegion(
    role,
    session?.activeContext?.organizationKind,
  );
  // #332 pieza D: las cifras del territorio, para el gobierno regional y la
  // plataforma (I-11). Cortesía también: la relación vigente la exige el API.
  const showCifrasDelTerritorio = puedeVerCifrasDelTerritorio(
    role,
    session?.activeContext?.organizationKind,
    platformAdmin,
  );

  const grupos: Grupo[] = [
    {
      titulo: null,
      entradas: [
        // OPCION 1 del merge: '/' es la landing publica que trae el remoto, y la home
        // de trabajo vive en /mi-trabajo (app/(protected)/mi-trabajo/page.tsx). Antes las
        // dos resolvian a '/' y la pantalla de trabajo se quedaba sin URL.
        {
          href: '/mi-trabajo',
          label: 'Mi trabajo',
          icono: LayoutDashboard,
          match: (p: string) => p === '/mi-trabajo',
        },
        ...(!hasTenant
          ? [
              {
                href: '/contexto',
                label: 'Elegir contexto',
                icono: Building2,
                match: (p: string) => p.startsWith('/contexto'),
              },
            ]
          : []),
      ],
    },
    {
      titulo: 'Territorio',
      entradas: [
        {
          href: '/needs',
          label: 'Necesidades',
          icono: ClipboardList,
          match: (p: string) => p.startsWith('/needs'),
        },
        {
          href: '/challenges',
          label: 'Desafíos',
          icono: Target,
          match: (p: string) => p.startsWith('/challenges'),
        },
        ...(showProcesosDeLaRegion
          ? [
              {
                // #331: los procesos (matches) de la región, en la profundidad
                // que fijan I-10 e I-34: sólo los que llegaron a invitación, con
                // recuentos small-N. Va pegado a Desafíos porque habla de lo
                // mismo —lo que el territorio puso en marcha—, vista desde el
                // territorio y no desde la organización dueña.
                href: '/procesos',
                label: 'Procesos de la región',
                icono: Eye,
                match: (p: string) => p.startsWith('/procesos'),
              },
            ]
          : []),
        ...(showCifrasDelTerritorio
          ? [
              {
                // #332 pieza D: M-03, M-04 y M-05 por región y mes, con
                // small-N. Va tras Procesos porque es la misma mirada —el
                // territorio desde fuera de cada organización—, ya agregada.
                href: '/territorio/cifras',
                label: 'Cifras del territorio',
                icono: MapPinned,
                match: (p: string) => p.startsWith('/territorio/cifras'),
              },
            ]
          : []),
        ...(hasTenant
          ? [
              {
                href: '/capabilities',
                label: 'Capacidades',
                icono: Wrench,
                match: (p: string) => p.startsWith('/capabilities'),
              },
              {
                // El directorio del ecosistema: quien hay y con quien se puede
                // trabajar. Va aqui, pegado a Capacidades, porque las dos responden
                // la misma pregunta -quien esta fuera y que sabe hacer-.
                //
                // Es ademas la unica puerta al sujeto «organizacion» de la
                // pre-evaluacion de M13 (RF-005). Sin entrada en el menu solo se
                // llegaba tecleando la direccion, que para una persona equivale a
                // que no exista.
                href: '/organizations',
                label: 'Organizaciones',
                icono: Building2,
                match: (p: string) => p.startsWith('/organizations'),
              },
            ]
          : []),
      ],
    },
    {
      titulo: 'Ejecución',
      entradas: hasTenant
        ? [
            {
              href: '/red',
              label: 'Red de vínculos',
              icono: Network,
              match: (p: string) => p.startsWith('/red'),
            },
            {
              href: '/projects',
              label: 'Proyectos',
              icono: FolderKanban,
              match: (p: string) => p.startsWith('/projects'),
            },
            {
              href: '/agreements',
              label: 'Convenios',
              icono: FileCheck,
              match: (p: string) => p.startsWith('/agreements'),
            },
            {
              // El catalogo lo CONSULTAN todas las organizaciones; solo la
              // Secretaria Tecnica ve los formularios de alta, y eso lo decide la
              // propia pantalla. Aqui no va condicion de rol, solo contexto.
              href: '/funding',
              label: 'Financiamiento',
              icono: Banknote,
              match: (p: string) => p.startsWith('/funding'),
            },
            {
              href: '/internships',
              label: 'Prácticas y tesis',
              icono: GraduationCap,
              match: (p: string) => p.startsWith('/internships'),
            },
            {
              href: '/training',
              label: 'Formación',
              icono: BookOpen,
              match: (p: string) => p.startsWith('/training'),
            },
            {
              href: '/knowledge',
              label: 'Conocimiento',
              icono: Library,
              match: (p: string) => p.startsWith('/knowledge'),
            },
          ]
        : [],
    },
    {
      titulo: 'Gestión',
      entradas: [
        ...(hasTenant
          ? [
              {
                // La estructura interna: facultad, departamento, laboratorio
                // (VT-M01-RF-002). Va aqui y no bajo Membresias porque VERLA es de
                // cualquiera con contexto -hace falta para saber a que unidad
                // pertenece algo-, mientras que Membresias solo aparece a quien
                // gestiona. Ordenarla sigue siendo de quien gestiona, y de eso se
                // encarga la propia pantalla.
                href: '/units',
                label: 'Estructura',
                icono: Network,
                match: (p: string) => p.startsWith('/units'),
              },
            ]
          : []),
        // Reintroducido a mano tras el auto-merge, que borro esta entrada en silencio.
        // Sin ella /memberships no tiene ninguna puerta de menu y ningun control lo
        // caza: probe-rutas.mjs mira enlaces que apuntan a nada, no entradas que faltan,
        // y los specs entran a /memberships por URL directa.
        ...(showMemberships
          ? [
              {
                href: '/memberships',
                label: 'Membresías',
                icono: Users,
                match: (p: string) => p.startsWith('/memberships'),
              },
            ]
          : []),
        /*
         * `/admin/memberships` no tenía puerta de menú: sólo se llegaba
         * tecleando la dirección (QA de #255). Se ofrece a quien el API deja
         * usarla —`membership.manage`, gestor institucional o gestor regional
         * en el contexto activo— y a nadie más: con `canManageMemberships`, no
         * con `canSeeMembershipsNav`, que a propósito también se la enseña a
         * plataforma sin rol para explicarle cómo salir, y esa explicación ya
         * vive en `/memberships`.
         */
        ...(canManageMemberships(role, platformAdmin)
          ? [
              {
                href: '/admin/memberships',
                label: 'Administrar membresías',
                icono: UserCheck,
                match: (p: string) => p.startsWith('/admin/memberships'),
              },
            ]
          : []),
        ...(hasTenant
          ? [
              {
                href: '/indicators',
                label: 'Cifras de operación',
                icono: ChartColumn,
                match: (p: string) => p.startsWith('/indicators'),
              },
            ]
          : []),
      ],
    },
    {
      titulo: 'Tu cuenta',
      // Sin condición: `/cuenta` no puede devolver 403 porque no pide nada que la
      // sesión no traiga ya. El porqué largo está en la cabecera del archivo.
      entradas: [
        {
          href: '/cuenta',
          label: 'Cuenta y sesión',
          icono: CircleUser,
          match: (p: string) => p.startsWith('/cuenta'),
        },
      ],
    },
    {
      titulo: 'Plataforma',
      entradas: platformAdmin
        ? [
            {
              href: '/admin/users',
              label: 'Personas',
              icono: UserCog,
              match: (p: string) => p.startsWith('/admin/users'),
            },
            {
              href: '/admin/organizations',
              label: 'Organizaciones',
              icono: Building2,
              match: (p: string) => p.startsWith('/admin/organizations'),
            },
            {
              // #314 G4c: firmar la fórmula de un indicador es `platform.admin`
              // (la fórmula acordada lo es para todo el ecosistema). Va con
              // las de operar, antes de las de observar.
              href: '/admin/indicadores',
              label: 'Firma de indicadores',
              icono: Signature,
              match: (p: string) => p.startsWith('/admin/indicadores'),
            },
            {
              // #423 (S-014): crear y mover categorías. Escribir el árbol es
              // platform.admin; el enlace sólo sale en este bloque.
              href: '/admin/taxonomia',
              label: 'Taxonomía',
              icono: FolderTree,
              match: (p: string) => p.startsWith('/admin/taxonomia'),
            },
            {
              href: '/admin',
              label: 'Plataforma',
              icono: Settings,
              match: (p: string) => p === '/admin',
            },
            {
              // Postura de acceso del despliegue: modo del proveedor de
              // identidad, duración de la sesión, propiedades de la cookie y si
              // el atajo de acceso de desarrollo quedó encendido. No configura
              // nada; informa. Y dice también lo que NO puede afirmar —el
              // segundo factor lo administra el proveedor, no esta plataforma—,
              // que es la mitad que un panel de seguridad suele callarse.
              href: '/admin/seguridad',
              label: 'Seguridad',
              icono: ShieldCheck,
              match: (p: string) => p.startsWith('/admin/seguridad'),
            },
            {
              // 313 lineas que trae el remoto y que hasta aqui no tenian NINGUNA puerta
              // de menu: solo se llegaba tecleando la direccion. Entra sin prueba -no
              // hay e2e ni unitaria del panel, ni cita VT-*-, y por eso el enlace es lo
              // unico que lo hace alcanzable. La pantalla exige PLATFORM_ADMIN, asi que
              // va dentro de este bloque; el control sigue estando en el guard del API.
              href: '/admin/dashboard',
              label: 'Panel de plataforma',
              icono: Gauge,
              match: (p: string) => p.startsWith('/admin/dashboard'),
            },
          ]
        : [],
    },
  ];

  // Un encabezado de grupo sin entradas debajo es una promesa vacía: quien no
  // tiene contexto vería «Ejecución» y nada. Se cae el grupo entero, no sólo sus
  // enlaces.
  const visibles = grupos.filter((g) => g.entradas.length > 0);

  const enlace = (item: Entrada) => {
    const Icono = item.icono;
    return (
      <Link
        key={item.href}
        href={item.href}
        title={item.label}
        aria-current={item.match(pathname) ? 'page' : undefined}
        className={`${styles.link} ${item.match(pathname) ? styles.active : ''} ${item.isCta ? styles.linkCta : ''}`}
      >
        <Icono className={styles.icon} aria-hidden="true" focusable="false" />
        <span>{item.label}</span>
      </Link>
    );
  };

  /*
   * En la tira inferior del móvil NO hay encabezados de grupo: son dieciséis
   * destinos en una barra que se desplaza de lado, y meter títulos ahí añade
   * paradas que no llevan a ninguna parte. Se aplanan los grupos conservando su
   * orden, que ya es la priorización.
   */
  if (placement === 'bottom') {
    return (
      <nav className={styles.bottom} aria-label="Principal móvil">
        {visibles.flatMap((g) => g.entradas).map(enlace)}
      </nav>
    );
  }

  /*
   * LA ACCIÓN PRIMARIA, Y POR QUÉ VA GATEADA.
   *
   * La dirección 40 abre el nav con «Registrar necesidad» como botón primario y
   * lo describe «siempre visible». Aquí va condicionado a `canRegisterNeed`, y
   * la diferencia no es cosmética: quien registra necesidades es la industria
   * (`representante_empresarial`); una gestora institucional que pulsara ese
   * botón llegaría a `/needs/new` para que el API le contestara
   * `VT_AUTH_FORBIDDEN`. Un llamado a la acción que termina en un 403 es
   * exactamente la pantalla que promete lo que el servidor niega.
   *
   * El diseño se escribió mirando a la persona de VS-01, que sí puede. Con tres
   * roles en producción, «siempre» deja de significar lo mismo.
   *
   * #333 (I-4): y con el rol no basta. Registra una EMPRESA: el tipo de la
   * organización del contexto lo manda el servidor en la sesión, y si no viene
   * (un API anterior) el botón no se pinta.
   */
  const puedeRegistrar = canRegisterNeed(role, session?.activeContext?.organizationKind);

  return (
    <nav className={styles.nav} aria-label="Principal">
      {puedeRegistrar && (
        <div className={styles.cta}>
          <EnlaceAccion href="/needs/new" variante="primario" bloque>
            <Plus className={styles.icon} aria-hidden="true" focusable="false" />
            {/* En `<span>` y no suelto: en el riel de 64px el rótulo se recorta
                visualmente y el nodo de texto no se puede seleccionar con CSS. */}
            <span>Registrar necesidad</span>
          </EnlaceAccion>
        </div>
      )}
      {visibles.map((grupo, i) => (
        <div
          key={grupo.titulo ?? '__inicio'}
          className={styles.grupo}
          // Un grupo con título es una sección navegable de verdad para quien usa
          // lector de pantalla: puede saltar de «Territorio» a «Gestión» sin
          // recorrer los seis enlaces de en medio.
          role={grupo.titulo ? 'group' : undefined}
          aria-labelledby={grupo.titulo ? `nav-grupo-${i}` : undefined}
        >
          {grupo.titulo && (
            <h2 id={`nav-grupo-${i}`} className={styles.grupoTitulo}>
              {grupo.titulo}
            </h2>
          )}
          {grupo.entradas.map(enlace)}
        </div>
      ))}
      {/*
        * LA TARJETA DEL PIE — de la dirección 40, y sostiene una regla de producto.
        *
        * «Cambiar de contexto recalcula permisos ya autorizados; no otorga
        * nuevos» está en CLAUDE.md y hasta ahora sólo se decía en el
        * `aria-label` del chip de la barra: quien mira la pantalla no lo leía en
        * ninguna parte. Con dos y tres membresías por persona, saber de QUÉ
        * organización son los datos que tienes delante no es un adorno.
        *
        * No se pinta sin contexto: sin él no hay organización que nombrar, y
        * rellenarlo con un genérico sería decir algo que no se sabe.
        */}
      {nombreDelContexto && (
        <p className={styles.contextoAlPie}>
          {/*
            * La raya y no un punto: «Agrícola Las Vegas Ltda.» ya termina en
            * punto, y la primera versión de esta frase pintaba «Ltda..». Recortar
            * el punto final del nombre no es opción —es la razón social— así que
            * lo que cambia es la puntuación de la frase, que sí es nuestra.
            */}
          Estás viendo datos de <strong>{nombreDelContexto}</strong> — cambiar de
          contexto recalcula tus permisos; no te da ninguno nuevo.
        </p>
      )}
    </nav>
  );
}
