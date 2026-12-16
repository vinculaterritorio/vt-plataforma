/**
 * El control de #339: una migración nueva que lee o toca filas lleva
 * `SET LOCAL row_security = off`, o dice por escrito por qué no aplica.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { exigeVerFilas, llevaLaLinea, excepcion, revisar } from '../check-migraciones-rls.mjs';

const GUION = fileURLToPath(new URL('../check-migraciones-rls.mjs', import.meta.url));

const conMigraciones = (ficheros, f) => {
  const dir = mkdtempSync(join(tmpdir(), 'vt-rls-'));
  try {
    for (const [nombre, sql] of Object.entries(ficheros)) writeFileSync(join(dir, nombre), sql);
    return f(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

const FK = 'ALTER TABLE challenge\n  ADD CONSTRAINT challenge_need_fk FOREIGN KEY (need_id) REFERENCES need(id);\n';
const LINEA = 'SET LOCAL row_security = off;\n';

test('detecta lo que exige ver filas', () => {
  assert.deepEqual(exigeVerFilas(FK), ['añade una clave foránea']);
  assert.deepEqual(exigeVerFilas('ALTER TABLE a ADD COLUMN b uuid REFERENCES c(id);'), ['añade una clave foránea']);
  assert.deepEqual(exigeVerFilas('ALTER TABLE a VALIDATE CONSTRAINT x;'), ['valida una restricción']);
  assert.deepEqual(exigeVerFilas('BEGIN;\nUPDATE need SET status = 1;\nCOMMIT;'), ['hace UPDATE']);
  assert.deepEqual(exigeVerFilas('DELETE FROM schema_migration WHERE version = 1;'), ['hace DELETE']);
  assert.deepEqual(exigeVerFilas('INSERT INTO a (x) SELECT y FROM b;'), ['hace INSERT … SELECT']);
  assert.deepEqual(exigeVerFilas('DO $$ BEGIN UPDATE need SET x = 1; END $$;'), ['hace UPDATE']);
});

test('no confunde políticas, disparadores, comentarios ni cuerpos de función con DML de la migración', () => {
  assert.deepEqual(exigeVerFilas('CREATE POLICY p ON need FOR UPDATE USING (true);'), []);
  assert.deepEqual(exigeVerFilas('CREATE POLICY p ON need FOR DELETE USING (organization_id = vt_current_org());'), []);
  assert.deepEqual(exigeVerFilas('CREATE TRIGGER t BEFORE UPDATE ON need FOR EACH ROW EXECUTE FUNCTION f();'), []);
  assert.deepEqual(exigeVerFilas('CREATE TABLE a (b uuid REFERENCES c(id) ON DELETE CASCADE);'), []);
  assert.deepEqual(exigeVerFilas('-- UPDATE need SET x = 1;\n/* DELETE FROM need; */\nCREATE INDEX i ON need (id);'), []);
  assert.deepEqual(
    exigeVerFilas('CREATE OR REPLACE FUNCTION f() RETURNS trigger LANGUAGE plpgsql AS $f$\nBEGIN\n  UPDATE need SET x = 1;\n  RETURN NEW;\nEND\n$f$;'),
    [],
  );
  assert.deepEqual(exigeVerFilas("INSERT INTO region (codigo, nombre) VALUES ('16', 'Ñuble');"), []);
});

test('la línea cuenta sólo si corre: comentada no vale', () => {
  assert.equal(llevaLaLinea(LINEA), true);
  assert.equal(llevaLaLinea('set local row_security to off;'), true);
  assert.equal(llevaLaLinea('-- SET LOCAL row_security = off;'), false);
  assert.equal(llevaLaLinea('SET LOCAL row_security = on;'), false);
});

test('la excepción necesita motivo', () => {
  assert.equal(excepcion('-- rls-no-aplica: la tabla nace vacía en esta migración\nALTER TABLE a ADD b int;'), 'la tabla nace vacía en esta migración');
  assert.equal(excepcion('-- rls-no-aplica:\nALTER TABLE a ADD b int;'), null);
  assert.equal(excepcion('-- rls-no-aplica:   \n'), null);
});

test('las anteriores a la regla no se miran; una nueva sin la línea falla; con la línea o con motivo pasa', () => {
  conMigraciones(
    {
      '0037_vieja.sql': FK,
      '0084_ultima_anterior.sql': FK,
      '0085_sin_linea.sql': FK,
      '0086_con_linea.sql': LINEA + FK,
      '0087_con_motivo.sql': '-- rls-no-aplica: la tabla nace vacía aquí mismo\n' + FK,
      '0088_sin_filas.sql': 'CREATE INDEX i ON need (id);',
      'SELLOS.txt': 'no es una migración',
    },
    (dir) => {
      const r = revisar(dir);
      assert.equal(r.revisadas, 4);
      assert.equal(r.fallos.length, 1);
      assert.match(r.fallos[0], /^0085_sin_linea\.sql: añade una clave foránea/);
      assert.equal(r.avisos.length, 1);
      assert.match(r.avisos[0], /0087_con_motivo\.sql.*la tabla nace vacía aquí mismo/);
    },
  );
});

test('por línea de órdenes: sale 1 y nombra la migración; sin faltas sale 0 y dice cuántas miró', () => {
  conMigraciones({ '0085_sin_linea.sql': FK }, (dir) => {
    const r = spawnSync(process.execPath, [GUION, dir], { encoding: 'utf8' });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /0085_sin_linea\.sql/);
  });
  conMigraciones({ '0085_con_linea.sql': LINEA + FK }, (dir) => {
    const r = spawnSync(process.execPath, [GUION, dir], { encoding: 'utf8' });
    assert.equal(r.status, 0);
    assert.match(r.stdout, /revisadas: 1 · con excepción escrita: 0 · en falta: 0/);
  });
});

test('el árbol real cumple la regla', () => {
  const r = spawnSync(process.execPath, [GUION], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
});

test('una migración posterior a 0138 sin línea ni motivo sigue fallando', () => {
  conMigraciones({ '0142_nueva_sin_linea.sql': FK }, (dir) => {
    const r = revisar(dir);
    assert.equal(r.fallos.length, 1);
    assert.match(r.fallos[0], /^0142_nueva_sin_linea\.sql:/);
  });
});
