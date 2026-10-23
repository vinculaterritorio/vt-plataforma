/**
 * Registrar necesidad — WF-04/05 (S-005).
 *
 * Es el paso 1 del flujo de la ficha, con el MISMO formulario (`NeedForm`) que
 * se usa al editar. Guardar ≠ publicar: nace privada y el texto lo enuncia.
 */

'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Button,
  Dialog,
  DialogHeader,
  DialogTitle,
  DialogContent,
  DialogFooter,
} from '@vt/ui';
import { createNeed } from '@/services/needs';
import { attachNeedDocument } from '@/services/documents';
import { recordarAdjuntosFallidos, type AdjuntoFallido } from '@/lib/adjuntos';
import { useSession } from '@/contexts/SessionContext';
import {
  canRegisterNeed,
  canStructureNeed,
  seConoceElTipo,
  TIPO_SIN_COMPROBAR,
} from '@/services/roles';
import { workingOrganization } from '@/services/session';
import { PageHeader } from '@/components/PageHeader';
import { conPunto } from '@/services/labels';
import { NeedForm, type ValoresDeNecesidad } from '@/components/NeedForm';
import { comoDescripcion } from '@/components/diagnostico-pyme/preguntas';
import styles from './page.module.css';
import { Cargando } from '@/components/Cargando';

export default function NewNeedPage() {
  const router = useRouter();
  const { session, loading } = useSession();
  const [valores, setValores] = useState<ValoresDeNecesidad>({
    title: '',
    description: '',
    territory: null,
    respuestasDelDiagnostico: {},
  });
  /*
   * Los documentos se eligen aquí y se suben al guardar: la necesidad todavía no
   * existe, así que no hay a qué adjuntarlos. Van en el formulario porque
   * alimentan al asistente, y «Guardar y revisar con el asistente» sin ellos
   * revisaría menos de lo que la persona tiene.
   */
  const [archivos, setArchivos] = useState<File[]>([]);
  const [guardando, setGuardando] = useState<'borrador' | 'asistente' | null>(null);
  const [confirmandoVacio, setConfirmandoVacio] = useState<'borrador' | 'asistente' | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Sólo la PRIMERA carga de sesión tapa (#311). Cambiar de contexto vuelve a
  // poner `loading` en true con la sesión ya presente, y tapar entonces
  // desmontaría la pantalla entera. Mismo criterio que `SessionGuard`.
  if (loading && !session) {
    return <Cargando />;
  }

  const org = workingOrganization(session);
  if (!org) {
    return (
      <div className={styles.page}>
        <div className={styles.header}>
          <h1 className={styles.title}>Registrar necesidad</h1>
          <p className={styles.subtitle}>
            Elige un contexto con el botón «Elegir contexto» de la barra superior:
            la necesidad se registra a nombre de esa organización.
          </p>
        </div>
      </div>
    );
  }

  const ctx = org;
  // #333 (I-4): registra un representante empresarial EN una empresa. El tipo
  // de la organización lo manda el servidor en el contexto activo; si no viene
  // (un API anterior a #333) no se ofrece el formulario: el servidor lo negaría.
  const puedeRegistrar = canRegisterNeed(ctx.role, ctx.organizationKind);
  /*
   * El caso que el dueño vio en producción: el rol es el de quien registra,
   * pero la organización del contexto no es una empresa. Es otra explicación
   * que la de un gestor —no es «tu rol estructura»— y lleva su salida: cambiar
   * de contexto, o pedir acceso a la empresa. Mismo mensaje que da el servidor.
   */
  const rolDeQuienRegistra = !puedeRegistrar && ctx.role === 'representante_empresarial';
  /*
   * Y dentro de ese caso, DOS distintos (QA, 07-10-2026): que la organización
   * sea de otro tipo, o que no se sepa de qué tipo es porque el servidor no lo
   * dijo (un API anterior a #333). En el segundo NO se afirma «no lo es»: puede
   * ser una empresa. Se dice que no se pudo comprobar, y tampoco se ofrece.
   */
  const rolDeEmpresaFueraDeUna = rolDeQuienRegistra && seConoceElTipo(ctx.organizationKind);
  const tipoSinComprobar = rolDeQuienRegistra && !seConoceElTipo(ctx.organizationKind);

  if (!puedeRegistrar) {
    return (
      <div className={styles.page}>
        {/*
          * Misma cabecera que el resto del flujo, también aquí. Antes esta
          * pantalla tenía su propio `<h1>` de 28px y su propia miga: al recorrer
          * login → shell → necesidades → registrar, el titular cambiaba de
          * tamaño a mitad del camino y se leía como otro producto.
          */}
        <PageHeader
          organizacion={ctx.organizationName}
          titulo="Registrar necesidad"
          bajada={
            tipoSinComprobar
              ? `${TIPO_SIN_COMPROBAR} Las necesidades las registra una empresa, y hasta saber si ${ctx.organizationName} lo es no se puede registrar desde aquí.`
              : rolDeEmpresaFueraDeUna
              ? `Las necesidades las registra una empresa, y ${ctx.organizationName} no lo es. Si representas a una empresa, cambia a ese contexto desde la barra superior; si todavía no tienes acceso a ella, pídeselo a quien administra la plataforma.`
              : 'Las necesidades territoriales las registra un representante empresarial de su empresa. Desde este contexto puedes estructurar lo ya ingresado, no originar el ingreso.'
          }
        />
      </div>
    );
  }

  async function ejecutarGuardado(conAsistente: boolean) {
    /*
     * Una necesidad por guardado (#338). Los dos botones crean, y cada uno sólo
     * sabe si guarda ÉL: mientras «…con el asistente» guardaba, «Guardar
     * borrador» —y el Enter desde un campo, que es su envío— seguía activo y
     * creaba una segunda necesidad.
     */
    if (guardando) return;
    setGuardando(conAsistente ? 'asistente' : 'borrador');
    setError(null);
    try {
      const need = await createNeed({
        title: valores.title.trim() || undefined,
        /*
         * #006: el párrafo que la persona escribió manda; si está vacío, el
         * texto del cuestionario ES la descripción. Las respuestas viajaron en
         * `valores` y se funden aquí: el API no recibe la estructura del
         * cuestionario, sólo el texto (VT-AI-PRIV-001 aplica igual: el
         * asistente corre después, sobre lo guardado).
         */
        description:
          valores.description.trim() || comoDescripcion(valores.respuestasDelDiagnostico) || undefined,
        // Con comuna elegida viaja su código y el servidor deriva el nombre
        // oficial (#296); sin ella no se manda territorio.
        ...(valores.communeCut
          ? { communeCut: valores.communeCut }
          : { territory: valores.territory || undefined }),
      });
      /*
       * El borrador YA existe. Si un adjunto no sube no se vuelve atrás ni se
       * reintenta aquí —repetir el envío crearía una segunda necesidad—: se va a
       * la ficha, que lo dice y deja adjuntarlo de nuevo.
       */
      // Se guarda CUÁL falló y POR QUÉ: el servidor lo dice («ese PDF lleva
      // acciones automáticas», «supera el máximo») y antes se descartaba aquí.
      const fallidos: AdjuntoFallido[] = [];
      for (const archivo of archivos) {
        try {
          await attachNeedDocument(need.id, archivo);
        } catch (err) {
          fallidos.push({
            nombre: archivo.name,
            motivo:
              err instanceof Error && err.message
                ? err.message
                : 'No se pudo subir. Revisa tu conexión y vuelve a adjuntarlo.',
          });
        }
      }
      const consulta = new URLSearchParams();
      if (conAsistente) consulta.set('asistente', '1');
      if (fallidos.length > 0) {
        recordarAdjuntosFallidos(need.id, fallidos);
        consulta.set('adjuntos', 'fallo');
      }
      const sufijo = consulta.toString();
      router.push(`/needs/${need.id}${sufijo ? `?${sufijo}` : ''}`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo guardar el borrador. Revisa tu conexión e intenta nuevamente.',
      );
      setGuardando(null);
    }
  }

  function guardar(conAsistente: boolean) {
    if (guardando) return;
    /*
     * #345 — «Guardar borrador» con todo vacío crea una necesidad «Sin título»
     * sin avisar. Si nada se ha completado, se pide confirmación antes de
     * crear un borrador «Sin título» vacío en el sistema.
     */
    const estaVacio =
      !valores.title.trim() &&
      !valores.description.trim() &&
      !valores.territory &&
      !valores.communeCut &&
      !comoDescripcion(valores.respuestasDelDiagnostico) &&
      archivos.length === 0;

    if (estaVacio) {
      setConfirmandoVacio(conAsistente ? 'asistente' : 'borrador');
      return;
    }

    void ejecutarGuardado(conAsistente);
  }

  function alCancelarVacio() {
    setConfirmandoVacio(null);
    document.getElementById('need-title')?.focus();
  }

  function alConfirmarVacio() {
    const modo = confirmandoVacio;
    setConfirmandoVacio(null);
    if (modo) {
      void ejecutarGuardado(modo === 'asistente');
    }
  }

  return (
    <div className={styles.page}>
      <PageHeader
        organizacion={ctx.organizationName}
        titulo="Registrar necesidad"
        bajada={`Se guarda como borrador privado de ${conPunto(ctx.organizationName)} Guardar no publica.`}
      />

      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}

      <section className={styles.paso} aria-labelledby="paso-formulario">
        <h2 id="paso-formulario" className={styles.pasoTitulo}>
          <span className={styles.pasoNumero}>Paso 1</span> Cuenta la necesidad
        </h2>
        <p className={styles.pasoAyuda}>
          Después podrás revisarla con el asistente (paso 2) y convertirla en un
          desafío (paso 3). Puedes guardar en cualquier momento y seguir más tarde.
        </p>
        <NeedForm
          valores={valores}
          onCambio={(parcial) => setValores((prev) => ({ ...prev, ...parcial }))}
          onGuardar={() => void guardar(false)}
          orgName={ctx.organizationName}
          organizationKind={ctx.organizationKind}
          guardando={guardando === 'borrador'}
          documentos={archivos.map((archivo, i) => ({
            clave: `${archivo.name}-${i}`,
            nombre: archivo.name,
            bytes: archivo.size,
            onQuitar: () => setArchivos((prev) => prev.filter((_, j) => j !== i)),
          }))}
          onAdjuntar={(archivo) => setArchivos((prev) => [...prev, archivo])}
          adjuntando={guardando !== null}
          notaDeDocumentos={
            archivos.length > 0 ? 'Se suben al guardar el borrador.' : undefined
          }
          accionPrincipal={
            canStructureNeed(ctx.role) ? (
              <Button
                type="button"
                loading={guardando === 'asistente'}
                disabled={guardando === 'borrador'}
                onClick={() => void guardar(true)}
              >
                Guardar y revisar con el asistente
              </Button>
            ) : undefined
          }
        />
      </section>

      {confirmandoVacio !== null && (
        <Dialog
          open
          onClose={alCancelarVacio}
          titleId="dialogo-vacio-titulo"
        >
          <DialogHeader>
            <DialogTitle id="dialogo-vacio-titulo">
              ¿Guardar borrador sin contenido?
            </DialogTitle>
          </DialogHeader>
          <DialogContent>
            <p className={styles.modalTexto}>
              El formulario está completamente vacío. Si guardas ahora, se creará
              una necesidad con el nombre <strong>«Sin título»</strong>. Puedes
              completar los datos más tarde desde la ficha.
            </p>
          </DialogContent>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={alCancelarVacio}>
              Volver a editar
            </Button>
            <Button type="button" variant="primary" onClick={alConfirmarVacio}>
              Guardar como «Sin título»
            </Button>
          </DialogFooter>
        </Dialog>
      )}
    </div>
  );
}
