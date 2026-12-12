import fs from 'node:fs';
import assert from 'node:assert/strict';

const source = fs.readFileSync(new URL('../avanza_macro_maestro_v4.user.js', import.meta.url), 'utf8');

// Syntax gate.
new Function(source);

const mustContain = [
  '@version      4.9.1',
  "4.9.1-final-receipt-gate",
  'function terminalEligible(receipt)',
  'route_classes_tried',
  'independent_frontiers_exhausted',
  'build_gap_assessed',
  'SOFT_TERMINAL_ROTATE_FRONTIER',
  'TERMINAL_REJECTED_REOPEN_UNIVERSE',
];
for (const needle of mustContain) assert.ok(source.includes(needle), 'missing: ' + needle);

const mustNotContain = [
  "if (visibleReceipt && EXIT.has(visibleReceipt.status)) return false;",
  "if(state.lastStatus&&EXIT.has(state.lastStatus)) return false;",
  "if(stopReason&&/HUMAN_GATE|NO_SAFE_ACTION|completado/i.test(stopReason)) return;",
];
for (const needle of mustNotContain) assert.ok(!source.includes(needle), 'regression: ' + needle);

console.log('continuity_terminal_guard: PASS');


// Regression: an assistant's stable partial text during a tool call must not
// trigger the next AUTO cycle. Only the final AVANZA_CONTROL line can advance.
{
  const parserStart=source.indexOf('  function parseReceipt(s) {');
  const parserEnd=source.indexOf('  function terminalEligible(receipt) {',parserStart);
  const gateStart=source.indexOf('    const reply = assistantAfter(pending.ticket);');
  const gateEnd=source.indexOf('    // Do not silently stop after just one repetition',gateStart);
  assert.ok(parserStart>=0 && parserEnd>parserStart && gateStart>=0 && gateEnd>gateStart);
  const parser=source.slice(parserStart,parserEnd);
  const gate=source.slice(gateStart,gateEnd);
  const run=new Function('answer','t','marks', [
    "const safeId=s=>String(s||'').replace(/[^A-Za-z0-9._:-]/g,'-');",
    "const pending={ticket:'AVZ4-test',sentAt:1000};",
    "const assistantAfter=()=>answer;",
    "const isGenerating=()=>false;",
    "const fingerprint=s=>String(s.length);",
    "let replyCandidate={fingerprint:String(answer.length),firstSeen:2000};",
    "const RESPONSE_STABLE_MS=3700;",
    "const now=()=>t;",
    "const setStatus=(...xs)=>marks.push(xs);",
    parser, gate, "return receipt;"
  ].join('\n'));
  const partialMarks=[];
  assert.equal(run('Herramientas en progreso...',18000,partialMarks),undefined);
  assert.ok(partialMarks.some(xs=>String(xs[0]).includes('AVANZA_CONTROL')));
  assert.equal(run('AVANZA_CONTROL: {"status":"CONTINUE"}\nContinuando herramienta',18000,[]),undefined);
  assert.equal(run('Respuesta.\nAVANZA_CONTROL: {"status":"INVALID_JSON",}',18000,[]),undefined);
  const sealed='Respuesta final.\nAVANZA_CONTROL: {"status":"CONTINUE","process_id":"AVANZA-MACRO","current_pct":null}';
  assert.equal(run(sealed,18000,[]).status,'CONTINUE');
  assert.equal(run(sealed,18000,[]).processId,'AVANZA-MACRO');
}


// Regression: A -> B (receipt disappears) -> A must restart the stability window.
{
  const gateStart=source.indexOf('    const lastLine = reply.trim().split');
  const gateEnd=source.indexOf('    // Do not silently stop after just one repetition',gateStart);
  assert.ok(gateStart>=0 && gateEnd>gateStart);
  const gate=source.slice(gateStart,gateEnd);
  const evaluate=new Function('answer','t','candidate', [
    "let replyCandidate={...candidate};",
    "const pending={ticket:'AVZ4-A-B-A',sentAt:0};",
    "const reply=answer;",
    "const assistantAfter=()=>answer;",
    "const isGenerating=()=>false;",
    "const parseReceipt=line=>line.includes('AVANZA_CONTROL:') && !line.includes('INVALID') ? {status:'CONTINUE'} : null;",
    "const fingerprint=s=>s;",
    "const RESPONSE_STABLE_MS=3700;",
    "const now=()=>t;",
    "const setStatus=()=>{};",
    "const advanced=(()=>{\n" + gate + "\nreturn true;\n})();",
    "return {candidate:replyCandidate, advanced};"
  ].join('\n'));
  const A='Answer A.\nAVANZA_CONTROL: {"status":"CONTINUE"}';
  const B='Tool call still running';
  let out=evaluate(A,1000,{fingerprint:'',firstSeen:0});
  assert.equal(out.advanced,undefined,'first A should only start tracking');
  out=evaluate(A,4000,out.candidate);
  assert.equal(out.advanced,undefined,'A before full stability interval must not advance');
  out=evaluate(B,6000,out.candidate);
  assert.deepEqual(out.candidate,{fingerprint:'',firstSeen:0},'missing receipt must reset the candidate');
  out=evaluate(A,10000,out.candidate);
  assert.equal(out.advanced,undefined,'A after B must restart the stability window');
  assert.equal(out.candidate.firstSeen,10000);
  out=evaluate(A,13000,out.candidate);
  assert.equal(out.advanced,undefined,'A still must not advance before 3700 ms');
  out=evaluate(A,13700,out.candidate);
  assert.equal(out.advanced,true,'A may advance after remaining stable for the full interval');
}
