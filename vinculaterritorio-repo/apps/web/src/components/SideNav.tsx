/**
 * Navegación — cada ítem abre una pantalla que habla con el API.
 * Iconos Lucide provisionales (L-023). El color nunca es el único portador.
 */

'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BarChart3,
  Building2,
  ClipboardList,
  Layers,
  MapPin,
  UserCog,
  Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useSession } from '@/contexts/SessionContext';
import { canManageMemberships } from '@/services/roles';
import { workingOrganization } from '@/services/session';
import styles from './SideNav.module.css';

const ICONS: Record<string, LucideIcon> = {
  '/contexto': MapPin,
  '/needs': ClipboardList,
  '/challenges': Layers,
  '/indicators': BarChart3,
  '/admin/memberships': Users,
  '/admin/users': UserCog,
  '/admin': Building2,
};

export function SideNav({
  placement = 'side',
}: {
  placement?: 'side' | 'bottom';
}) {
  const pathname = usePathname();
  const { session } = useSession();
  const platformAdmin = Boolean(session?.platformAdmin);
  const org = workingOrganization(session);
  const hasTenant = Boolean(
    session?.activeContext?.organizationId || session?.actingOrganization?.organizationId,
  );
  const manageMemberships = canManageMemberships(org?.role, platformAdmin) && hasTenant;

  const items: {
    href: string;
    label: string;
    match: (_pathname: string) => boolean;
    mobile?: boolean;
  }[] = [
    ...(!hasTenant
      ? [
          {
            href: '/contexto',
            label: 'Elegir contexto',
            match: (p: string) => p.startsWith('/contexto'),
            mobile: true,
          },
        ]
      : []),
    {
      href: '/needs',
      label: 'Necesidades',
      match: (p: string) => p.startsWith('/needs') || p === '/mi-trabajo',
      mobile: true,
    },
    {
      href: '/challenges',
      label: 'Desafíos',
      match: (p: string) => p.startsWith('/challenges'),
      mobile: true,
    },
    ...(hasTenant
      ? [
          {
            href: '/indicators',
            label: 'Cifras de operación',
            match: (p: string) => p.startsWith('/indicators'),
            mobile: false,
          },
        ]
      : []),
    ...(manageMemberships
      ? [
          {
            href: '/admin/memberships',
            label: 'Membresías',
            match: (p: string) => p.startsWith('/admin/memberships'),
            mobile: false,
          },
        ]
      : []),
    ...(platformAdmin
      ? [
          {
            href: '/admin/users',
            label: 'Personas',
            match: (p: string) => p.startsWith('/admin/users'),
            mobile: false,
          },
          {
            href: '/admin',
            label: 'Plataforma',
            match: (p: string) => p === '/admin',
            mobile: true,
          },
        ]
      : []),
  ];

  const visible = placement === 'bottom' ? items.filter((item) => item.mobile) : items;

  return (
    <nav
      className={placement === 'bottom' ? styles.bottom : styles.nav}
      aria-label={placement === 'bottom' ? 'Principal móvil' : 'Principal'}
    >
      {visible.map((item) => {
        const Icon = ICONS[item.href];
        const current = item.match(pathname);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`${styles.link} ${current ? styles.active : ''}`}
            aria-current={current ? 'page' : undefined}
          >
            {Icon ? <Icon className={styles.icon} aria-hidden="true" strokeWidth={1.5} /> : null}
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
