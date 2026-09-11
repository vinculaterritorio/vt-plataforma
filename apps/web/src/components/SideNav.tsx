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
 */

'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSession } from '@/contexts/SessionContext';
// Reintroducido a mano: el auto-merge se comio este import junto con la entrada de
// Membresias. Medido sobre el arbol mezclado: 16 href y CERO /memberships.
import { canSeeMembershipsNav } from '@/services/roles';
import styles from './SideNav.module.css';

export function SideNav({
  placement = 'side',
}: {
  placement?: 'side' | 'bottom';
}) {
  const pathname = usePathname();
  const { session } = useSession();
  const role = session?.activeContext?.role;
  const platformAdmin = Boolean(session?.platformAdmin);
  // «¿Le enseño la entrada?», que NO es «¿puede gestionar?». El porqué, y el
  // caso en que las dos respuestas difieren, están en `canSeeMembershipsNav`.
  const showMemberships = canSeeMembershipsNav(role, platformAdmin);
  const hasTenant = Boolean(
    session?.activeContext?.organizationId || session?.actingOrganization?.organizationId,
  );

  const items: {
    href: string;
    label: string;
    match: (_pathname: string) => boolean;
    // Del remoto. Hoy NINGUN item lo pone: el campo y la clase .linkCta existen y
    // no los ejerce nada. Se conserva porque es el enganche para destacar una
    // entrada, pero que conste que entra sin uso y sin prueba.
    isCta?: boolean;
  }[] = [
    // OPCION 1 del merge: '/' es la landing publica que trae el remoto, y la home
    // de trabajo vive en /mi-trabajo (app/(protected)/mi-trabajo/page.tsx). Antes las
    // dos resolvian a '/' y la pantalla de trabajo se quedaba sin URL.
    { href: '/mi-trabajo', label: 'Mi trabajo', match: (p: string) => p === '/mi-trabajo' },
    ...(!hasTenant
      ? [
          {
            href: '/contexto',
            label: 'Elegir contexto',
            match: (p: string) => p.startsWith('/contexto'),
          },
        ]
      : []),
    {
      href: '/needs',
      label: 'Necesidades',
      match: (p: string) => p.startsWith('/needs'),
    },
    {
      href: '/challenges',
      label: 'Desafíos',
      match: (p: string) => p.startsWith('/challenges'),
    },
    ...(hasTenant
      ? [
          {
            href: '/capabilities',
            label: 'Capacidades',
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
            match: (p: string) => p.startsWith('/organizations'),
          },
          {
            // La estructura interna: facultad, departamento, laboratorio
            // (VT-M01-RF-002). Va aqui y no bajo Membresias porque VERLA es de
            // cualquiera con contexto -hace falta para saber a que unidad
            // pertenece algo-, mientras que Membresias solo aparece a quien
            // gestiona. Ordenarla sigue siendo de quien gestiona, y de eso se
            // encarga la propia pantalla.
            href: '/units',
            label: 'Estructura',
            match: (p: string) => p.startsWith('/units'),
          },
          {
            href: '/projects',
            label: 'Proyectos',
            match: (p: string) => p.startsWith('/projects'),
          },
          {
            href: '/agreements',
            label: 'Convenios',
            match: (p: string) => p.startsWith('/agreements'),
          },
          {
            // El catalogo lo CONSULTAN todas las organizaciones; solo la
            // Secretaria Tecnica ve los formularios de alta, y eso lo decide la
            // propia pantalla. Aqui no va condicion de rol, solo contexto.
            href: '/funding',
            label: 'Financiamiento',
            match: (p: string) => p.startsWith('/funding'),
          },
          {
            href: '/internships',
            label: 'Prácticas y tesis',
            match: (p: string) => p.startsWith('/internships'),
          },
          {
            href: '/training',
            label: 'Formación',
            match: (p: string) => p.startsWith('/training'),
          },
          {
            href: '/knowledge',
            label: 'Conocimiento',
            match: (p: string) => p.startsWith('/knowledge'),
          },
          {
            href: '/indicators',
            label: 'Cifras de operación',
            match: (p: string) => p.startsWith('/indicators'),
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
            match: (p: string) => p.startsWith('/memberships'),
          },
        ]
      : []),
    ...(platformAdmin
      ? [
          {
            href: '/admin/users',
            label: 'Personas',
            match: (p: string) => p.startsWith('/admin/users'),
          },
          {
            href: '/admin',
            label: 'Plataforma',
            match: (p: string) => p === '/admin',
          },
          {
            // 313 lineas que trae el remoto y que hasta aqui no tenian NINGUNA puerta
            // de menu: solo se llegaba tecleando la direccion. Entra sin prueba -no
            // hay e2e ni unitaria del panel, ni cita VT-*-, y por eso el enlace es lo
            // unico que lo hace alcanzable. La pantalla exige PLATFORM_ADMIN, asi que
            // va dentro de este bloque; el control sigue estando en el guard del API.
            href: '/admin/dashboard',
            label: 'Panel de plataforma',
            match: (p: string) => p.startsWith('/admin/dashboard'),
          },
        ]
      : []),
  ];

  return (
    <nav
      className={placement === 'bottom' ? styles.bottom : styles.nav}
      aria-label={placement === 'bottom' ? 'Principal móvil' : 'Principal'}
    >
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          className={`${styles.link} ${item.match(pathname) ? styles.active : ''} ${item.isCta ? styles.linkCta : ''}`}
        >
          <span>{item.label}</span>
        </Link>
      ))}
    </nav>
  );
}
