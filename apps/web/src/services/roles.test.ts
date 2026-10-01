import { describe, it, expect } from "vitest";
import { getRoleLabel, ROLE_LABELS, canRegisterNeed, canStructureNeed, canEditNeedDraft, canManageMemberships, canManageUnits, canReviewChallenge, canSeeMembershipsNav, canConvertNeed } from "./roles";

describe("getRoleLabel — etiquetas UI data/roles.md §1", () => {
  it("mapea los tres ids del catálogo", () => {
    expect(getRoleLabel("gestor_institucional")).toBe("Gestor institucional");
    expect(getRoleLabel("gestor_regional")).toBe("Gestor regional");
    expect(getRoleLabel("representante_empresarial")).toBe("Representante empresarial");
  });

  it("no inventa etiqueta para un id desconocido", () => {
    expect(getRoleLabel("admin")).toBe("admin");
  });

  it("el mapa no incluye admin ni member", () => {
    expect(ROLE_LABELS.admin).toBeUndefined();
    expect(ROLE_LABELS.member).toBeUndefined();
  });

  it("solo la industria registra; la universidad estructura", () => {
    expect(canRegisterNeed("representante_empresarial")).toBe(true);
    expect(canRegisterNeed("gestor_institucional")).toBe(false);
    expect(canRegisterNeed("gestor_regional")).toBe(false);
    expect(canStructureNeed("gestor_institucional")).toBe(true);
    // Coincide con `NEED_UPDATE_ROLES` del servidor: quien escribe la necesidad
    // también puede pedir asistencia (rediseño del 01-10-2026).
    expect(canStructureNeed("representante_empresarial")).toBe(true);
    expect(canStructureNeed("gestor_regional")).toBe(false);
    expect(canEditNeedDraft("gestor_regional")).toBe(false);
    expect(canManageMemberships("gestor_institucional")).toBe(true);
    expect(canManageMemberships("gestor_regional")).toBe(true);
    expect(canManageMemberships("representante_empresarial")).toBe(false);
    /*
     * PLATAFORMA SIN NINGUN ROL DE CATALOGO: TAMPOCO.
     *
     * Esto fijaba `true` desde el 01-09-2026 y el servidor nunca estuvo de
     * acuerdo. Sin rol de catalogo, `hasActiveContext` es falso en
     * `policy.guard.ts`, y responde 403 por una de dos puertas:
     *
     *   · con organizacion en sesion (modo soporte) entra por la rama act-as
     *     de la linea 243, que excluye `membership.manage` A PROPOSITO;
     *   · sin organizacion, por VT_CONTEXT_INVALID.
     *
     * La anotacion del 09-09-2026 lo dejo pasar argumentando que la pantalla
     * guiaba, pero solo miro la SEGUNDA puerta. Por la primera el mensaje habla
     * de registrar necesidades y de representante empresarial, en la pantalla de
     * membresias. Medido el 11-09-2026.
     */
    expect(canManageMemberships(undefined)).toBe(false);
    expect(canManageUnits(undefined)).toBe(false);

    /*
     * LA COMBINACIÓN QUE FALTABA, Y QUE COSTÓ UNA PANTALLA MENTIROSA.
     *
     * Se fijaban «gestor», «representante» y «plataforma sin rol» por
     * separado; nunca las dos cosas a la vez. Con `platformAdmin` en true y un
     * rol de catálogo que NO administra, esto devolvía true —el `||` decidía
     * antes de mirar el rol— y /memberships pintaba la pantalla entera de
     * gestión mientras el API respondía 403 a cada carga. Medido en vivo el
     * 09-09-2026 con María Fuentes.
     *
     * El servidor no mira `platformAdmin` para esta policy: `policy.guard.ts`
     * exige que `ctx.role` esté en `MEMBERSHIP_ADMIN_ROLES`. Aquí se fija esa
     * misma regla por los dos lados.
     */
    expect(canManageMemberships("representante_empresarial")).toBe(false);
    expect(canManageMemberships("gestor_institucional")).toBe(true);
    expect(canManageMemberships("gestor_regional")).toBe(true);

    // Y `canManageUnits` delega en ésta, así que hereda la corrección: se
    // comprueba, porque «delega» es una afirmación sobre el código de hoy.
    expect(canManageUnits("representante_empresarial")).toBe(false);
  });

  it("ver la entrada del menú NO es lo mismo que poder gestionar", () => {
    /*
     * Son dos preguntas distintas y durante meses las respondió una sola
     * función, que es de donde salía la pantalla mentirosa.
     *
     * A quien administra la plataforma SIN rol en la organización activa se le
     * ENSEÑA la entrada aunque no pueda gestionar: desde el PR #65 esa pantalla
     * le explica el caso y le dice cómo salir —«elige un contexto con uno de
     * esos roles»—. Si se escondiera, ese mensaje sería inalcanzable, que es
     * exactamente el defecto que `OtroContextoLoPermite` existe para no repetir.
     *
     * Lo que NO se hace es enseñársela a un rol de catálogo que no administra:
     * ése ya tiene rol, no hay nada que explicarle que no diga la propia
     * ausencia de la entrada.
     */
    expect(
      canSeeMembershipsNav(undefined, true),
      "plataforma sin rol: se le enseña, porque la pantalla le explica",
    ).toBe(true);
    expect(
      canManageMemberships(undefined),
      "pero NO puede: el guard responde 403",
    ).toBe(false);

    expect(canSeeMembershipsNav("gestor_institucional", false)).toBe(true);
    expect(canSeeMembershipsNav("gestor_regional", false)).toBe(true);
    expect(
      canSeeMembershipsNav("representante_empresarial", true),
      "tiene rol de catálogo y no administra: no se le enseña",
    ).toBe(false);
    expect(canSeeMembershipsNav(undefined, false)).toBe(false);
  });

  it("revisar admisibilidad NO es lo mismo que editar el borrador", () => {
    /*
     * Los dos conjuntos se cruzan en `gestor_institucional` y sólo en él, que es
     * lo que hacía tan fácil confundirlos. `ChallengeLifecycle` enseñaba los
     * botones de revisión con `canEditNeedDraft` y fallaba por los dos lados;
     * aquí se fija cada diferencia por separado para que no puedan volver a
     * fundirse en una sola regla sin ponerse rojo.
     *
     * La referencia es `CHALLENGE_REVIEW_ROLES` de `apps/api/src/guards/policy.guard.ts`.
     */
    expect(canReviewChallenge("gestor_regional")).toBe(true);
    expect(canReviewChallenge("gestor_institucional")).toBe(true);
    expect(canReviewChallenge("representante_empresarial")).toBe(false);

    // Misma correccion que en `canManageMemberships`, y por el mismo motivo: el
    // guard (policy.guard.ts:364) exige CHALLENGE_REVIEW_ROLES y no mira
    // `platformAdmin`. Si la interfaz lo mira, promete lo que el servidor niega.
    expect(canReviewChallenge(undefined)).toBe(false);

    // Y las dos diferencias con la regla que se usaba antes, escritas como
    // diferencias: es lo que se rompió.
    expect(
      canEditNeedDraft("gestor_regional"),
      "el gestor regional no edita borradores",
    ).toBe(false);
    expect(
      canReviewChallenge("gestor_regional"),
      "pero SÍ revisa: la pantalla le escondía sus propios botones",
    ).toBe(true);
    expect(
      canEditNeedDraft("representante_empresarial"),
      "la industria sí edita su borrador",
    ).toBe(true);
    expect(
      canReviewChallenge("representante_empresarial"),
      "pero NO revisa: la pantalla le ofrecía botones que el API rechaza",
    ).toBe(false);

    /*
     * Aquí había dos casos más con `platformAdmin`: uno fijaba que el rol manda
     * sobre la plataforma, y el otro —`canReviewChallenge(undefined)`—
     * fijaba `true`, que era el defecto. Ninguno se puede escribir ya: desde el
     * 11-09-2026 esta función no recibe `platformAdmin`, y eso lo garantiza el
     * compilador, que es más fuerte que una aserción que alguien puede borrar.
     */
    expect(canRegisterNeed(undefined)).toBe(false);
    expect(canRegisterNeed("gestor_institucional")).toBe(false);
    expect(canStructureNeed(undefined)).toBe(false);
  });
});

describe("canConvertNeed — policy need.convert (#224)", () => {
  /*
   * En `policy.guard.ts` need.convert comparte conjunto con need.update
   * (NEED_UPDATE_ROLES). De esto depende que /challenges vacía ofrezca el
   * camino a convertir sólo a quien el API se lo va a aceptar.
   */
  it("convierten el representante empresarial y el gestor institucional", () => {
    expect(canConvertNeed("representante_empresarial")).toBe(true);
    expect(canConvertNeed("gestor_institucional")).toBe(true);
  });

  it("no convierten el gestor regional, un rol desconocido ni la ausencia de rol", () => {
    expect(canConvertNeed("gestor_regional")).toBe(false);
    expect(canConvertNeed("admin")).toBe(false);
    expect(canConvertNeed(undefined)).toBe(false);
  });
});
