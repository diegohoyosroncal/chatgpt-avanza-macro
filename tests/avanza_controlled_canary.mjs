import {chromium} from 'playwright-core';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../avanza_macro_maestro_v4.user.js',import.meta.url),'utf8');
let browser=null;
const start=Date.now();
const timer=setTimeout(()=>{console.error('CANARY_TIMEOUT_35000ms');process.exit(124)},35000);
try {
 browser=await chromium.launch({
   executablePath:process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
   headless:true,timeout:10000,
   args:['--no-sandbox','--disable-dev-shm-usage','--no-first-run']
 });
 const page=await browser.newPage();
 const url='https://chatgpt.com/c/avanza-safe-fixture';
 const html="<!doctype html><html><body>\n<div data-message-author-role=\"user\">Control local AVZ4-canary-ticket</div>\n<div id=\"assistant\" data-message-author-role=\"assistant\">Usando herramientas; respuesta parcial.</div>\n<form id=\"composer\"><textarea id=\"prompt-textarea\"></textarea><button data-testid=\"send-button\" type=\"submit\">Enviar</button></form>\n<script>window.__SENDS=0;document.getElementById(\"composer\").addEventListener(\"submit\",function(e){\ne.preventDefault();window.__SENDS++;\nvar x=document.createElement(\"div\");x.setAttribute(\"data-message-author-role\",\"user\");\nx.textContent=document.getElementById(\"prompt-textarea\").value;document.body.appendChild(x);\ndocument.getElementById(\"prompt-textarea\").value=\"\";\n});</script></body></html>";
 await page.route('https://chatgpt.com/**',route=>route.fulfill({status:200,body:html,contentType:'text/html'}));
 await page.goto(url,{waitUntil:'domcontentloaded',timeout:10000});
 await page.evaluate(()=>{
   const now=Date.now();
   localStorage.setItem('avanza-v4-meta:chatgpt.com/c/avanza-safe-fixture',JSON.stringify({
    cycles:1,totalSent:1,stalled:0,missingReceipts:0,processId:'AVANZA-MACRO',
    objective:'Un solo envío después del cierre de respuesta',autoConsented:true,
    inFlightTicket:'AVZ4-canary-ticket',inFlightSentAt:now-8000,
    lastPercent:null,lastDenominator:null,lastDelta:null
   }));
 });
 await page.addScriptTag({content:source});
 await page.waitForFunction(()=>document.documentElement.getAttribute('data-avanza-client-version')==='4.9.1-final-receipt-gate',null,{timeout:5000});
 await page.waitForTimeout(4300);
 const premature=await page.evaluate(()=>window.__SENDS);
 if(premature!==0) throw Error('PREMATURE_SENDS_'+premature);
 await page.evaluate(()=>{
  document.getElementById('assistant').innerText='Respuesta final.\nAVANZA_CONTROL: {"status":"CONTINUE","process_id":"AVANZA-MACRO","objective":"Un solo envío después del cierre de respuesta","previous_pct":null,"current_pct":null,"delta_pp":null,"numerator":null,"denominator":null,"next_action":"Continuar prueba local","evidence":"fixture"}';
 });
 await page.waitForFunction(()=>window.__SENDS===1,null,{timeout:16000});
 await page.addScriptTag({content:source});
 await page.waitForTimeout(1600);
 const actual=await page.evaluate(()=>({
  sends:window.__SENDS,
  hosts:document.querySelectorAll('#avanza-macro-maestro-v4').length,
  version:document.documentElement.getAttribute('data-avanza-client-version')
 }));
 if(actual.sends!==1||actual.hosts!==1)throw Error('DUPLICATE_OR_MISSING_'+JSON.stringify(actual));
 console.log('CANARY_PASS',JSON.stringify({...actual,premature,elapsed_ms:Date.now()-start,scope:'isolated Chromium fixture, no ChatGPT account'}));
}catch(e){console.error('CANARY_FAIL',String(e?.stack||e));process.exitCode=1;
}finally{clearTimeout(timer);if(browser)await browser.close();}
