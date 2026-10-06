import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checkSessionState, MAX_AGE_DAYS } from '../check-session-state.mjs';
const script = fileURLToPath(new URL('../check-session-state.mjs',import.meta.url));
const now = new Date('2026-09-29T12:00:00Z');
// Estas pruebas corren también dentro del pull_request de Actions (#238): sin esto heredarían su rama destino.
const sinCi = Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.startsWith('GITHUB_')));
const enPr = (base)=>({GITHUB_ACTIONS:'true',GITHUB_EVENT_NAME:'pull_request',GITHUB_BASE_REF:base});
function fixture(t) {
  const repo = mkdtempSync(join(tmpdir(),'vt-session-'));
  t.after(()=>rmSync(repo,{recursive:true,force:true}));
  const env = Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.startsWith('GIT_')));
  const git = (...args)=>execFileSync('git',args,{cwd:repo,env,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  git('init','--initial-branch=main');
  git('-c','user.name=Fixture','-c','user.email=fixture@example.invalid','-c','commit.gpgsign=false','commit','--allow-empty','-m','initial');
  const sha = git('rev-parse','HEAD');
  mkdirSync(join(repo,'gobernanza'));
  const state = {actualizado:'2026-09-29',rama:'main',sha,pr:null};
  const write = ()=>writeFileSync(join(repo,'gobernanza/SESSION_STATE.json'),JSON.stringify(state));
  const check = (ciEnv={})=>{write();return checkSessionState(repo,now,ciEnv);};
  return {repo,git,sha,state,write,check};
}
test('estado actual pasa y SHA ancestor evita referencia circular',t=>{
  const f=fixture(t); f.git('-c','user.name=Fixture','-c','user.email=fixture@example.invalid','-c','commit.gpgsign=false','commit','--allow-empty','-m','later');
  assert.equal(f.check().status,'PASS');
});
test('frescura límite N inclusive, N+1 y futuro fallan',t=>{
  const f=fixture(t); assert.equal(MAX_AGE_DAYS,7);
  for(const [date,status] of [['2026-09-22','PASS'],['2026-09-21','FAIL'],['2026-09-30','FAIL']]){f.state.actualizado=date;assert.equal(f.check().status,status,date);}
});
test('fecha inválida o ausente nunca se normaliza',t=>{
  const f=fixture(t);for(const date of [null,'2026-02-30','2026-13-01','2026-09-29garbage']) {f.state.actualizado=date;assert.equal(f.check().status,'FAIL',String(date));}
  f.state.actualizado='2026-09-29 (evidencia L-XXX)';assert.equal(f.check().status,'PASS');
});
test('rama actual incompatible y legacy descrita fallan',t=>{
  const f=fixture(t);for(const branch of ['otra','main (PR #185 -> main)','--help']){f.state.rama=branch;assert.equal(f.check().status,'FAIL');}
});
test('detached sólo acredita ref local que apunta exactamente HEAD',t=>{
  const f=fixture(t);f.git('checkout','--detach');assert.equal(f.check().status,'PASS');f.state.rama='ausente';assert.equal(f.check().status,'FAIL');
});
test('SHA requerido, completo y commit alcanzable',t=>{
  const f=fixture(t);for(const sha of [null,f.sha.slice(0,7),'a'.repeat(40)]){f.state.sha=sha;assert.equal(f.check().status,'FAIL');}
  f.git('checkout','--orphan','unrelated');f.git('-c','user.name=Fixture','-c','user.email=fixture@example.invalid','-c','commit.gpgsign=false','commit','--allow-empty','-m','other');const unrelated=f.git('rev-parse','HEAD');f.git('checkout','main');f.state.sha=unrelated;assert.equal(f.check().status,'FAIL');
});
test('historia shallow incompleta es INCONCLUSIVE aunque el commit exista localmente',t=>{
  const f=fixture(t);
  f.git('-c','user.name=Fixture','-c','user.email=fixture@example.invalid','-c','commit.gpgsign=false','commit','--allow-empty','-m','later');
  const clone=join(f.repo,'shallow');
  f.git('clone','--depth=1',pathToFileURL(f.repo).href,clone);
  const git=(...args)=>execFileSync('git',args,{cwd:clone,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  mkdirSync(join(clone,'gobernanza'));
  writeFileSync(join(clone,'gobernanza/SESSION_STATE.json'),JSON.stringify(f.state));
  assert.equal(checkSessionState(clone,now,{}).status,'INCONCLUSIVE','commit ausente en clone superficial');
  git('fetch','--depth=1','origin',f.sha);
  assert.equal(git('rev-parse','--is-shallow-repository'),'true');
  assert.equal(git('rev-parse','--verify',`${f.sha}^{commit}`),f.sha);
  assert.equal(checkSessionState(clone,now,{}).status,'INCONCLUSIVE');
  git('fetch','--unshallow','origin');
  assert.equal(checkSessionState(clone,now,{}).status,'PASS');
});
test('PR positivo requiere ref local y SHA compatible; mensaje merge no es evidencia',t=>{
  const f=fixture(t);f.state.pr={numero:185,head_sha:f.sha};assert.equal(f.check().status,'INCONCLUSIVE');
  f.git('update-ref','refs/pull/185/head',f.sha);assert.equal(f.check().status,'PASS');
  f.git('-c','user.name=Fixture','-c','user.email=fixture@example.invalid','-c','commit.gpgsign=false','commit','--allow-empty','-m','merge (#185)');
  f.state.pr.head_sha=f.git('rev-parse','HEAD');assert.equal(f.check().status,'FAIL');
});
test('PR ausente o número inválido falla',t=>{
  const f=fixture(t);for(const pr of [undefined,'#185',{numero:'185',head_sha:f.sha},{numero:-1,head_sha:f.sha}]){f.state.pr=pr;assert.equal(f.check().status,'FAIL');}
});
test('histórico explícito preservado; referencia anidada activa rechazada',t=>{
  const f=fixture(t);f.state.anterior={rama:'vieja',pr:'abierto'};assert.equal(f.check().status,'FAIL');f.state.anterior.historico=true;assert.equal(f.check().status,'PASS');f.state.historico=true;assert.equal(f.check().status,'FAIL');
});
test('QA: variantes rama/pr en raíz no eluden el control',t=>{
  const f=fixture(t);f.state.rama_e0='otra';assert.equal(f.check().status,'FAIL');delete f.state.rama_e0;f.state.pr_e0='#185';assert.equal(f.check().status,'FAIL');
});
test('QA: Git no ejecutable es INCONCLUSIVE y no acusa metadatos inválidos',t=>{
  const f=fixture(t);f.write();const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>key.toLowerCase()!=='path'));
  const result=spawnSync(process.execPath,[script,f.repo],{env:{...env,PATH:''},encoding:'utf8'});assert.equal(result.status,2);assert.match(result.stdout,/INCONCLUSIVE/);
});
test('CLI propaga FAIL para JSON malformado y PASS desde cwd externo',t=>{
  const f=fixture(t);f.state.actualizado=new Date().toISOString().slice(0,10);f.write();
  const run=()=>spawnSync(process.execPath,[script,f.repo],{cwd:tmpdir(),env:sinCi,encoding:'utf8'});
  assert.equal(run().status,0);writeFileSync(join(f.repo,'gobernanza/SESSION_STATE.json'),'{');assert.equal(run().status,1);
});
test('CLI propaga INCONCLUSIVE cuando falta evidencia local de PR',t=>{
  const f=fixture(t);f.state.actualizado=new Date().toISOString().slice(0,10);f.state.pr={numero:185,head_sha:f.sha};f.write();assert.equal(spawnSync(process.execPath,[script,f.repo],{env:sinCi}).status,2);
});
test('#238: en un pull_request de Actions rama se compara con la rama destino, no con la del PR',t=>{
  const f=fixture(t);f.git('checkout','-b','ci/arreglo');
  assert.equal(f.check().status,'FAIL','fuera de un PR manda la rama del checkout');
  assert.equal(f.check(enPr('main')).status,'PASS');
  assert.equal(f.check(enPr('dev')).status,'FAIL','el estado no describe la rama destino');
  f.state.rama='ci/arreglo';assert.equal(f.check(enPr('main')).status,'FAIL','nombrar la rama del PR dejaría main en rojo al mezclar');
});
test('#238: sin las tres señales del pull_request vale la regla estricta',t=>{
  const f=fixture(t);f.git('checkout','-b','ci/arreglo');
  for(const ciEnv of [{GITHUB_BASE_REF:'main'},{GITHUB_EVENT_NAME:'pull_request',GITHUB_BASE_REF:'main'},{...enPr('main'),GITHUB_ACTIONS:'false'},{...enPr('main'),GITHUB_EVENT_NAME:'push'},{...enPr('main'),GITHUB_EVENT_NAME:'workflow_dispatch'},enPr(''),{GITHUB_ACTIONS:'true',GITHUB_EVENT_NAME:'pull_request'}]) assert.equal(f.check(ciEnv).status,'FAIL',JSON.stringify(ciEnv));
});
test('#238: dentro del pull_request frescura, sha y pr se exigen igual',t=>{
  const f=fixture(t);f.git('checkout','-b','ci/arreglo');
  f.state.actualizado='2026-09-21';assert.equal(f.check(enPr('main')).status,'FAIL','frescura');f.state.actualizado='2026-09-29';
  f.state.sha='a'.repeat(40);assert.equal(f.check(enPr('main')).status,'FAIL','sha');f.state.sha=f.sha;
  f.state.pr={numero:185,head_sha:f.sha};assert.equal(f.check(enPr('main')).status,'INCONCLUSIVE','pr sin ref local');
  f.state.pr=null;f.state.rama='--help';assert.equal(f.check(enPr('--help')).status,'FAIL','rama que no es un nombre de rama');
});
test('#238: la CLI lee las señales del entorno',t=>{
  const f=fixture(t);f.git('checkout','-b','ci/arreglo');f.state.actualizado=new Date().toISOString().slice(0,10);f.write();
  const run=(extra)=>spawnSync(process.execPath,[script,f.repo],{env:{...sinCi,...extra},encoding:'utf8'});
  assert.equal(run({}).status,1);assert.equal(run(enPr('main')).status,0);
  const rojo=run(enPr('dev'));assert.equal(rojo.status,1);assert.match(rojo.stdout,/rama destino del pull request \(dev\)/);
});
test('verify completo y rápido ejecutan el control antes de bifurcar',()=>{
  const source=readFileSync(new URL('../verify.sh',import.meta.url),'utf8');
  const call=source.indexOf('node scripts/check-session-state.mjs');assert.ok(call>=0,'guard no conectado');assert.ok(call<source.indexOf('paso "lint'));
});
