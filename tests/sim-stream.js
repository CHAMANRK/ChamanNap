// 1.55000.0 voice V2 + chat streaming. Run: cd chaman-nap/www && node ../tests/sim-stream.js
// Native Stream plugin (open / poll / close) and Voice plugin are mocked. Scripted SSE streams, the chat element is a tiny real DOM.
const vm=require('vm'),fs=require('fs');
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('PASS',m)}else{fail++;console.log('FAIL',m)}};
const handlers={},els={};
const add=(sel,t,f)=>{(handlers[sel+':'+t]=handlers[sel+':'+t]||[]).push(f)};
const mk=sel=>{const cls=new Set(),cl={add(c){cls.add(c)},remove(c){cls.delete(c)},toggle(c,f){const on=f===undefined?!cls.has(c):!!f;if(on)cls.add(c);else cls.delete(c);return on},contains:c=>cls.has(c)};
  const o={value:'',style:{},dataset:{},options:[],hidden:false,classList:cl,addEventListener(t,f){add(sel,t,f)},insertAdjacentHTML(pos,h){(o.ins=o.ins||[]).push([pos,h])},querySelectorAll(){return[]},querySelector(){return mk('x')},closest(){return null},setAttribute(a,v){(o.attrs=o.attrs||{})[a]=v},
  dispatchEvent(e){(handlers[sel+':'+e.type]||[]).forEach(f=>f({type:e.type,preventDefault(){},target:o}))}};
  let h='';Object.defineProperty(o,'innerHTML',{get(){return h},set(v){h=v;if(sel==='#prov')o.options=v.split('<option').slice(1)}});return o};
const doc={querySelector:s=>els[s]||(els[s]=mk(s)),createElement:()=>mk('c'),body:mk('body'),documentElement:{dataset:{}},hidden:false,addEventListener(){}};
const store={};
let script=[],n=0;
const calls=[];
let PARTIAL={text:'',seq:0},LISTEN={text:'aaj ka mausam batao'},ELFAIL={},PLAYWAIT=null,ELCALLS=0,ANDROID_FAIL=false;
const ctx={document:doc,localStorage:{getItem:k=>store[k]||null,setItem:(k,v)=>{store[k]=v}},matchMedia:()=>({matches:true,addEventListener(){}}),navigator:{},console,
  setTimeout:(f,ms)=>setTimeout(f,Math.min(ms,3)),clearTimeout,setInterval,clearInterval,URL,Image:function(){},
  Event:class{constructor(t,o){this.type=t;Object.assign(this,o||{})}},
  fetch:async()=>{const s=script[n++]||{msg:'(sim: script khatam)'};return{ok:true,status:200,json:async()=>({choices:[{message:{role:'assistant',content:s.msg}}]}),text:async()=>''}}};
ctx.window=ctx;

const err=(m,code)=>Object.assign(new Error(m),{code});
ctx.Capacitor={nativePromise:async(pl,m,o)=>{
  calls.push({pl,m,o});
  if(pl!=='Voice')return m==='bubble'?{ok:false}:{};
  if(m==='listen'){if(LISTEN.err)throw err(LISTEN.err,LISTEN.code);return LISTEN}
  if(m==='partial')return PARTIAL;
  if(m==='ttsFetch'){ELCALLS++;const f=ELFAIL[o.key];if(f)throw err('HTTP '+f+' x',String(f));return{path:'/cache/vc_'+ELCALLS+'.mp3'}}
  if(m==='play'){if(PLAYWAIT)await PLAYWAIT;return{done:true}}
  if(m==='speakAndroid'){if(ANDROID_FAIL)throw err('no tts','NO_TTS');return{done:true}}
  if(m==='elGet')return{items:o.what==='voices'?[{id:'voiceA1',name:'Anaya',info:'premade'}]:[{id:'eleven_multilingual_v2',name:'Multilingual v2',info:'29 languages'}]};
  return{}}};
const ctxChat=(()=>{const c={children:[],scrollTop:0,scrollHeight:100,clientHeight:100,
  querySelector(s){return s==='#stlive'?(c.children.find(e=>e.id==='stlive')||null):null},
  appendChild(e){e.parentNode=c;c.children.push(e);return e},removeChild(e){c.children=c.children.filter(x=>x!==e);e.parentNode=null},
  addEventListener(){},classList:{add(){},remove(){},toggle(){},contains:()=>false}};
  let h='';Object.defineProperty(c,'innerHTML',{get(){return h},set(v){h=v;c.children=[]}});return c})();
els['#chat']=ctxChat;
let STREAMS=[],SCOUNT=0,NOSTREAM=false,EV=[],SNAP=[],ONPOLL=null;
const sse=(chunks,o)=>{o=o||{};const steps=chunks.map(c=>({lines:[JSON.stringify(c)],delay:o.delay||0}));steps.push({lines:['[DONE]'],done:true,delay:o.lastDelay||0});return{status:200,steps,err:o.err}};
const dl=(content,extra)=>({choices:[{delta:Object.assign(content!=null?{content}:{},extra||{})}]});
const sessions={};
const prevNP=ctx.Capacitor.nativePromise;
ctx.Capacitor.nativePromise=async(pl,m,o)=>{
  if(pl==='Stream'){
    calls.push({pl,m,o});
    if(NOSTREAM)return{};
    if(m==='open'){const sc=STREAMS.shift();if(!sc)throw err('keine stream','NET');if(sc.net)throw err(sc.net,'NET');if(sc.status!==200)return{status:sc.status,body:sc.body||''};const id='s'+(++SCOUNT);sessions[id]={steps:sc.steps.slice(),err:sc.err,n:0};return{status:200,id}}
    if(m==='poll'){const ss=sessions[o.id];if(!ss)throw err('no session','NO_SESSION');const st=ss.steps.shift();if(!st)return{lines:[],done:true,err:''};
      if(st.delay)await sleep(st.delay);await sleep(8);
      ss.n++;EV.push(st.done?'lastpoll':'poll');if(ONPOLL)ONPOLL(ss.n,st);
      if(ss.err&&ss.steps.length===1){ss.steps=[];return{lines:[],done:true,err:ss.err}}   // cut off before [DONE]
      return{lines:st.lines,done:!!st.done,err:''}}
    if(m==='close'){EV.push('close');return{}}
  }
  if(pl==='Voice'&&m==='play')EV.push('play');
  if(pl==='Voice'&&m==='stopSpeak')EV.push('stopSpeak');
  return prevNP(pl,m,o);
};

vm.createContext(ctx);
for(const f of ['version','prompts','core','status','providers','chat','settings','attach','keys','helpers','phone','tools','termux','workspace','files','notes','slash','fast','intents','termuxapi','runner','rules','log','bubble','voice','main'])vm.runInContext(fs.readFileSync('js/'+f+'.js','utf8'),ctx,{filename:f+'.js'});

const ev=c=>vm.runInContext(c,ctx);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const idle=async()=>{for(let i=0;i<400&&(ev('busy')||ev('VC.st')!=='idle');i++)await sleep(5);await sleep(25)};
const all=m=>calls.filter(c=>c.m===m);
const reset=()=>{calls.length=0;n=0;ELCALLS=0;ELFAIL={};PLAYWAIT=null;ANDROID_FAIL=false;LISTEN={text:'aaj ka mausam batao'};STREAMS=[];NOSTREAM=false;EV=[];SNAP=[];ONPOLL=null;ev("VC.ptr=0;VC.note=false;VC.vid='';VQ.s=null;VQ.on=false;for(const k in cool)delete cool[k];H=[];STR.ok=true;S.stream=undefined;S.streamChat=undefined;S.ptr={}")};
const typed=async t=>{const i=ev("$('#in')");i.value=t;ev("$('#f')").dispatchEvent({type:'submit'});await sleep(5);await idle()};
const lastAI=()=>ev('H.filter(x=>x.role==="assistant"&&!x.info).slice(-1)[0]')||{};
const chatLive=()=>{const e=ctxChat.children.find(x=>x.id==='stlive');return e?e.textContent:null};

(async()=>{
  ev("S.keys.groq='g1';S.prov='groq';S.vc={keys:'k1',voice:'voiceX',model:'mdl',speed:1,say:'mic',engine:'eleven',lang:'hi-IN',on:true}");
  const A1='Pehla vakya bilkul poora hai ji. ',A2='Doosra vakya bhi kaafi lamba likha hua hai yahan. ',A3='Teesra aakhri vakya.';

  // ---------- 1) transport: same message back, request is a stream ----------
  reset();
  STREAMS=[sse([dl(A1),dl(A2),dl(A3)])];
  await typed('hello');
  const op=all('open');
  ok(op.length===1&&op[0].o.url&&/Bearer g1/.test(op[0].o.headers.Authorization)&&JSON.parse(op[0].o.body).stream===true,'Groq request goes out as a stream (stream:true, Bearer key in header)');
  ok(lastAI().content===(A1+A2+A3).trim(),'streamed text = normal answer ('+JSON.stringify(lastAI().content)+')');
  ok(op.length===1&&all('poll').length>=3,'tokens polled in pieces');

  // ---------- 2) chat shows the growing text, the normal render takes over at the end ----------
  reset();
  STREAMS=[sse([dl('Ek '),dl('do '),dl('teen '),dl('chaar.')],{delay:20})];
  ONPOLL=k=>{SNAP.push(chatLive())};
  await typed('count');
  ok(SNAP.some(t=>t&&t.indexOf('Ek do')===0),'live text appears while streaming ('+JSON.stringify(SNAP)+')');
  ok(SNAP.some(t=>t&&/teen/.test(t)),'live text keeps growing');
  ok(chatLive()===null,'live element is gone after the turn');
  ok(lastAI().content==='Ek do teen chaar.','final message stored normally');
  // settings off: chat live text only
  reset();ev("S.streamChat=false");
  STREAMS=[sse([dl('Bas '),dl('itna.')],{delay:10})];
  ONPOLL=k=>{SNAP.push(chatLive())};
  await typed('x');
  ok(SNAP.every(t=>t===null)&&lastAI().content==='Bas itna.'&&all('open').length===1,'"Chat live text" off: still streams, but nothing live in the chat');
  // widget json never shown raw
  reset();
  STREAMS=[sse([dl('Dekho:\n```ui\n{"type":'),dl('"card"'),dl('}\n```')],{delay:10})];
  ONPOLL=k=>{SNAP.push(chatLive())};
  await typed('dikhao card');
  ok(SNAP.filter(Boolean).every(t=>t.indexOf('"type"')<0)&&SNAP.some(t=>t&&/widget ban raha/.test(t)),'raw ```ui JSON is not shown while it streams');

  // ---------- 3) tool calls assembled from deltas ----------
  reset();
  STREAMS=[
    sse([dl('Volume badha raha hu. '),{choices:[{delta:{tool_calls:[{index:0,id:'call_a',type:'function',function:{name:'set_volume',arguments:''}}]}}]},{choices:[{delta:{tool_calls:[{index:0,function:{arguments:'{"stre'}}]}}]},{choices:[{delta:{tool_calls:[{index:0,function:{arguments:'am":"media","level":30}'}}]}}]},{choices:[{delta:{},finish_reason:'tool_calls'}]}]),
    sse([dl('Volume 30 kar diya.')])];
  await typed('volume 30 karo');
  const vol=calls.find(c=>c.pl==='PhoneControl'&&c.m==='volume');
  ok(vol&&vol.o.level===30&&vol.o.stream==='media','tool arguments from 3 chunks parsed and the tool ran: '+JSON.stringify(vol&&vol.o));
  ok(all('open').length===2&&lastAI().content==='Volume 30 kar diya.','second round streamed, final answer is the second round text only');
  const msgs2=JSON.parse(all('open')[1].o.body).messages;
  const am=msgs2.filter(x=>x.role==='assistant'&&x.tool_calls)[0];
  ok(am&&am.tool_calls[0].id==='call_a'&&am.tool_calls[0].function.name==='set_volume','assistant tool_calls message sent back with the real id');
  ok(chatLive()===null,'no live text left after tool turn');

  // ---------- 4) fallback ----------
  reset();NOSTREAM=true;
  script=[{msg:'Normal fetch jawab.'}];
  await typed('hi');
  ok(lastAI().content==='Normal fetch jawab.'&&ev('STR.ok')===false,'no native Stream plugin -> normal fetch, flag set');
  const o1=all('open').length;
  n=0;script=[{msg:'Phir fetch.'}];
  await typed('hi2');
  ok(all('open').length===o1&&lastAI().content==='Phir fetch.','plugin is not probed again after it was found missing');
  reset();ev("S.stream=false");
  script=[{msg:'Switch off jawab.'}];
  await typed('hi');
  ok(all('open').length===0&&lastAI().content==='Switch off jawab.','Settings Streaming off -> normal fetch, no stream call');
  reset();ev("S.prov='cerebras';S.keys.cerebras='c1'");
  script=[{msg:'Cerebras fetch.'}];
  await typed('hi');
  ok(all('open').length===0&&lastAI().content==='Cerebras fetch.','provider outside DeepSeek/Groq/NVIDIA never streams');
  ev("S.prov='groq'");

  // ---------- 5) errors ----------
  reset();ev("S.keys.groq='g1,g2'");
  STREAMS=[{status:429,body:'{"error":"rate limit"}'},sse([dl('Doosri key se.')])];
  await typed('hi');
  ok(all('open').length===2&&/Bearer g1/.test(all('open')[0].o.headers.Authorization)&&/Bearer g2/.test(all('open')[1].o.headers.Authorization),'429 -> next key');
  ok(lastAI().content==='Doosri key se.','answer from the second key');
  reset();ev("S.keys.groq='g1,g2'");
  STREAMS=[{net:'Unable to resolve host'},sse([dl('Net wapas aaya.')])];
  await typed('hi');
  ok(lastAI().content==='Net wapas aaya.'&&ev('STR.ok')===true,'network error on open -> next key, streaming stays on');
  reset();ev("S.keys.groq='g1,g2'");
  STREAMS=[sse([dl('Aadha jawab ')],{err:'timeout'}),sse([dl('Poora jawab dobara.')])];
  await typed('hi');
  ok(lastAI().content==='Poora jawab dobara.','stream cut off before the end -> retried, no half answer kept ('+JSON.stringify(lastAI().content)+')');
  ev("S.keys.groq='g1'");
  reset();ev("S.keys.groq='g1'");
  STREAMS=[{status:400,body:'{"error":"tools not supported by this function"}'},sse([dl('Bina tools ke jawab.')])];
  await typed('hi');
  ok(lastAI().content==='Bina tools ke jawab.'&&JSON.parse(all('open')[1].o.body).tools===undefined,'HTTP 400 about tools -> retried without tools (as before)');

  // ---------- 6) Stop ----------
  reset();
  STREAMS=[sse([dl('Likh '),dl('raha '),dl('hu '),dl('abhi '),dl('bhi.')],{delay:40})];
  ONPOLL=k=>{if(k===2)ev('stopTurn()')};
  await typed('lamba jawab');await sleep(300);
  ok(EV.indexOf('close')>=0&&ev('H.some(x=>/Stop dabaya/.test(x.content||""))'),'Stop closes the stream and ends the turn ('+JSON.stringify(EV)+')');
  ok(chatLive()===null&&!ev('busy'),'no live text after Stop, even if a late poll still returns text');
  ok(all('ttsFetch').length===0,'nothing spoken after Stop');

  // same with a real AbortController (the app has one): Stop aborts the signal, the stream is closed
  reset();ctx.AbortController=AbortController;
  STREAMS=[sse([dl('Likh '),dl('raha '),dl('hu '),dl('abhi '),dl('bhi.')],{delay:40})];
  ONPOLL=k=>{if(k===2)ev('stopTurn()')};
  await typed('lamba jawab 2');await sleep(300);
  ok(EV.indexOf('close')>=0&&chatLive()===null&&!ev('busy'),'Stop with AbortController: stream closed, no live text ('+EV.join(',')+')');
  delete ctx.AbortController;

  // ---------- 7) voice: speaks while the stream is still running ----------
  reset();
  STREAMS=[sse([dl(A1),dl(A2),dl(A3)],{delay:30,lastDelay:80})];
  await ev('vcMic()');await idle();
  const spoken=all('ttsFetch').map(c=>c.o.text);
  ok(spoken.length>=2,'answer spoken in pieces ('+spoken.length+')');
  ok(EV.indexOf('play')>=0&&EV.indexOf('play')<EV.indexOf('lastpoll'),'first piece plays BEFORE the stream has ended ('+EV.join(',')+')');
  ok(spoken.join(' ').replace(/\s+/g,' ').trim()===(A1+A2+A3).replace(/\s+/g,' ').trim(),'every sentence spoken once, in order, nothing twice ('+JSON.stringify(spoken)+')');
  ok(ev('VC.st')==='idle'&&spoken.length===all('play').length,'every piece played, state back to idle');
  ok(spoken[0].length>=25,'first piece not tiny ('+spoken[0].length+' chars)');

  // typed message with say=mic: not spoken even while streaming
  reset();
  STREAMS=[sse([dl(A1),dl(A2)],{delay:10})];
  await typed('likh ke bhejo');
  ok(all('ttsFetch').length===0&&all('speakAndroid').length===0,'typed message with Voice=mic: nothing spoken');
  // say=all: typed message is spoken too
  reset();ev("S.vc.say='all'");
  STREAMS=[sse([dl(A1),dl(A2)],{delay:10})];
  await typed('likh ke bhejo');await idle();
  ok(all('ttsFetch').length>=1,'Voice=all: typed message is spoken while streaming');
  ev("S.vc.say='mic'");

  // code, table and links are not spoken
  reset();
  STREAMS=[sse([dl('Ye lo command chalao abhi. '),dl('\n```bash\nls -la\n'),dl('```\nTable:\n| a | b |\n|---|---|\n| 1 | 2 |\n'),dl('Bas itna hi karna hai tumhe ab.')],{delay:15})];
  await ev('vcMic()');await idle();
  const sp2=all('ttsFetch').map(c=>c.o.text).join(' ');
  ok(/command chalao/.test(sp2)&&/Bas itna hi/.test(sp2)&&!/ls -la|\|/.test(sp2),'code block and table rows skipped in streaming speech ('+JSON.stringify(sp2)+')');

  // tool turn: narration spoken, final answer spoken once
  reset();
  STREAMS=[
    sse([dl('Main volume badhata hu abhi. '),{choices:[{delta:{tool_calls:[{index:0,id:'c1',type:'function',function:{name:'set_volume',arguments:'{"level":40}'}}]}}]}]),
    sse([dl('Volume ab chalis percent par hai ji.')])];
  await ev('vcMic()');await idle();
  const sp3=all('ttsFetch').map(c=>c.o.text);
  ok(sp3.length===2&&/volume badhata/.test(sp3[0])&&/chalis percent/.test(sp3[1]),'narration + final answer each spoken once ('+JSON.stringify(sp3)+')');

  // user cuts the speech in the middle: it does not start again at turn end
  reset();
  STREAMS=[sse([dl(A1),dl(A2),dl(A3)],{delay:40,lastDelay:60})];
  ONPOLL=k=>{if(k===2)ev('vcStop()')};
  await ev('vcMic()');await idle();
  const n1=all('ttsFetch').length;
  ok(n1>=1&&n1<=2,'speech cut by the user stays cut ('+n1+' pieces requested)');
  ok(all('speakAndroid').length===0&&all('ttsFetch').length===n1&&ev('VC.st')==='idle','no new speech after the cut, not even the rest of the stream or at turn end');

  // non-streaming provider: old behaviour, whole answer spoken at the end
  reset();ev("S.prov='cerebras'");
  script=[{msg:'Cerebras ka jawab. Do vakya hain.'}];
  await ev('vcMic()');await idle();
  ok(all('ttsFetch').length===1&&all('ttsFetch')[0].o.text==='Cerebras ka jawab. Do vakya hain.','non-stream provider: whole answer spoken after the turn (as in v1)');
  ev("S.prov='groq'");

  // ElevenLabs fails -> Android voice, once, no crash
  reset();ELFAIL={k1:500};
  STREAMS=[sse([dl(A1),dl(A2)],{delay:10})];
  await ev('vcMic()');await idle();
  ok(all('speakAndroid').length>=1&&all('speakAndroid').length<=2,'ElevenLabs failed -> Android voice speaks ('+all('speakAndroid').length+')');

  // ---------- 8) sentence cutter ----------
  const cut=(t,f,m)=>ev('vqCut('+JSON.stringify(t)+','+(f||0)+','+(m===undefined?25:m)+')');
  ok(cut('Chhota vakya. ')===-1,'under 25 chars: wait for more');
  ok(cut('Ye ek poora vakya hai ji. Aur ye adhura')===25,'cut after the last finished sentence only');
  ok(cut('Rs. 3.5 lakh ka kharcha hua tha abhi')===-1,'decimal and abbreviation without a following sentence: not cut');
  ok(cut('Pehle ye likhna hai yaar:\n```js\nconst a=1;\n')===26,'open code block: cut stops before the fence');
  ok(cut('Pehle ye likhna hai yaar:\n| a | b |\n')===26,'table row at the end is held back');
  ok(cut('Hindi me vakya bhi poora ho sakta hai। Ab agla')>0,'danda ends a sentence');

  console.log('\n'+pass+' pass, '+fail+' fail');process.exit(fail?1:0);
})().catch(e=>{console.log('SIM ERROR',e);process.exit(2)});
