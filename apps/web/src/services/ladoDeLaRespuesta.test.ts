/**
 * De qué lado vino la respuesta a una invitación (concilio del 13-10-2026, P8;
 * #343).
 *
 * `ladoQueRespondio` es el único sitio de la web que interpreta `respondedBy` e
 * `invitationRespondedBy`. Lo que se fija aquí es que la pantalla NO SUPONE:
 * sólo los dos códigos del contrato dicen algo; todo lo demás es «no se sabe»,
 * y con eso se calla.
 */
import { describe, expect, it } from 'vitest';
import { ladoDichoALaInvitada, ladoDichoAQuienInvita, ladoQueRespondio } from './ladoDeLaRespuesta';

describe('ladoQueRespondio', () => {
  it('los dos códigos del contrato se devuelven tal cual', () => {
    expect(ladoQueRespondio('invited')).toBe('invited');
    expect(ladoQueRespondio('inviter')).toBe('inviter');
  });

  it('sin respuesta (`null`) o con un API anterior que no manda el campo: no se sabe', () => {
    expect(ladoQueRespondio(null)).toBeNull();
    expect(ladoQueRespondio(undefined)).toBeNull();
  });

  it('un código que esta web no conoce no se interpreta como ninguno de los dos', () => {
    // Ni el nombre de la columna de la base, ni mayúsculas, ni vacío.
    for (const otro of ['invitada', 'quien_invita', 'INVITED', 'Inviter', '', 'owner', 'both']) {
      expect(ladoQueRespondio(otro), otro).toBeNull();
    }
  });

  it('lo que no es una cadena tampoco: no se adivina a partir de un valor «verdadero»', () => {
    for (const raro of [true, 1, {}, [], { invited: true }]) {
      expect(ladoQueRespondio(raro)).toBeNull();
    }
  });
});

describe('lo que se le dice a cada parte', () => {
  it('a la INVITADA: si respondió ella, o si lo registró quien invita', () => {
    expect(ladoDichoALaInvitada('invited')).toBe('respondió tu organización');
    expect(ladoDichoALaInvitada('inviter')).toBe('la registró quien invita, no tu organización');
  });

  it('a QUIEN INVITA: si la respondió la invitada, o si lo dejó anotado ella misma', () => {
    expect(ladoDichoAQuienInvita('invited')).toBe('respondida por la organización invitada');
    expect(ladoDichoAQuienInvita('inviter')).toBe(
      'anotada por quien invita (la organización invitada no la respondió en la plataforma)',
    );
  });

  it('sin saber el lado no se dice nada: ni una frase vacía ni «no se sabe»', () => {
    expect(ladoDichoALaInvitada(null)).toBeNull();
    expect(ladoDichoAQuienInvita(null)).toBeNull();
  });

  it('a ninguna de las dos se le dice lo mismo que a la otra: «quien invita» no es «tu organización» para las dos', () => {
    // El mismo código, leído desde cada lado, es una frase distinta.
    expect(ladoDichoALaInvitada('inviter')).not.toBe(ladoDichoAQuienInvita('inviter'));
    expect(ladoDichoALaInvitada('invited')).not.toBe(ladoDichoAQuienInvita('invited'));
  });

  it('ninguna frase nombra a una persona', () => {
    const todas = [
      ladoDichoALaInvitada('invited'),
      ladoDichoALaInvitada('inviter'),
      ladoDichoAQuienInvita('invited'),
      ladoDichoAQuienInvita('inviter'),
    ].join(' ');
    expect(todas).not.toMatch(/persona|usuario|identidad|@/i);
  });
});
