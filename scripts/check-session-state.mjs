/** #239 / R27-P0-09. Offline SESSION_STATE guard.
 * Canonical current metadata: actualizado (ISO date, optional space + annotation),
 * rama (exact branch), sha (full commit already observed; ancestor of HEAD),
 * pr (null, or {numero, head_sha}). A PR means local head identity only, NOT
 * remote open/merged status. Fetch refs/pull/N/head explicitly before using it.
 * Historical objects must carry historico:true; their evidence is preserved but
 * is not a claim about the current checkout. No network or automatic refresh.
 * #238: in a GitHub Actions pull_request run the checkout is the PR branch, yet
 * the state it carries is the trunk's. There rama must name the PR's target
 * branch (GITHUB_BASE_REF): a state naming the PR branch would pass in the PR
 * and turn the target red on merge. All three signals are required (Actions, a
 * pull_request event, a base ref); anywhere else the checked-out branch rules.
 */
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
export const MAX_AGE_DAYS = 7;
const DAY = 86400000;
export function checkSessionState(repo, now = new Date(), ciEnv = process.env) {
  const findings = [];
  const prBase = (ciEnv.GITHUB_ACTIONS === 'true' && ciEnv.GITHUB_EVENT_NAME === 'pull_request' && ciEnv.GITHUB_BASE_REF) || null;
  const fail = (message) => findings.push({status:'FAIL', message});
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
  try { execFileSync('git',['--version'],{cwd:repo,env,stdio:'pipe'}); }
  catch { return {status:'INCONCLUSIVE',findings:[{status:'INCONCLUSIVE',message:'Git no se puede ejecutar; estado no medido'}]}; }
  const git = (...args) => { try { return execFileSync('git', args, {cwd:repo,env,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim(); } catch { return null; } };
  let state;
  try { state = JSON.parse(readFileSync(resolve(repo,'gobernanza/SESSION_STATE.json'),'utf8')); }
  catch { return {status:'FAIL', findings:[{status:'FAIL',message:'SESSION_STATE ausente o JSON inválido'}]}; }
  if (!state || typeof state !== 'object' || Array.isArray(state)) return {status:'FAIL',findings:[{status:'FAIL',message:'SESSION_STATE debe ser un objeto'}]};
  // Match the established free-text annotation, but never normalize invalid dates.
  const dateText = typeof state.actualizado === 'string' && /^(\d{4}-\d{2}-\d{2})(?: .*)?$/.exec(state.actualizado)?.[1];
  const timestamp = dateText ? Date.parse(`${dateText}T00:00:00Z`) : NaN;
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0,10) !== dateText) fail('actualizado debe comenzar con una fecha ISO válida YYYY-MM-DD');
  else {
    const age = Math.floor(now.getTime()/DAY) - timestamp/DAY;
    if (age < 0 || age > MAX_AGE_DAYS) fail(`actualizado tiene ${age} días; rango permitido 0..${MAX_AGE_DAYS} días UTC`);
  }
  const head = git('rev-parse','--verify','HEAD^{commit}');
  if (!head) fail('HEAD no se puede resolver como commit');
  const branch = git('symbolic-ref','--quiet','--short','HEAD');
  if (typeof state.rama !== 'string' || git('check-ref-format','--branch',state.rama) !== state.rama) fail('rama debe ser el nombre exacto de una rama Git');
  else if (prBase) { if (state.rama !== prBase) fail(`rama ${state.rama} incompatible con la rama destino del pull request (${prBase})`); }
  else if (branch ? state.rama !== branch : git('rev-parse','--verify',`refs/heads/${state.rama}`) !== head) fail(`rama ${state.rama} incompatible con HEAD (${branch || 'detached'})`);
  const commit = (sha,label) => {
    if (typeof sha !== 'string' || !/^[a-f0-9]{40}$/.test(sha)) { fail(`${label} debe ser un SHA completo de commit disponible`); return false; }
    if (git('rev-parse','--verify',`${sha}^{commit}`) !== sha) {
      if (git('rev-parse','--is-shallow-repository') === 'true' && git('cat-file','-t',sha) === null) findings.push({status:'INCONCLUSIVE',message:`${label}: commit ausente del historial superficial; completar historia antes de verificar`});
      else fail(`${label} debe ser un SHA completo de commit disponible`);
      return false;
    }
    if (git('merge-base','--is-ancestor',sha,'HEAD') === null) {
      if (git('rev-parse','--is-shallow-repository') === 'true') findings.push({status:'INCONCLUSIVE',message:`${label}: historial superficial impide acreditar ancestry de HEAD; completar historia antes de verificar`});
      else fail(`${label} no es ancestro de HEAD`);
      return false;
    }
    return true;
  };
  commit(state.sha,'sha');
  if (state.pr !== null) {
    if (!state.pr || typeof state.pr !== 'object' || !Number.isSafeInteger(state.pr.numero) || state.pr.numero <= 0) fail('pr debe ser null o {numero entero positivo, head_sha}');
    else if (commit(state.pr.head_sha,'pr.head_sha')) {
      const ref = git('rev-parse','--verify',`refs/pull/${state.pr.numero}/head`);
      if (!ref) findings.push({status:'INCONCLUSIVE',message:`PR #${state.pr.numero}: falta refs/pull/${state.pr.numero}/head local; no se acredita identidad sin evidencia`});
      else if (ref !== state.pr.head_sha) fail(`PR #${state.pr.numero}: head_sha contradice su ref local`);
    }
  }
  function scan(value,path='') {
    if (!value || typeof value !== 'object' || value.historico === true) return;
    for (const [key,child] of Object.entries(value)) {
      if ((path || !['rama','pr'].includes(key)) && /^(rama|pr)(_|$)/.test(key)) fail(`${path ? `${path}.` : ''}${key}: referencia activa fuera de campos canónicos; consolidar o rotular objeto historico:true`);
      scan(child,path ? `${path}.${key}` : key);
    }
  }
  // The document itself may never disable validation by declaring itself historical.
  if (state.historico === true) fail('El estado raíz no puede ser histórico');
  scan(state);
  return {status:findings.some(f=>f.status==='FAIL')?'FAIL':findings.length?'INCONCLUSIVE':'PASS',findings};
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = checkSessionState(resolve(process.argv[2] || fileURLToPath(new URL('..',import.meta.url))));
  console.log(`SESSION_STATE ${result.status} (máximo ${MAX_AGE_DAYS} días UTC)`);
  for (const finding of result.findings) console.log(`${finding.status}: ${finding.message}`);
  process.exitCode = result.status === 'PASS' ? 0 : result.status === 'FAIL' ? 1 : 2;
}
