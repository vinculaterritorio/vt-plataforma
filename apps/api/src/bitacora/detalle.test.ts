/**
 * El contrato de `audit_event.detail`, en LAS TRES PUERTAS.
 *
 * Hasta el 07-09-2026 había tres caminos a la bitácora y sólo uno comprobaba
 * algo; los otros dos hacían un INSERT crudo, y por ellos entró todo lo escrito
 * el 06-09. Lo encontró una revisión adversarial.
 *
 * Y hay una segunda mitad que importa igual: cuando el control se puso en las
 * tres, saboteando dos de ellas la suite **seguía en verde**, porque las pruebas
 * que existían sólo llamaban a la puerta de necesidades. Un control en tres
 * sitios probado en uno es un control en uno.
 */
import { describe, it, expect, vi } from "vitest";
import type { RequestContext } from "@vt/contracts";
import {
  validarDetalle,
  detalleParaLeer,
  CLAVES_DE_DETALLE,
  DETALLE_CERRADO,
  VALOR_SEGURO,
} from "./detalle";
import { registrarEvento } from "../modules/audit/audit.service";
import { anotar } from "../modules/challenges/challenge.service";
import { auditar } from "../modules/needs/need.service";

const ctx = {
  identityId: "00000000-0000-4000-8000-000000000031",
  organizationId: "00000000-0000-4000-8000-000000000001",
  membershipId: "00000000-0000-4000-8000-000000000011",
  role: "gestor_institucional",
  correlationId: "11111111-1111-4111-8111-111111111111",
} as unknown as RequestContext;

/** Un tx que apunta lo que se le pide y nunca escribe de verdad. */
const txEspia = () => {
  const llamadas: string[] = [];
  const tx = {
    query: vi.fn(async (sql: string) => {
      llamadas.push(String(sql));
      return [];
    }),
  };
  return { tx: tx as never, llamadas };
};

const SUJETO = "44444444-4444-4444-4444-444444444444";

describe("el contrato del detalle", () => {
  it("EL LADO QUE DEBE PASAR: ids, códigos y contadores", () => {
    expect(() =>
      validarDetalle({
        subjectId: SUJETO,
        code: "agroindustria.poscosecha",
        rowCount: 5,
        format: "csv",
        mimeType: "text/markdown",
        previous: null,
        agentCode: "AI-01",
        provider: "gemini",
        model: "gemini-2.5-flash",
        totalTokens: 120,
        latencyMs: 450,
      }),
    ).not.toThrow();
  });

  it("rechaza lo que no es ni una cosa ni la otra", () => {
    for (const malo of [
      { reason: "ana@universidad.cl" },
      { reason: "Ana Rojas" },
      { reason: "google-oauth2|117482930" },
      { outcomeCode: "Bearer 12345" },
      { contacto: "ana" },
      { code: { anidado: "si" } },
    ]) {
      expect(() => validarDetalle(malo as never), JSON.stringify(malo)).toThrow();
    }
  });

  it("un JWT no cabe: sin espacios, pero largo", () => {
    const jwt = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.abc.def.ghi.jkl.mno.pqr.stu.vwx";
    expect(jwt.length).toBeGreaterThan(64);
    expect(VALOR_SEGURO.test(jwt)).toBe(false);
    expect(() => validarDetalle({ outcomeCode: jwt })).toThrow();
  });

  it("la lista de claves no está vacía ni es un comodín", () => {
    // Una lista que lo admite todo se lee igual que no tenerla.
    expect(CLAVES_DE_DETALLE.size).toBeGreaterThan(20);
    expect(CLAVES_DE_DETALLE.has("contacto")).toBe(false);
  });
});

/**
 * #287, segunda parte. Los tres actos en los que una persona escribe un motivo
 * —pedir antecedentes, declarar inadmisible, cerrar— y el resto de las
 * transiciones del desafío: su detalle es una lista cerrada con vocabulario.
 */
describe("#287 · el detalle cerrado de las transiciones del desafío", () => {
  const ORG = "00000000-0000-4000-8000-000000000001";
  const CON_TEXTO = ["ChallengeInfoRequested", "ChallengeRejected", "ChallengeClosed"];
  /*
   * Las seis, por su nombre. Hasta la 0089 esta prueba recorría TODAS las claves
   * de `DETALLE_CERRADO`, porque todas eran transiciones del desafío; desde
   * entonces la lista tiene además la respuesta a una invitación, que es otra
   * familia con otro vocabulario y se prueba más abajo.
   */
  const TRANSICIONES = [
    "ChallengeSubmitted",
    "ChallengeAdmitted",
    "ChallengeInfoRequested",
    "ChallengeRejected",
    "ChallengeSentToMatching",
    "ChallengeClosed",
  ];

  it("ningún evento de detalle cerrado se queda sin su prueba", () => {
    // Si alguien añade un evento a la lista, esto cae hasta que diga de qué
    // familia es y le escriba sus dos lados.
    expect(Object.keys(DETALLE_CERRADO).sort()).toEqual(
      [
        ...TRANSICIONES,
        "CollaborationInvitationAnswered",
        "FundingInstrumentUpdated",
        // #005 (0124): los actos de validar el canal y la conversión por el
        // mandato; su familia se prueba en el describe de abajo.
        "NeedAdmitted",
        "NeedArchived",
        "NeedInfoRequested",
        "NeedConverted",
      ].sort(),
    );
  });

  it("EL LADO QUE DEBE PASAR: de dónde a dónde, y qué organización decidió", () => {
    for (const evento of TRANSICIONES) {
      expect(() => validarDetalle({ from: "submitted", to: "closed" }, evento), evento).not.toThrow();
      expect(
        () => validarDetalle({ from: "submitted", to: "draft", reviewerOrganizationId: ORG }, evento),
        evento,
      ).not.toThrow();
      expect(() => validarDetalle({}, evento), evento).not.toThrow();
    }
    // Los tres con texto de dominio están en la lista: si alguien los saca, esto cae.
    for (const evento of CON_TEXTO) expect(DETALLE_CERRADO[evento], evento).toBeDefined();
  });

  it("EL LADO QUE DEBE CAER: una palabra suelta en una clave que la lista general admite", () => {
    // El hueco medido: `reason` está en CLAVES_DE_DETALLE y «Confidencial» no
    // lleva espacios, así que sin el evento esto PASA. Con el evento, no.
    expect(() => validarDetalle({ reason: "Confidencial" })).not.toThrow();
    for (const evento of CON_TEXTO) {
      for (const malo of [
        { reason: "Confidencial" },
        { code: "NoCumpleRequisitos" },
        { status: "JuanPerez" },
        { from: "submitted", to: "closed", reason: "duplicado" },
        // Clave buena, valor fuera del vocabulario.
        { from: "JuanPerez", to: "closed" },
        { from: "submitted", to: "closed", reviewerOrganizationId: "SecretariaTecnica" },
      ]) {
        expect(() => validarDetalle(malo, evento), `${evento} ${JSON.stringify(malo)}`).toThrow();
      }
    }
  });

  it("un evento sin detalle cerrado sigue con la regla general, ni más ni menos", () => {
    expect(() => validarDetalle({ priority: "alta", previous: null, status: "draft" }, "ChallengePrioritized")).not.toThrow();
    expect(() => validarDetalle({ code: "agroindustria.poscosecha" }, "ChallengeClassified")).not.toThrow();
    expect(() => validarDetalle({ contacto: "ana" }, "ChallengePrioritized")).toThrow();
  });

  it("anotar, la puerta del módulo, lo aplica: rechaza y no escribe", () => {
    for (const evento of CON_TEXTO) {
      const { tx, llamadas } = txEspia();
      expect(() => anotar(tx, ctx, evento, SUJETO, { from: "submitted", to: "closed", reason: "Confidencial" })).toThrow();
      expect(llamadas).toHaveLength(0);
    }
    const { tx, llamadas } = txEspia();
    void anotar(tx, ctx, "ChallengeClosed", SUJETO, { from: "submitted", to: "closed" });
    expect(llamadas.filter((s) => s.includes("INSERT INTO audit_event"))).toHaveLength(1);
  });

  it("registrarEvento y auditar también: el tipo de evento llega al validador", async () => {
    const a = txEspia();
    await expect(
      registrarEvento(a.tx, ctx, {
        eventType: "ChallengeRejected",
        subjectType: "challenge",
        subjectId: SUJETO,
        detail: { reason: "Confidencial" },
      }),
    ).rejects.toThrow();
    expect(a.llamadas.some((s) => s.includes("INSERT INTO audit_event"))).toBe(false);

    const b = txEspia();
    await expect(
      auditar(b.tx, ctx, "ChallengeInfoRequested", "challenge", SUJETO, false, { reason: "Confidencial" }),
    ).rejects.toThrow();
    expect(b.llamadas).toHaveLength(0);
  });

  it("detalleParaLeer: de una fila vieja sale lo que cumple, clave a clave", () => {
    expect(
      detalleParaLeer("ChallengeClosed", {
        from: "published",
        to: "closed",
        reason: "Confidencial",
        title: "TituloViejo",
        note: "con espacios dentro",
      }),
    ).toEqual({ from: "published", to: "closed" });
    // Un evento sin detalle cerrado: la regla general.
    expect(
      detalleParaLeer("NeedsExported", { rowCount: 3, format: "csv", contacto: "ana", outcomeCode: "Ana Rojas" }),
    ).toEqual({ rowCount: 3, format: "csv" });
    expect(detalleParaLeer("ChallengeClosed", null)).toEqual({});
  });
});

/**
 * #005 (0124; specs/005-canal-territorial/contracts/validacion.md). Los tres
 * actos de validar el canal son la cuarta familia de detalle cerrado: quien
 * valida puede escribir una NOTA de texto libre en la petición, y la nota no
 * puede entrar en la bitácora (data/privacidad.md §2.2) — igual que el motivo
 * de las transiciones del desafío. Al admitir consta además la visibilidad
 * FIJADA (código del CHECK, no el deseo del gestor: `desired_visibility` no
 * viaja, FR-003); al pedir antecedentes no hay transición y consta el estado
 * vigente.
 */
describe("#005 · el detalle cerrado de los actos de validar el canal", () => {
  const NECESIDAD = "00000000-0000-4000-8000-0000000000d1";
  const UNACH = "00000000-0000-4000-8000-000000000001";
  // Los tres actos de validar la llevan siempre: su constancia cae en el
  // historial de la dueña y sin esta firma no se podría escribir (la política
  // de la 0124 la exige igual al inquilino). La conversión la lleva sólo
  // cuando convierte el mandato sobre una necesidad ajena.
  const DE_LA_VALIDACION = ["NeedAdmitted", "NeedArchived", "NeedInfoRequested"];

  it("EL LADO QUE DEBE PASAR: la transición y, al admitir, la visibilidad fijada", () => {
    expect(() => validarDetalle({ from: "draft", to: "structured", visibility: "ecosystem", reviewerOrganizationId: UNACH }, "NeedAdmitted")).not.toThrow();
    expect(() => validarDetalle({ from: "draft", to: "structured", visibility: "public", reviewerOrganizationId: UNACH }, "NeedAdmitted")).not.toThrow();
    expect(() => validarDetalle({ from: "draft", to: "archived", reviewerOrganizationId: UNACH }, "NeedArchived")).not.toThrow();
    expect(() => validarDetalle({ status: "draft", reviewerOrganizationId: UNACH }, "NeedInfoRequested")).not.toThrow();
    expect(() => validarDetalle({ subjectId: NECESIDAD, status: "draft", reviewerOrganizationId: UNACH }, "NeedInfoRequested")).not.toThrow();
    expect(() => validarDetalle({ reviewerOrganizationId: UNACH }, "NeedAdmitted")).not.toThrow();
    // La conversión: la dueña convierte la suya sin firma; el mandato, con ella.
    expect(() => validarDetalle({ from: "structured", to: "converted" }, "NeedConverted")).not.toThrow();
    expect(() => validarDetalle({ from: "structured", to: "converted", reviewerOrganizationId: UNACH }, "NeedConverted")).not.toThrow();
  });

  it("EL LADO QUE DEBE CAER: la nota de texto libre y todo lo que no es de su vocabulario", () => {
    for (const malo of [
      // La nota que escribió quien valida: texto libre, jamás a la bitácora.
      { note: "Se pidió acta de la reunión de vecinos" },
      { nota: "Se pidió acta de la reunión de vecinos" },
      { reason: "Falta el acta" },
      { visibility: "lo-que-pidio-el-gestor" },
      // El DESEO del gestor no viaja: la bitácora registra lo que se fijó.
      { from: "draft", to: "structured", visibility: "public", desiredVisibility: "public" },
      { from: "JuanPerez", to: "structured" },
      { from: "draft", to: "structured", visibility: "JuanPerez" },
      { status: "JuanPerez" },
      // Quién validó es una organización, no texto.
      { status: "draft", reviewerOrganizationId: "SecretaríaTécnica" },
    ]) {
      for (const evento of [...DE_LA_VALIDACION, "NeedConverted"]) {
        expect(() => validarDetalle(malo, evento), `${evento} ${JSON.stringify(malo)}`).toThrow();
      }
    }
    // La visibilidad no es de la familia «pedir antecedentes»: no hay transición.
    expect(() => validarDetalle({ status: "draft", visibility: "ecosystem", reviewerOrganizationId: UNACH }, "NeedInfoRequested")).toThrow();
    // Y al revés: un estado de NECESIDAD no vale como estado de desafío.
    expect(() => validarDetalle({ from: "draft", to: "archived" }, "ChallengeClosed")).toThrow();
  });

  it("auditar, la puerta del módulo, lo aplica: la nota rechaza y no escribe", async () => {
    const { tx, llamadas } = txEspia();
    await expect(
      auditar(tx, ctx, "NeedInfoRequested", "need", NECESIDAD, false, {
        nota: "Se pidió acta de la reunión de vecinos",
      }),
    ).rejects.toThrow();
    expect(llamadas).toHaveLength(0);

    const bien = txEspia();
    await auditar(bien.tx, ctx, "NeedAdmitted", "need", NECESIDAD, false, {
      from: "draft",
      to: "structured",
      visibility: "ecosystem",
    });
    expect(bien.llamadas.filter((s) => s.includes("INSERT INTO audit_event"))).toHaveLength(1);
  });

  it("detalleParaLeer: de una fila con nota vieja sale sólo lo que cumple", () => {
    expect(
      detalleParaLeer("NeedAdmitted", {
        from: "draft",
        to: "structured",
        visibility: "ecosystem",
        nota: "con espacios dentro",
      }),
    ).toEqual({ from: "draft", to: "structured", visibility: "ecosystem" });
    expect(detalleParaLeer("NeedInfoRequested", { status: "draft", note: "vieja" })).toEqual({ status: "draft" });
  });
});

/**
 * 0089, #343. Responder una invitación es el cuarto acto en que una persona
 * escribe un texto —la nota de la respuesta—, y desde la 0089 lo escribe
 * además OTRA organización: la invitada. La nota vive en
 * `collaboration_invitation.response_note`; el evento sólo dice qué se
 * respondió y por qué capacidad se invitó.
 */
describe("#343 · el detalle cerrado de la respuesta a una invitación", () => {
  const EVENTO = "CollaborationInvitationAnswered";
  const DESAFIO = "d3430000-0000-4000-8000-000000000001";
  const CAPACIDAD = "e3430000-0000-4000-8000-000000000001";

  it("EL LADO QUE DEBE PASAR: qué se respondió y por qué capacidad", () => {
    for (const disposition of ["aceptada", "rechazada"]) {
      expect(
        () => validarDetalle({ subjectId: DESAFIO, disposition, capabilityId: CAPACIDAD }, EVENTO),
        disposition,
      ).not.toThrow();
    }
    // Lo que escribía el API antes de la 0089 sigue siendo válido.
    expect(() => validarDetalle({ subjectId: DESAFIO, disposition: "aceptada" }, EVENTO)).not.toThrow();
    expect(() => validarDetalle({}, EVENTO)).not.toThrow();
  });

  it("EL LADO QUE DEBE CAER: la nota, una respuesta inventada y lo que no es un identificador", () => {
    for (const malo of [
      // La nota, con o sin espacios: no es de aquí.
      { disposition: "aceptada", reason: "Confidencial" },
      { disposition: "aceptada", outcomeCode: "SinCupo" },
      // Una «respuesta» que no lo es. `expirada` la pone el tiempo, no una persona.
      { disposition: "expirada" },
      { disposition: "JuanPerez" },
      { disposition: true },
      // El sujeto y la capacidad son uuid, no «algo sin espacios».
      { subjectId: "undefined", disposition: "aceptada" },
      { disposition: "aceptada", capabilityId: "LaboratorioDePoscosecha" },
      // Y nada de otra familia: ni estados del desafío ni quién revisó.
      { disposition: "aceptada", from: "published", to: "closed" },
      { disposition: "aceptada", reviewerOrganizationId: DESAFIO },
      { disposition: "aceptada", organizationId: DESAFIO },
    ]) {
      expect(() => validarDetalle(malo, EVENTO), JSON.stringify(malo)).toThrow();
    }
  });

  it("registrarEvento lo aplica: con la nota dentro rechaza y no escribe", async () => {
    const { tx, llamadas } = txEspia();
    await expect(
      registrarEvento(tx, ctx, {
        eventType: EVENTO,
        subjectType: "challenge",
        subjectId: DESAFIO,
        detail: { disposition: "rechazada", capabilityId: CAPACIDAD, reason: "SinCupo" },
      }),
    ).rejects.toThrow();
    expect(llamadas.some((s) => s.includes("INSERT INTO audit_event"))).toBe(false);
  });

  /*
   * P8 (concilio del 13-10-2026). El evento dice además DE QUÉ LADO vino la
   * respuesta: `invited` (la organización invitada) o `inviter` (la que invita
   * la anotó). Son los dos códigos que publica el API. No es una persona: quién
   * firma ya está en `actor_identity`.
   */
  it("P8 · EL LADO QUE DEBE PASAR: el lado de la respuesta, con sus dos códigos", () => {
    for (const respondedBy of ["invited", "inviter"]) {
      expect(
        () => validarDetalle({ subjectId: DESAFIO, disposition: "aceptada", capabilityId: CAPACIDAD, respondedBy }, EVENTO),
        respondedBy,
      ).not.toThrow();
    }
    // Y se sirve al leer.
    expect(
      detalleParaLeer(EVENTO, { subjectId: DESAFIO, disposition: "rechazada", capabilityId: CAPACIDAD, respondedBy: "invited" }),
    ).toEqual({ subjectId: DESAFIO, disposition: "rechazada", capabilityId: CAPACIDAD, respondedBy: "invited" });
  });

  it("P8 · EL LADO QUE DEBE CAER: en `respondedBy` no entra una persona, ni el vocabulario de la columna, ni otra cosa", () => {
    for (const respondedBy of [
      // Una persona: ni su identificador ni su nombre. El lado es un código.
      "00000000-0000-4000-8000-000000000031",
      "MariaSoto",
      // El vocabulario de la COLUMNA no es el del API: aquí va el del API.
      "invitada",
      "quien_invita",
      // Ni una organización, ni un tercer lado, ni algo que no es texto.
      DESAFIO,
      "ambas",
      "INVITED",
      true,
      1,
    ]) {
      expect(
        () => validarDetalle({ subjectId: DESAFIO, disposition: "aceptada", capabilityId: CAPACIDAD, respondedBy }, EVENTO),
        JSON.stringify(respondedBy),
      ).toThrow();
    }
    // Y de una fila que lo trajera mal escrito, al leer no sale.
    expect(
      detalleParaLeer(EVENTO, { subjectId: DESAFIO, disposition: "aceptada", respondedBy: "MariaSoto" }),
    ).toEqual({ subjectId: DESAFIO, disposition: "aceptada" });
  });

  it("detalleParaLeer: de una fila anterior a la 0089 sale la respuesta, y el sujeto si era un uuid", () => {
    // Antes de la 0089 el evento llevaba el id del CANDIDATO como sujeto. Es un
    // uuid: sale. Lo que no sale es lo que hoy no se dejaría escribir.
    expect(
      detalleParaLeer(EVENTO, { subjectId: DESAFIO, disposition: "aceptada", reason: "SinCupo", from: "published" }),
    ).toEqual({ subjectId: DESAFIO, disposition: "aceptada" });
  });
});

describe("las TRES puertas lo aplican", () => {
  it("registrarEvento (el módulo de auditoría) rechaza y no escribe", async () => {
    const { tx, llamadas } = txEspia();
    await expect(
      registrarEvento(tx, ctx, {
        eventType: "NeedCreated",
        subjectType: "need",
        subjectId: SUJETO,
        detail: { contacto: "ana" } as never,
      }),
    ).rejects.toThrow();
    // Ni el SET del tenant llega a importar: lo que cuenta es que no hay INSERT.
    expect(llamadas.some((s) => s.includes("INSERT INTO audit_event"))).toBe(false);
  });

  it("anotar (el módulo de desafíos) rechaza y no escribe", async () => {
    const { tx, llamadas } = txEspia();
    // `anotar` valida de forma SÍNCRONA antes de devolver la promesa del query,
    // así que lanza al llamarla y no al esperarla. Envolverlo en
    // `Promise.resolve` no lo convierte en un rechazo: la excepción sale antes.
    expect(() =>
      anotar(tx, ctx, "ChallengeSubmitted", SUJETO, { contacto: "ana" } as never),
    ).toThrow();
    expect(llamadas).toHaveLength(0);
  });

  it("auditar (el módulo de necesidades) rechaza y no escribe", async () => {
    const { tx, llamadas } = txEspia();
    await expect(
      auditar(tx, ctx, "NeedCreated", "need", SUJETO, false, { contacto: "ana" } as never),
    ).rejects.toThrow();
    expect(llamadas).toHaveLength(0);
  });
});

/**
 * #314 G4b (I-31). Corregir un instrumento de financiamiento deja de qué URL a
 * qué URL. Una URL no cabe en `VALOR_SEGURO`, así que las dos claves llevan su
 * propia regla dentro del detalle cerrado del evento, y sólo ahí.
 */
describe("#314 G4b · el detalle cerrado de la corrección de un instrumento", () => {
  const EVENTO = "FundingInstrumentUpdated";
  const INSTRUMENTO = "f3140000-0000-4000-8000-000000000001";

  it("EL LADO QUE DEBE PASAR: la URL de antes y la de después, largas y con arroba en la ruta", () => {
    const larga = `https://www.corfo.cl/sites/cpp/convocatorias/voucher/${"a".repeat(80)}`;
    expect(VALOR_SEGURO.test(larga)).toBe(false);
    expect(() =>
      validarDetalle({ subjectId: INSTRUMENTO, previousUrl: "https://medium.com/@sercotec/fondo", officialUrl: larga }, EVENTO),
    ).not.toThrow();
    expect(() => validarDetalle({ subjectId: INSTRUMENTO }, EVENTO)).not.toThrow();
  });

  it("EL LADO QUE DEBE CAER: texto, credencial, consulta o fragmento (O3), invisibles y lo que no es http", () => {
    for (const malo of [
      { previousUrl: "Página vieja de CORFO" },
      { officialUrl: "https://usuario@corfo.cl/voucher" },
      { officialUrl: "https://corfo.cl/v?email=ana%40gmail.com" },
      { officialUrl: "https://corfo.cl/v#token" },
      { officialUrl: "https://corfo.cl/a\u0085b" },
      { officialUrl: "mailto:ana@corfo.cl" },
      { officialUrl: "javascript:alert(1)" },
      { officialUrl: `https://a.cl/${"x".repeat(2100)}` },
      { name: "Voucher" },
      { reason: "Confidencial" },
      { subjectId: "undefined" },
    ]) {
      expect(() => validarDetalle(malo, EVENTO), JSON.stringify(malo).slice(0, 80)).toThrow();
    }
  });

  it("fuera de ese evento, una URL con consulta sigue sin entrar", () => {
    expect(() => validarDetalle({ officialUrl: "https://a.cl/x?y=1" }, "FundingSourceUpdated")).toThrow();
  });

  it("y al LEER sale igual que se escribió; una fila con consulta no sale", () => {
    const detalle = { subjectId: INSTRUMENTO, previousUrl: "https://a.cl/x", officialUrl: "https://b.cl/@z" };
    expect(detalleParaLeer(EVENTO, detalle)).toEqual(detalle);
    expect(detalleParaLeer(EVENTO, { ...detalle, previousUrl: "https://a.cl/x?t=1" })).toEqual({
      subjectId: INSTRUMENTO,
      officialUrl: "https://b.cl/@z",
    });
  });
});
