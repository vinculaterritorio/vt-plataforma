/**
 * Primer ingreso sin membresía (C-16). Reclamar el puesto no inventa un rol territorial.
 */
'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@vt/ui';
import { useSession } from '@/contexts/SessionContext';
import { claimPlatform, getPlatformStatus } from '@/services/platform';
import styles from './ClaimPlatformBlock.module.css';

export function ClaimPlatformBlock() {
  const router = useRouter();
  const { session, loading, refreshSession } = useSession();
  const [canClaim, setCanClaim] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  useEffect(() => {
    if (!session || session.platformAdmin) {
      setCanClaim(false);
      setStatusError(null);
      return;
    }
    getPlatformStatus()
      .then((s) => {
        setCanClaim(!s.claimed);
        setStatusError(null);
      })
      .catch(() => {
        setCanClaim(false);
        setStatusError(
          'No se pudo comprobar si el puesto de administración está libre. Recarga la página.',
        );
      });
  }, [session]);

  async function onClaim() {
    setClaiming(true);
    setClaimError(null);
    try {
      await claimPlatform();
      await refreshSession();
      router.replace('/admin');
    } catch (err) {
      setClaimError(
        err instanceof Error ? err.message : 'No se pudo reclamar el puesto.',
      );
    } finally {
      setClaiming(false);
    }
  }

  if (loading || !session) return null;

  if (session.platformAdmin) {
    return (
      <div className={styles.bloque}>
        <p className={styles.texto}>
          Ya administras la plataforma. Crea una organización y asígnate una membresía
          para registrar necesidades. Actuar no inventa un rol.
        </p>
        <Link href="/admin" className={styles.enlace}>
          Ir a Plataforma
        </Link>
      </div>
    );
  }

  if (!canClaim && !statusError && !claimError) return null;

  return (
    <div className={styles.bloque}>
      {canClaim && (
        <p className={styles.texto}>
          Nadie administra la plataforma todavía. Si eres quien la opera, reclama el
          puesto: podrás crear organizaciones y asignar membresías. Guardar no publica.
        </p>
      )}
      {statusError && (
        <p className={styles.error} role="alert">
          {statusError}
        </p>
      )}
      {claimError && (
        <p className={styles.error} role="alert">
          {claimError}
        </p>
      )}
      {canClaim && (
        <Button type="button" loading={claiming} onClick={onClaim}>
          Reclamar administración de la plataforma
        </Button>
      )}
    </div>
  );
}
