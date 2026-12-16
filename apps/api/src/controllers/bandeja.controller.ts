/**
 * La bandeja de trabajo — VT-CORE-RF-001, VT-UX-WQ-001, VT-UX-NEXT-001,
 * VT-UX-STATE-001.
 *
 * Cuatro requisitos, la misma carencia contada desde cuatro sitios: pendientes,
 * plazos, atrasos y **la siguiente acción escrita**. Medido antes de escribir
 * esto: la pantalla de inicio se llama «Mi trabajo» y no traía ninguna de las
 * cuatro cosas.
 *
 * ─────────────────────────────────────────────────────── QUÉ HACE ESTE ARCHIVO
 *
 * Componer, y nada más. Cada módulo dice qué está pendiente de SUS objetos —la
 * regla vive con el dominio que la hace cierta— y aquí se juntan, se calcula la
 * urgencia contra el reloj y se ordenan. Ninguna regla de negocio vive aquí, y
 * eso es lo que impide que esta bandeja se convierta en una copia envejecida de
 * las reglas de cuatro módulos.
 *
 * ────────────────────────────────────────────────── LO QUE LA BANDEJA NO TRAE
 *
 * Sólo cuatro tipos: desafíos por revisar o devueltos, proyectos con plazo,
 * acuerdos de reunión abiertos con fecha y convenios vigentes que caducan. Es lo
 * que HOY tiene fecha o estado de espera en el modelo.
 *
 * No trae prácticas, formación, indicadores ni financiamiento. Formación,
 * indicadores y financiamiento: ninguno tiene hoy un estado que signifique
 * «alguien tiene que hacer algo con esto». Prácticas (M07): la Oleada A sí
 * crea estados de espera (asignación en curso con `ends_on`, postulación
 * `postulada`), pero la decisión del dueño **D11** mantiene las prácticas
 * fuera de la bandeja en esta oleada. Añadir pendientes inventados o
 * contradecir D11 enseñaría a ignorar la bandeja.
 *
 * Desde la 0081 hay una excepción escrita a «lo de la organización»: los
 * desafíos que OTRA organización envió a la revisión de admisibilidad de ésta
 * aparecen aquí, con el nombre de quien los presenta (`organizacion`). Es el
 * pendiente que hacía falta para que la operación base se pudiera completar.
 *
 * Y desde la 0089 (#343) hay una segunda, por lo mismo: las INVITACIONES a
 * colaborar que esta organización recibió y todavía no respondió. Hasta
 * entonces la invitada no se enteraba nunca: la empresa invitaba, la pantalla
 * decía «Invitación enviada» y a la universidad su bandeja le decía «No hay
 * nada pendiente». Es el quinto tipo, y éste sí tiene estado de espera y fecha:
 * `enviada`, con el plazo de la invitación.
 *
 * Y es la bandeja de la ORGANIZACIÓN, no de la persona: RLS acota al tenant, y
 * repartir por persona exige una asignación que hoy sólo existe en los acuerdos
 * de reunión. Está dicho aquí para que no se confunda con un descuido.
 */
import { Controller, Get, Req } from "@nestjs/common";
import type { Request } from "express";
import { RequirePolicy } from "../guards/policy.guard";
import { enTransaccion } from "../db/pool";
import { exigirBaseDeDatos, exigirContexto } from "./needs.controller";
import {
  ordenarPendientes,
  urgenciaDe,
  diasHastaElPlazo,
  type Pendiente,
} from "../bandeja/pendiente";
import * as desafios from "../modules/challenges/challenge.service";
import * as invitaciones from "../modules/matching/match.service";
import * as proyectos from "../modules/projects/project.service";
import * as reuniones from "../modules/meetings/meeting.service";
import * as convenios from "../modules/agreements/agreement.service";

/** Lo que cada módulo devuelve: la forma de `Pendiente` menos lo que se calcula. */
type SinUrgencia = Omit<Pendiente, "urgencia">;

@Controller("work-queue")
export class BandejaController {
  /**
   * `need.view` y no una policy propia: la bandeja no enseña nada que quien la
   * pide no pudiera ver entrando a cada ficha —de hecho RLS la acota igual—, así
   * que exigir un permiso nuevo sería inventar una puerta donde no hay pared.
   */
  @Get()
  @RequirePolicy("need.view")
  async listar(@Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);

    const ahora = new Date();
    const crudos: SinUrgencia[] = await enTransaccion(async (tx) => {
      // Los desafíos van ANTES y solos, no dentro del `Promise.all`: su consulta
      // declara el alcance de revisión de admisibilidad (0081) —la bandeja de
      // quien revisa trae lo que otra organización le envió— y ese alcance dura
      // hasta que la función lo retira. Intercalado con las otras tres, las
      // demás consultas correrían con un alcance que no es el suyo.
      const deDesafios = await desafios.pendientes(tx, ctx);
      // Las invitaciones recibidas (0089), también ANTES y solas, y DESPUÉS de
      // los desafíos y no a la vez: declaran otro alcance —el de invitación—, el
      // GUC lleva un solo valor y cada función retira el suyo al terminar.
      const deInvitaciones = await invitaciones.pendientes(tx, ctx);
      const partes = await Promise.all([
        proyectos.pendientes(tx, ctx),
        reuniones.pendientes(tx, ctx),
        convenios.pendientes(tx, ctx),
      ]);
      return [deDesafios, deInvitaciones, ...partes].flat() as SinUrgencia[];
    });

    const items = ordenarPendientes(
      crudos.map((p) => ({ ...p, urgencia: urgenciaDe(diasHastaElPlazo(p.plazo, ahora)) })),
    );

    return {
      items,
      // Los tres contadores que el requisito nombra, calculados sobre la misma
      // lista que se devuelve: si contáramos aparte, la cifra y la lista podrían
      // discrepar, y entonces una de las dos mentiría.
      resumen: {
        total: items.length,
        atrasados: items.filter((i) => i.urgencia === "atrasado").length,
        porVencer: items.filter((i) => i.urgencia === "por_vencer").length,
      },
    };
  }
}
