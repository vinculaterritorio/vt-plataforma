import { getRoleWithKindLabel } from './roles';
import { describe, it, expect } from "vitest";
import { getRoleLabel, ROLE_LABELS, canRegisterNeed, canManageCapabilities, canStructureNeed, canEditNeedDraft, canManageMemberships, canManageUnits, canReviewChallenge, canSeeMembershipsNav, canConvertNeed, rolesQueSePuedenDar, seConoceElTipo, TIPO_SIN_COMPROBAR, SIN_ROLES_QUE_DAR, puedeVerProcesosDeLaRegion, puedeVerCifrasDelTerritorio } from "./roles";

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
    // #333: registrar es rol Y tipo de organización. Aquí, en una empresa.
    expect(canRegisterNeed("representante_empresarial", "empresa")).toBe(true);
    expect(canRegisterNeed("gestor_institucional", "empresa")).toBe(false);
    expect(canRegisterNeed("gestor_regional", "empresa")).toBe(false);
    expect(canStructureNeed("gestor_institucional")).toBe(true);
    // Coincide con `NEED_UPDATE_ROLES` del servidor: quien escribe la necesidad
    // también puede pedir asistencia (rediseño del 01-10-2026).
    expect(canStructureNeed("representante_empresarial")).toBe(true);
    expect(canStructureNeed("gestor_regional")).toBe(false);
    expect(canEditNeedDraft("gestor_regional")).toBe(false);
    // #342 (L-196): ningún rol de catálogo administra membresías; sólo platformAdmin.
    expect(canManageMemberships("gestor_institucional")).toBe(false);
    expect(canManageMemberships("gestor_regional")).toBe(false);
    expect(canManageMemberships("representante_empresarial")).toBe(false);
    // Plataforma sin membresía en la organización: el API responde 403 (opción A del 08-10).
    expect(canManageMemberships(undefined, true)).toBe(false);
    expect(canManageMemberships("gestor_regional", true)).toBe(true);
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
     * #342 (L-196): Solo la administración de plataforma administra membresías.
     */
    expect(canManageMemberships("representante_empresarial")).toBe(false);
    expect(canManageMemberships("gestor_institucional")).toBe(false);
    expect(canManageMemberships("gestor_regional")).toBe(false);
    // Plataforma sin membresía en la organización: el API responde 403 (opción A del 08-10).
    expect(canManageMemberships(undefined, true)).toBe(false);
    expect(canManageMemberships("gestor_regional", true)).toBe(true);
    expect(canManageMemberships("gestor_institucional", true)).toBe(true);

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
    expect(canRegisterNeed(undefined, "empresa")).toBe(false);
    expect(canRegisterNeed("gestor_institucional", "empresa")).toBe(false);
    expect(canStructureNeed(undefined)).toBe(false);
  });

  /*
   * #333 — decisión interina I-4 del 07-10-2026. El dueño vio «Registrar
   * necesidad» dentro de una universidad: la membresía tenía el rol de quien
   * registra y la organización no era una empresa. `canRegisterNeed` miraba
   * sólo el rol.
   */
  describe("canRegisterNeed mira rol Y tipo de organización (#333)", () => {
    it("representante empresarial en una empresa: sí", () => {
      expect(canRegisterNeed("representante_empresarial", "empresa")).toBe(true);
    });

    it.each(["universidad", "operador", "estado"])(
      "el MISMO rol en una organización de tipo %s: no",
      (tipo) => {
        expect(canRegisterNeed("representante_empresarial", tipo)).toBe(false);
      },
    );

    it("ningún otro rol registra, tampoco en una empresa", () => {
      expect(canRegisterNeed("gestor_institucional", "empresa")).toBe(false);
      expect(canRegisterNeed("gestor_regional", "empresa")).toBe(false);
      expect(canRegisterNeed(undefined, "empresa")).toBe(false);
    });

    /*
     * EL CASO «API SIN EL CAMPO». Un API anterior a #333 no manda
     * `organizationKind`. La web no puede saber si la organización es una
     * empresa, y lo que hace entonces es NO ofrecer el alta: es lo más
     * protector. Con `undefined`, con `null` y con un valor que no es del
     * catálogo.
     */
    it.each([undefined, null, "", "Empresa", "empresa "])(
      "sin tipo fiable (%j) no se ofrece el alta, aunque el rol sea el de quien registra",
      (tipo) => {
        expect(canRegisterNeed("representante_empresarial", tipo)).toBe(false);
      },
    );

    it("el tipo no cambia quién EDITA: una necesidad anterior de una universidad se sigue editando", () => {
      // `need.update` lo decide el servidor sólo por rol; el tipo gobierna el alta.
      expect(canEditNeedDraft("representante_empresarial")).toBe(true);
      expect(canEditNeedDraft("gestor_institucional")).toBe(true);
      expect(canEditNeedDraft("gestor_regional")).toBe(false);
    });
  });

  describe("canManageCapabilities mira rol Y tipo de organización (#330)", () => {
    it("gestor institucional en una universidad: sí", () => {
      expect(canManageCapabilities("gestor_institucional", "universidad")).toBe(true);
    });

    it.each(["empresa", "operador", "estado"])(
      "el MISMO rol en una organización de tipo %s: no",
      (tipo) => {
        expect(canManageCapabilities("gestor_institucional", tipo)).toBe(false);
      },
    );

    it("ningún otro rol gestiona capacidades, tampoco en una universidad", () => {
      expect(canManageCapabilities("representante_empresarial", "universidad")).toBe(false);
      expect(canManageCapabilities("gestor_regional", "universidad")).toBe(false);
      expect(canManageCapabilities(undefined, "universidad")).toBe(false);
    });

    it.each([undefined, null, "", "Universidad", "universidad "])(
      "sin tipo fiable (%j) no se ofrece la gestión, aunque el rol sea el debido",
      (tipo) => {
        expect(canManageCapabilities("gestor_institucional", tipo)).toBe(false);
      },
    );
  });

  describe("puedeVerProcesosDeLaRegion — la bandeja del gobierno regional (#331)", () => {
    it("gestor regional en un organismo del Estado: sí", () => {
      expect(puedeVerProcesosDeLaRegion("gestor_regional", "estado")).toBe(true);
    });

    it("el MISMO rol en la Secretaría Técnica (operador): no — no entra en esa fila (I-2)", () => {
      expect(puedeVerProcesosDeLaRegion("gestor_regional", "operador")).toBe(false);
    });

    it.each(["empresa", "universidad"])("gestor regional en %s: no", (tipo) => {
      expect(puedeVerProcesosDeLaRegion("gestor_regional", tipo)).toBe(false);
    });

    it("ningún otro rol, tampoco en un organismo del Estado", () => {
      expect(puedeVerProcesosDeLaRegion("representante_empresarial", "estado")).toBe(false);
      expect(puedeVerProcesosDeLaRegion("gestor_institucional", "estado")).toBe(false);
      expect(puedeVerProcesosDeLaRegion(undefined, "estado")).toBe(false);
    });

    it.each([undefined, null, "", "Estado", "estado "])(
      "sin tipo fiable (%j) no se ofrece la entrada, aunque el rol sea el debido",
      (tipo) => {
        expect(puedeVerProcesosDeLaRegion("gestor_regional", tipo)).toBe(false);
      },
    );
  });

  describe("rolesQueSePuedenDar: en cada tipo de organización, SU rol (#333)", () => {
    it.each([
      ["empresa", "representante_empresarial", "Representante empresarial"],
      ["universidad", "gestor_institucional", "Gestor institucional"],
      ["operador", "gestor_regional", "Gestor regional"],
      ["estado", "gestor_regional", "Gestor regional"],
    ])("en %s se ofrece sólo %s", (tipo, rol, etiqueta) => {
      expect(rolesQueSePuedenDar(tipo)).toEqual([{ value: rol, label: etiqueta }]);
    });

    it("sin tipo conocido no se ofrece ninguno: no se cae a «los tres»", () => {
      for (const tipo of [undefined, null, "", "fundacion"]) {
        expect(rolesQueSePuedenDar(tipo)).toEqual([]);
      }
    });

    it("«tipo ausente» no es «tipo distinto»: se distingue para no afirmar lo que no se sabe", () => {
      for (const tipo of ["empresa", "universidad", "operador", "estado"]) {
        expect(seConoceElTipo(tipo)).toBe(true);
      }
      for (const tipo of [undefined, null, "", "fundacion", "Empresa"]) {
        expect(seConoceElTipo(tipo)).toBe(false);
      }
      // El mensaje neutro no afirma de qué tipo es ni deja de ser nada.
      expect(TIPO_SIN_COMPROBAR).toBe("No se pudo comprobar el tipo de organización. Recarga la página.");
      expect(SIN_ROLES_QUE_DAR.startsWith(TIPO_SIN_COMPROBAR)).toBe(true);
    });

    it("lo que se ofrece sale del catálogo: ningún rol inventado", () => {
      for (const tipo of ["empresa", "universidad", "operador", "estado"]) {
        for (const { value } of rolesQueSePuedenDar(tipo)) {
          expect(Object.keys(ROLE_LABELS)).toContain(value);
        }
      }
    });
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

describe("puedeVerCifrasDelTerritorio — la entrada del agregado territorial (#332 pieza D)", () => {
  it("gobierno regional (gestor regional en un organismo del Estado): sí", () => {
    expect(puedeVerCifrasDelTerritorio("gestor_regional", "estado", false)).toBe(true);
  });

  it("la plataforma, con o sin contexto: sí (6.7)", () => {
    expect(puedeVerCifrasDelTerritorio(undefined, undefined, true)).toBe(true);
    expect(puedeVerCifrasDelTerritorio("representante_empresarial", "empresa", true)).toBe(true);
  });

  it.each([
    ["representante_empresarial", "empresa"],
    ["gestor_institucional", "universidad"],
    ["gestor_regional", "operador"],
    ["gestor_regional", undefined],
    [undefined, undefined],
  ])("%s en %s, sin plataforma: no", (rol, tipo) => {
    expect(puedeVerCifrasDelTerritorio(rol, tipo, false)).toBe(false);
  });
});

describe('getRoleWithKindLabel (#469)', () => {
  it('el rol se guarda igual y la pantalla dice además el tipo', () => {
    expect(getRoleWithKindLabel('gestor_regional', 'territorial')).toBe(
      'Gestor regional · Organización territorial',
    );
    expect(getRoleWithKindLabel('gestor_regional', 'operador')).toBe('Gestor regional · Operador');
    expect(getRoleWithKindLabel('gestor_regional', undefined)).toBe('Gestor regional');
  });
});
