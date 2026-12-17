/**
 * Registrar una necesidad territorial (#005, US1) — el formulario del canal:
 * título, comuna de catálogo, sector, tipo de beneficiario, urgencia, texto
 * del problema y correo de la organización (FR-001, FR-016), con el deseo de
 * visibilidad aparte (FR-003) y la declaración de consentimiento (FR-020).
 *
 * QUIÉN: entra con la cuenta ya vinculada a su organización territorial y el
 * `organizationId` lo pone la SESIÓN, no el cliente (FR-006): esta página no
 * manda ni muestra la organización, y lo que el formulario envía es sólo lo
 * que la persona escribe. Si la sesión no es territorial la vista NO se
 * ofrece: responde como si la ruta no existiera, sin fuga de existencia —
 * nadie puede sondear si el canal está ahí.
 *
 * GUARDAR ≠ PUBLICAR (constitución): el borrador nace privado aunque el deseo
 * diga otra cosa; quien valida fija la visibilidad.
 */

'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { notFound } from 'next/navigation';
import { Button, Checkbox, Combobox, Input, Textarea } from '@vt/ui';
import { useSession } from '@/contexts/SessionContext';
import { workingOrganization } from '@/services/session';
import { canUseCanalTerritorial } from '@/services/roles';
import { PageHeader } from '@/components/PageHeader';
import { Cargando } from '@/components/Cargando';
import { FalloDeCarga } from '@/components/FalloDeCarga';
import { SelectorRegionComuna } from '@/components/SelectorRegionComuna';
import { crearNecesidadDelCanal } from '@/services/canal-territorial';
import { getSectoresDelCanal, type SectorDelCanal } from '@/services/territorio';
import type { NeedVisibility } from '@/services/needs';
import styles from './page.module.css';

/** La declaración que el formulario exige marcada (FR-020), palabra por palabra. */
const DECLARACION_DEL_CANAL =
  'Declaro que esta información se entrega para gestionar necesidades territoriales en VinculaTerritorio y puedo solicitar su actualización o eliminación';

const DESEOS_DE_VISIBILIDAD: Array<{ value: NeedVisibility; label: string }> = [
  { value: 'private', label: 'Privada' },
  { value: 'ecosystem', label: 'Del ecosistema' },
  { value: 'public', label: 'Pública' },
];

const ES_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const BENEFICIARIOS = [
  { value: 'personas', label: 'Personas' },
  { value: 'familias', label: 'Familias' },
  { value: 'organizaciones', label: 'Organizaciones' },
  { value: 'territorio', label: 'El territorio' },
] as const;

const URGENCIAS = [
  { value: 'baja', label: 'Baja' },
  { value: 'media', label: 'Media' },
  { value: 'alta', label: 'Alta' },
] as const;

interface ValoresDelCanal {
  title: string;
  description: string;
  territory: string | null;
  communeCut?: string | null;
  sectorCode: string;
  beneficiaryKind: '' | (typeof BENEFICIARIOS)[number]['value'];
  urgency: '' | (typeof URGENCIAS)[number]['value'];
  contactEmail: string;
  desiredVisibility: '' | NeedVisibility;
}

/** Qué falta para poder enviar, dicho campo a campo (FR-001, FR-016, FR-020). */
function validar(v: ValoresDelCanal, declara: boolean): string | null {
  if (!v.communeCut) return 'Elige la comuna del listado.';
  if (!v.title.trim()) return 'Escribe un título para este registro.';
  if (!v.sectorCode) return 'Elige el sector del listado.';
  if (!v.beneficiaryKind) return 'Elige el tipo de beneficiario.';
  if (!v.urgency) return 'Elige la urgencia.';
  if (!v.description.trim()) return 'Cuenta el problema con tus palabras.';
  if (!v.contactEmail.trim()) return 'Escribe el correo de tu organización.';
  if (!ES_CORREO.test(v.contactEmail.trim()))
    return 'El correo de tu organización no tiene forma de correo. Revísalo.';
  if (!declara) return 'Marca la declaración para poder enviar.';
  return null;
}

export default function NuevaNecesidadTerritorialPage() {
  const router = useRouter();
  const { session, loading } = useSession();
  const [valores, setValores] = useState<ValoresDelCanal>({
    title: '',
    description: '',
    territory: null,
    sectorCode: '',
    beneficiaryKind: '',
    urgency: '',
    contactEmail: '',
    desiredVisibility: '',
  });
  const [declara, setDeclara] = useState(false);
  const [sectores, setSectores] = useState<SectorDelCanal[] | null>(null);
  const [sinSectores, setSinSectores] = useState(false);
  /*
   * La clave representa EL ENVÍO, no la llamada: una por montaje del
   * formulario (#005, T009/T011). El reintento reutiliza la misma clave y el
   * servidor devuelve el borrador ya creado en vez de una ráfaga.
   */
  const [idempotencyKey] = useState(() => globalThis.crypto.randomUUID());
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [campoRechazado, setCampoRechazado] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    getSectoresDelCanal()
      .then((data) => {
        if (vigente) setSectores(data);
      })
      .catch(() => {
        if (vigente) setSinSectores(true);
      });
    return () => {
      vigente = false;
    };
  }, []);

  // Sólo la PRIMERA carga de sesión tapa (#311), mismo criterio que needs/new.
  if (loading && !session) {
    return <Cargando />;
  }

  const org = workingOrganization(session);
  if (!org || !canUseCanalTerritorial(org.role, org.organizationKind)) {
    // Sin fuga de existencia: para quien no es territorial esta ruta no está.
    notFound();
  }

  const faltante = validar(valores, declara);

  async function alEnviar(e: FormEvent) {
    e.preventDefault();
    if (enviando) return;
    const pendiente = validar(valores, declara);
    if (pendiente) {
      setError(pendiente);
      return;
    }
    setEnviando(true);
    setError(null);
    setCampoRechazado(null);
    try {
      const creada = await crearNecesidadDelCanal(
        {
          title: valores.title.trim(),
          description: valores.description,
          communeCut: valores.communeCut!,
          sectorCode: valores.sectorCode,
          beneficiaryKind: valores.beneficiaryKind as 'personas' | 'familias' | 'organizaciones' | 'territorio',
          urgency: valores.urgency as 'baja' | 'media' | 'alta',
          contactEmail: valores.contactEmail.trim(),
          // Sólo se llega aquí con la declaración marcada (validar lo exige).
          consent: true,
          ...(valores.desiredVisibility
            ? { desiredVisibility: valores.desiredVisibility }
            : {}),
        },
        idempotencyKey,
      );
      router.push(`/needs/${creada.id}`);
    } catch (err) {
      const detalle = err as { message?: string; details?: Array<{ field?: string }> };
      setCampoRechazado(detalle.details?.[0]?.field ?? null);
      setError(
        detalle.message ?? 'No se pudo enviar el registro. Revisa tu conexión e intenta nuevamente.',
      );
      setEnviando(false);
    }
  }

  return (
    <div className={styles.page}>
      <PageHeader
        organizacion={org.organizationName}
        titulo="Registrar necesidad territorial"
        bajada={`Se guarda como borrador privado de ${org.organizationName}. Guardar no publica: quien valide decide la visibilidad.`}
      />

      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}

      <section className={styles.paso} aria-labelledby="paso-formulario">
        <h2 id="paso-formulario" className={styles.pasoTitulo}>
          <span className={styles.pasoNumero}>Canal territorial</span> Cuenta el problema
        </h2>
        <p className={styles.pasoAyuda}>
          Con los datos a mano se completa en pocos minutos. El texto se conserva tal
          cual: ni este formulario ni el asistente lo reescriben.
        </p>

        <form className={styles.form} onSubmit={(e) => void alEnviar(e)} noValidate>
          <SelectorRegionComuna
            id="canal"
            modo="alta"
            comunaObligatoria
            value={{ territory: valores.territory, communeCut: valores.communeCut }}
            onCambio={(parcial) =>
              setValores((prev) => ({ ...prev, ...parcial }))
            }
            campoRechazado={campoRechazado}
          />

          <div className={styles.campo}>
            <Input
              id="canal-titulo"
              label="Título"
              value={valores.title}
              error={campoRechazado === 'title' ? 'Revisa este campo.' : undefined}
              aria-describedby="canal-titulo-ayuda"
              onChange={(e) => setValores((prev) => ({ ...prev, title: e.target.value }))}
            />
            <p id="canal-titulo-ayuda" className={styles.ayuda}>
              Un nombre corto del problema. El texto de abajo se guarda tal cual.
            </p>
          </div>

          <div className={styles.campo}>
            {sinSectores ? (
              <FalloDeCarga
                tono="nota"
                que="No se pudieron cargar los sectores."
                onReintentar={() => {
                  setSinSectores(false);
                  void getSectoresDelCanal()
                    .then(setSectores)
                    .catch(() => setSinSectores(true));
                }}
              />
            ) : (
              <Combobox
                id="canal-sector"
                label="Sector"
                placeholder={sectores ? 'Selecciona un sector' : 'Cargando sectores…'}
                value={valores.sectorCode}
                onValueChange={(sectorCode) => setValores((prev) => ({ ...prev, sectorCode }))}
                options={(sectores ?? []).map((s) => ({ value: s.code, label: s.name }))}
                disabled={!sectores}
                error={campoRechazado === 'sectorCode' ? 'Revisa este campo.' : undefined}
                aria-describedby="canal-sector-ayuda"
              />
            )}
            <p id="canal-sector-ayuda" className={styles.ayuda}>
              El sector clasifica el problema: lo elige tu organización del listado oficial.
            </p>
          </div>

          <div className={styles.campo}>
            <Combobox
              id="canal-beneficiario"
              label="Tipo de beneficiario"
              placeholder="Selecciona a quién afecta"
              value={valores.beneficiaryKind}
              onValueChange={(beneficiaryKind) =>
                setValores((prev) => ({
                  ...prev,
                  beneficiaryKind: beneficiaryKind as ValoresDelCanal['beneficiaryKind'],
                }))
              }
              options={[...BENEFICIARIOS]}
              error={campoRechazado === 'beneficiaryKind' ? 'Revisa este campo.' : undefined}
              aria-describedby="canal-beneficiario-ayuda"
            />
            <p id="canal-beneficiario-ayuda" className={styles.ayuda}>
              Personas, familias, organizaciones o el territorio en general.
            </p>
          </div>

          <div className={styles.campo}>
            <Combobox
              id="canal-urgencia"
              label="Urgencia"
              placeholder="Selecciona la urgencia"
              value={valores.urgency}
              onValueChange={(urgency) =>
                setValores((prev) => ({ ...prev, urgency: urgency as ValoresDelCanal['urgency'] }))
              }
              options={[...URGENCIAS]}
              error={campoRechazado === 'urgency' ? 'Revisa este campo.' : undefined}
              aria-describedby="canal-urgencia-ayuda"
            />
            <p id="canal-urgencia-ayuda" className={styles.ayuda}>
              Baja, media o alta. Quien valida puede pedir más antecedentes después.
            </p>
          </div>

          <div className={styles.campo}>
            <Textarea
              id="canal-texto"
              label="El problema, con tus palabras"
              value={valores.description}
              rows={6}
              error={campoRechazado === 'description' ? 'Revisa este campo.' : undefined}
              helpText="Qué pasa, a quién afecta y desde cuándo. Este texto es el registro: se guarda verbatim."
              onChange={(e) => setValores((prev) => ({ ...prev, description: e.target.value }))}
            />
          </div>

          <div className={styles.campo}>
            <Input
              id="canal-correo"
              label="Correo de tu organización"
              type="email"
              value={valores.contactEmail}
              error={campoRechazado === 'contactEmail' ? 'Revisa este campo.' : undefined}
              aria-describedby="canal-correo-ayuda"
              onChange={(e) => setValores((prev) => ({ ...prev, contactEmail: e.target.value }))}
            />
            <p id="canal-correo-ayuda" className={styles.ayuda}>
              El correo institucional identifica este registro.
            </p>
          </div>

          <div className={styles.campo}>
            <Combobox
              id="canal-visibilidad"
              label="¿Hasta dónde te gustaría que se viera? (opcional)"
              placeholder="Elige una opción"
              value={valores.desiredVisibility}
              onValueChange={(valor) =>
                setValores((prev) => ({ ...prev, desiredVisibility: valor as '' | NeedVisibility }))
              }
              options={DESEOS_DE_VISIBILIDAD}
              error={campoRechazado === 'desiredVisibility' ? 'Revisa este campo.' : undefined}
              aria-describedby="canal-visibilidad-ayuda"
            />
            <p id="canal-visibilidad-ayuda" className={styles.ayuda}>
              Hoy el borrador es privado. Lo que marques se guarda como deseo y quien
              valide decide la visibilidad final (FR-003).
            </p>
          </div>

          <div className={styles.declaracion}>
            <Checkbox
              id="canal-declaracion"
              label={DECLARACION_DEL_CANAL}
              checked={declara}
              disabled={enviando}
              onChange={(e) => setDeclara(e.target.checked)}
            />
          </div>

          <div className={styles.pie}>
            <p className={styles.privacidad}>
              Se guarda como borrador privado: sólo {org.organizationName} lo ve.{' '}
              <strong>Guardar no publica.</strong>
            </p>
            <Button type="submit" variant="primary" loading={enviando} disabled={Boolean(faltante)}>
              Enviar borrador
            </Button>
          </div>
        </form>
      </section>
    </div>
  );
}
