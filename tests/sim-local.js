// 1.61000.0 L1: local Gemma provider (callLocal, fallback to cloud, Settings screen). Run: cd chaman-nap/www && node ../tests/sim-local.js
// Native LocalLlm plugin (status / download / generate / poll / stop) is mocked.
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
for(const f of ['version','prompts','core','status','providers','chat','settings','attach','keys','helpers','phone','tools','termux','workspace','files','notes','slash','fast','intents','termuxapi','runner','rules','log','bubble','voice','local','main'])vm.runInContext(fs.readFileSync('js/'+f+'.js','utf8'),ctx,{filename:f+'.js'});

const ev=c=>vm.runInContext(c,ctx);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const idle=async()=>{for(let i=0;i<400&&(ev('busy')||ev('VC.st')!=='idle');i++)await sleep(5);await sleep(25)};
const all=m=>calls.filter(c=>c.m===m);
const reset=()=>{calls.length=0;n=0;ELCALLS=0;ELFAIL={};PLAYWAIT=null;ANDROID_FAIL=false;LISTEN={text:'aaj ka mausam batao'};STREAMS=[];NOSTREAM=false;EV=[];SNAP=[];ONPOLL=null;ev("VC.ptr=0;VC.note=false;VC.vid='';VQ.s=null;VQ.on=false;for(const k in cool)delete cool[k];H=[];STR.ok=true;S.stream=undefined;S.streamChat=undefined;S.ptr={}")};
const typed=async t=>{const i=ev("$('#in')");i.value=t;ev("$('#f')").dispatchEvent({type:'submit'});await sleep(5);await idle()};
const lastAI=()=>ev('H.filter(x=>x.role==="assistant"&&!x.info).slice(-1)[0]')||{};
const chatLive=()=>{const e=ctxChat.children.find(x=>x.id==='stlive');return e?e.textContent:null};
let LL={ready:true,loaded:false,gen:[],err:null,fail:null,id:0,stops:0,dl:{state:'idle',done:0,total:0,err:''},dlCalls:[]},LSESS={};
const prevNP2=ctx.Capacitor.nativePromise;
ctx.Capacitor.nativePromise=async(pl,m,o)=>{
  if(pl==='LocalLlm'){
    calls.push({pl,m,o});
    if(m==='status')return{ready:LL.ready,bytes:3654000000,name:'gemma',downloading:LL.dl.state==='run',loaded:LL.loaded,backend:'cpu',dl:LL.dl};
    if(m==='generate'){if(LL.fail)throw err(LL.fail,'X');const id='g'+(++LL.id);LSESS[id]={chunks:LL.gen.slice(),err:LL.err};return{id}}
    if(m==='poll'){const s=LSESS[o.id];await sleep(5);const c=s.chunks.shift();if(c===undefined)return{text:'',done:true,err:s.err||undefined};return{text:c,done:false}}
    if(m==='stop'){LL.stops++;return{}}
    if(m==='download'){LL.dlCalls.push(o);LL.dl={state:'run',done:100,total:1000,err:''};return{started:true}}
    return{}
  }
  return prevNP2(pl,m,o);
};
const resetL=()=>{calls.length=0;n=0;STREAMS=[];EV=[];LL.gen=[];LL.err=null;LL.fail=null;LL.stops=0;LL.ready=true;ev("for(const k in cool)delete cool[k]")};
(async()=>{
  ev("S.keys.groq='g1';S.prov='local';S.stream=true");
  // 1) local answers, streamed text, no cloud call, short system prompt + only chat history
  resetL();LL.gen=['Namaste ','Najeef, ','main Chaman hu.'];
  await typed('tum kaun ho');
  const g=calls.filter(c=>c.m==='generate');
  ok(g.length===1&&calls.filter(c=>c.pl==='Stream').length===0&&n===0,'local selected: one generate call, no cloud call');
  ok(lastAI().content==='Namaste Najeef, main Chaman hu.'&&lastAI().by==='Gemma (local)','answer assembled from the polled pieces, by = Gemma (local)');
  const sent=JSON.parse(g[0].o.messages);
  ok(sent.length&&sent[sent.length-1].role==='user'&&/tum kaun ho/.test(sent[sent.length-1].content)&&sent.every(x=>x.role!=='system'),'history goes in as user/assistant only (last = user message)');
  ok(g[0].o.system&&g[0].o.system.length<800&&g[0].o.system!==ev('S.system'),'short local system prompt, not the big DEF_SYS');
  ok(g[0].o.gpu===false,'CPU by default');
  // 2) live chat text grows while it streams
  resetL();LL.gen=['Ek ','do ','teen.'];
  const snap=[];const prevPoll=ctx.Capacitor.nativePromise;
  ctx.Capacitor.nativePromise=async(pl,m,o)=>{const r=await prevPoll(pl,m,o);if(pl==='LocalLlm'&&m==='poll')snap.push(chatLive());return r};
  await typed('count');
  ctx.Capacitor.nativePromise=prevPoll;
  ok(snap.some(t=>t&&/Ek do/.test(t)),'live text shows while local generates ('+JSON.stringify(snap)+')');
  // 3) model missing -> clear message, falls back to the cloud provider
  ev("S.stream=false");resetL();LL.ready=false;
  ev("S.keys.groq='g1'");script=[{msg:'cloud jawab'}];
  await typed('hi');
  ok(lastAI().content==='cloud jawab'&&calls.filter(c=>c.m==='generate').length===0,'no model: cloud provider answers (fallback), generate not called');
  // 4) generate fails -> cloud fallback
  resetL();LL.fail='engine start nahi hua';script=[{msg:'cloud 2'}];
  await typed('hi2');
  ok(lastAI().content==='cloud 2','local error: falls back to the next provider');
  // 5) error after some text keeps the text (not thrown away)
  resetL();LL.gen=['aadha '];LL.err='cut';
  await typed('hi3');
  ok(lastAI().content==='aadha','error after partial text: the text so far is kept');
  // 6) error with no text -> fallback
  resetL();LL.gen=[];LL.err='boom';script=[{msg:'cloud 3'}];
  await typed('hi4');
  ok(lastAI().content==='cloud 3','error and no text: falls back');
  // 7) local is never in the auto order
  ev("S.prov='auto'");resetL();
  ok(ev("provOrder().every(p=>p.id!=='local')"),'auto order has no local provider');
  ok(ev("provName('local')")==='Gemma local (sirf chat)','provider name');
  // 8) /rule needs tools: local is skipped
  ev("S.prov='local'");resetL();LL.gen=['x'];
  ok(ev("provOrder()[0].id")==='local'&&ev("provOrder().length")>1,'selected local goes first, cloud providers follow');
  // 9) settings html + save
  const h=ev("llSettingsHtml()");
  ok(/ll_dl/.test(h)&&/ll_gpu/.test(h)&&/Local Gemma/.test(h),'settings section renders');
  ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(h),'no emoji in the settings section');
  ev("llBind()");
  els['#ll_gpu'].value='gpu';els['#ll_mob'].value='on';ev("llRead()");
  ok(ev("S.local.gpu")===true&&ev("S.local.mobile")===true,'GPU / mobile-data choices saved');
  await sleep(30);
  ok(/Model taiyar/.test(els['#ll_st'].textContent||''),'status line shows ready ('+els['#ll_st'].textContent+')');
  LL.ready=false;calls.length=0;els['#ll_dl'].onclick&&els['#ll_dl'].onclick();await sleep(20);
  ok(calls.some(c=>c.m==='download'&&c.o.allowMobile===true),'Download button calls the plugin (allowMobile from the choice)');
  console.log(pass+' pass, '+fail+' fail');process.exit(fail?1:0);
})().catch(e=>{console.log('SIM ERROR',e);process.exit(1)});
