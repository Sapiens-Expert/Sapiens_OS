import {spawn} from 'node:child_process';
import {existsSync, mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const chrome=process.env.CHROME_PATH||['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/usr/bin/google-chrome','/usr/bin/chromium'].find(existsSync);
if(!chrome)throw Error('Set CHROME_PATH to a Chrome or Chromium binary.');
const port=9000+Math.floor(Math.random()*1000);
const profile=mkdtempSync(join(tmpdir(),'sapiens-ux-smoke-'));
const proc=spawn(chrome,['--headless=new','--no-first-run','--no-default-browser-check','--disable-gpu','--remote-debugging-port='+port,'--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
async function pause(ms){return new Promise(r=>setTimeout(r,ms))}
let target;for(let n=0;n<50;n++){try{const pages=await(await fetch('http://127.0.0.1:'+port+'/json')).json();target=pages.find(p=>p.type==='page');if(target)break}catch{}await pause(100)}
if(!target)throw Error('Chrome remote debugging unavailable');
const ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true})});let next=1;const pending=new Map();ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id&&pending.has(m.id)){const [r,j]=pending.get(m.id);pending.delete(m.id);m.error?j(Error(JSON.stringify(m.error))):r(m.result)}});function call(method,params={}){return new Promise((r,j)=>{const id=next++;pending.set(id,[r,j]);ws.send(JSON.stringify({id,method,params}))})}async function ev(expression){const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value}
async function navigate(path){await call('Page.navigate',{url:new URL(path,'file://'+root).href});for(let i=0;i<50;i++){await pause(100);const ready=await ev('document.readyState');if(ready==='complete')return}throw Error('Page did not load')}
const assert=(p,m)=>{if(!p)throw Error(m)};
try{
 await navigate('dashboard/index.html');await ev('window.confirm=()=>true');
 assert(await ev("document.querySelectorAll('#domain-map button').length")===10,'ten clickable areas');
 assert(await ev("document.querySelector('#profile-status').textContent") === '', 'empty status initially');
 await ev("document.querySelector('#domain-map button').click()");
 assert(await ev("!document.querySelector('#domain-editor').hidden"),'area editor opens');
 await ev("document.querySelector('#domain-status').value='mixed';document.querySelector('#domain-note').value='My own note';document.querySelector('#done-domain').click()");
 assert(await ev("document.querySelector('#domain-map button').textContent.includes('My own note')"),'area saves');
 const invalid=JSON.stringify({schema:'wrong',domains:{Sleep:{status:'supportive'}}});
 await ev(`(async()=>{const i=document.querySelector('#profile');Object.defineProperty(i,'files',{configurable:true,value:[new File([${JSON.stringify(invalid)}],'bad.json',{type:'application/json'})]});i.dispatchEvent(new Event('change'));await new Promise(r=>setTimeout(r,50))})()`);
 assert(await ev("document.querySelector('#domain-map button').textContent.includes('My own note')"),'invalid file preserves answer');
 assert(await ev("document.querySelector('#profile-status').textContent.includes('Could not load')"),'invalid file reports error');
 const valid=JSON.stringify({schema:'sapiens-os-session-v1',domains:{Rest:{status:'mixed',note:'Partial export',focus:true}},note:'Week note'});
 await ev(`(async()=>{const i=document.querySelector('#profile');Object.defineProperty(i,'files',{configurable:true,value:[new File([${JSON.stringify(valid)}],'partial.json',{type:'application/json'})]});i.dispatchEvent(new Event('change'));await new Promise(r=>setTimeout(r,50))})()`);
 assert(await ev("document.querySelector('#profile-status').textContent.includes('loaded')"),'valid partial file loads');
 assert(await ev("document.querySelectorAll('#domain-map li[data-status=mixed]').length")===1,'partial file replaces map');
 assert(await ev("document.querySelector('#note').value") === 'Week note','partial note loads');
 await ev("document.querySelector('#example-profile').click()");
 assert(await ev("!document.querySelector('#example-banner').hidden && document.querySelector('#download').disabled"),'fictional example isolated');
 await ev("document.querySelector('#exit-example').click()");
 assert(await ev("document.querySelector('#example-banner').hidden && !document.querySelector('#download').disabled"),'example exits');
 await ev("document.querySelector('#sample-sleep').click()");
 assert(await ev("document.querySelector('#trend-empty').classList.contains('hidden')"),'offline trend example loads');
 await call('Emulation.setDeviceMetricsOverride',{width:320,height:700,deviceScaleFactor:1,mobile:true});
 assert(await ev("document.documentElement.scrollWidth<=window.innerWidth"),'dashboard fits 320px');
 await navigate('docs/paths/FITNESS.html');
 assert(await ev("document.querySelector('h1').textContent") === 'Fitness path','fitness guide readable');
 await navigate('operator/guide.html');
 assert(await ev("document.querySelector('h1').textContent") === 'Operator pack','operator guide readable');
 await navigate('habits/index.html');await ev('window.confirm=()=>true');
 assert(await ev("document.querySelector('#log-section').hidden"),'log gated before plan');
 assert(await ev("document.documentElement.scrollWidth<=window.innerWidth"),'routine fits 320px');
 await ev("document.querySelector('#continue-plan').click()");
 assert(await ev("document.querySelector('#plan-status').textContent.includes('Write one small action')"),'empty plan error');
 await ev("document.querySelector('#action').value='Walk';document.querySelector('#cue').value='After lunch';document.querySelector('#continue-plan').click()");
 assert(await ev("!document.querySelector('#log-section').hidden"),'plan opens log');
 assert(await ev("document.querySelector('#choice').value") === '', 'choice has no success default');
 await ev("document.querySelector('#add').click()");
 assert(await ev("document.querySelector('#entries').children.length")===0,'missing choice blocked');
 await ev("document.querySelector('#try-example').click()");
 assert(await ev("document.querySelector('#example-banner').hidden")===false,'habit sample banner');
 assert(await ev("document.querySelector('#save').disabled")===true,'habit sample download disabled');
 console.log('Browser smoke passed');
}catch(e){console.error(e);process.exitCode=1}finally{ws.close();proc.kill();await new Promise(resolve=>{if(proc.exitCode!==null)resolve();else proc.once('exit',resolve)});rmSync(profile,{recursive:true,force:true})}
