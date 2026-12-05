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
let LL={ready:true,loaded:false,gen:[],q:[],gpuFail:false,err:null,fail:null,id:0,stops:0,dl:{state:'idle',done:0,total:0,err:''},dlCalls:[]},LSESS={};
const prevNP2=ctx.Capacitor.nativePromise;
ctx.Capacitor.nativePromise=async(pl,m,o)=>{
  if(pl==='LocalLlm'){
    calls.push({pl,m,o});
    if(m==='status')return{ready:LL.ready,bytes:3654000000,name:'gemma',downloading:LL.dl.state==='run',loaded:LL.loaded,backend:'cpu',dl:LL.dl};
    if(m==='generate'){if(LL.fail)throw err(LL.fail,'X');if(LL.gpuFail&&o.gpu)throw err('gpu init fail','GPU');const id='g'+(++LL.id);LSESS[id]={chunks:(LL.q.length?LL.q.shift():LL.gen).slice(),err:LL.err};return{id}}
    if(m==='poll'){const s=LSESS[o.id];await sleep(5);const c=s.chunks.shift();if(c===undefined)return{text:'',done:true,err:s.err||undefined};return{text:c,done:false}}
    if(m==='stop'){LL.stops++;return{}}
    if(m==='download'){LL.dlCalls.push(o);LL.dl={state:'run',done:100,total:1000,err:''};return{started:true}}
    return{}
  }
  return prevNP2(pl,m,o);
};
const resetL=()=>{calls.length=0;n=0;STREAMS=[];EV=[];LL.gen=[];LL.q=[];LL.gpuFail=false;LL.err=null;LL.fail=null;LL.stops=0;LL.ready=true;ev("for(const k in cool)delete cool[k]")};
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
  ok(g[0].o.system&&g[0].o.system.length<7000&&g[0].o.system!==ev('S.system'),'short local system prompt, not the big DEF_SYS');
  ok(g[0].o.gpu===true,'GPU by default (L2: Najeef 5 Dec 2026)');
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
  ok(ev("provName('local')")==='Gemma local (offline)','provider name');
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

  // ---------- L2: tools ----------
  const done=()=>{};
  ev("S.prov='local';S.stream=false;S.local={gpu:true,mobile:false,tools:true}");
  // 10) tool call -> executed by the app's execTool, result goes back, model gives the final line
  resetL();LL.q=[['TOOL {"name":"open_app",','"args":{"name":"WhatsApp"}}'],['WhatsApp khul gaya.']];
  const snapT=[];const pp=ctx.Capacitor.nativePromise;ctx.Capacitor.nativePromise=async(pl,m,o)=>{const r=await pp(pl,m,o);if(pl==='LocalLlm'&&m==='poll')snapT.push(chatLive());return r};
  await typed('whatsapp kholo');
  ctx.Capacitor.nativePromise=pp;
  const g2=calls.filter(c=>c.m==='generate');
  ok(g2.length===2,'tool turn = 2 generate calls ('+g2.length+')');
  ok(calls.some(c=>c.pl==='PhoneControl'||c.m==='openApp'),'open_app ran through execTool (native openApp called)');
  ok(lastAI().content==='WhatsApp khul gaya.'&&lastAI().by==='Gemma (local)','final line from the second generate');
  ok(!snapT.some(t=>t&&/TOOL/.test(t)),'TOOL line is never shown as live chat text');
  ok((lastAI().steps||[]).some(x=>/Local Gemma ne tool chuna: open_app/.test(String(x))&&/WhatsApp/.test(String(x))),'chosen tool + args shown in steps (for spotting wrong values)');
  const m2=JSON.parse(g2[1].o.messages);
  ok(m2[m2.length-1].role==='user'&&/^\[app\] Tool result/.test(m2[m2.length-1].content)&&m2[m2.length-2].role==='assistant'&&/^TOOL/.test(m2[m2.length-2].content),'second generate gets the TOOL line + the result as history');
  ok(/open_app/.test(g2[0].o.system)&&/send_sms/.test(g2[0].o.system)&&/alarm_set/.test(g2[0].o.system)&&g2[0].o.temperature<0.5,'tool system prompt lists the 4 tools and intent names, low temperature');
  // 11) bad tool name twice (nothing ran) -> cloud fallback
  resetL();LL.q=[['TOOL {"name":"hack","args":{}}'],['TOOL {"name":"hack"}']];script=[{msg:'cloud 4'}];
  await typed('kuch karo');
  ok(lastAI().content==='cloud 4'&&calls.filter(c=>c.m==='generate').length===2,'two bad tool calls with nothing run: falls back to cloud');
  // 12) bad then good
  resetL();LL.q=[['TOOL {"name":"nope"}'],['TOOL {"name":"open_app","args":{"name":"Camera"}}'],['Camera khul gaya']];
  await typed('camera');
  ok(lastAI().content==='Camera khul gaya'&&calls.filter(c=>c.m==='generate').length===3,'one bad call is retried with an error hint, then the tool runs');
  const m3=JSON.parse(calls.filter(c=>c.m==='generate')[1].o.messages);
  ok(/Tool call galat tha/.test(m3[m3.length-1].content),'retry hint names the problem');
  // 13) schema checks
  const P=t=>ev("llParseTool("+JSON.stringify(t)+")");
  ok(P('TOOL {"name":"open_intent","args":{"name":"nonsense"}}').err,'unknown intent name rejected');
  ok(!P('TOOL {"name":"open_intent","args":{"name":"alarm_set","params":{"hour":6,"minutes":30}}}').err,'valid open_intent accepted');
  ok(P('TOOL {"name":"send_sms","args":{"contact":"Amma"}}').err,'send_sms without text rejected');
  ok(P('TOOL {"name":"call","args":{}}').err,'call without contact rejected');
  ok(P('TOOL {"name":"screen_click","args":{"id":1}}').err,'tools outside the 4 are rejected');
  const pj=P('TOOL {"name":"send_sms","args":{"contact":"Amma","text":"ghar } aa {jao"}} dhanyavad {x}');
  ok(!pj.err&&pj.args.text==='ghar } aa {jao','braces inside strings and trailing text do not break parsing');
  ok(P('TOOL {"name":"send_sms","args":{"contact":"9800409085","text":"message"}}').err&&!P('TOOL {"name":"send_sms","args":{"contact":"Amma","text":"message mil gaya, aa raha hu"}}').err,'placeholder SMS text ("message") rejected, real text with that word accepted');
  const sysT=ev('llToolsSys()');
  ok(/wifi_settings/.test(sysT)&&/web_search/.test(sysT)&&/Before you say no tool fits/.test(sysT)&&/never invent/.test(sysT),'tool prompt has intent examples (wifi, search) and the check-the-list rule');
  // 14) very short plain answer is not lost while the first characters are held back
  resetL();LL.gen=['Hi'];
  await typed('hello');
  ok(lastAI().content==='Hi','2-character answer survives the hold-back');
  // 15) GPU fails -> one retry on CPU
  resetL();LL.gpuFail=true;LL.gen=['CPU se jawab'];
  await typed('gpu test');
  const gg=calls.filter(c=>c.m==='generate');
  ok(lastAI().content==='CPU se jawab'&&gg.length===2&&gg[0].o.gpu===true&&gg[1].o.gpu===false,'GPU start fails: one retry on CPU answers');
  // 16) tools Off: chat only, short chat prompt, TOOL text is plain text
  resetL();ev("S.local.tools=false");LL.gen=['TOOL {"name":"open_app"}'];
  await typed('x');
  const g16=calls.filter(c=>c.m==='generate');
  ok(g16.length===1&&g16[0].o.system===ev('LL_SYS')&&!calls.some(c=>c.m==='openApp'),'tools Off: chat prompt, nothing executed');
  ev("S.local.tools=true");
  // 17) settings: tools switch saved
  ev("llBind()");els['#ll_tools']=els['#ll_tools']||mk('#ll_tools');els['#ll_tools'].value='off';ev("llRead()");
  ok(ev("S.local.tools")===false,'Tools switch saved (off)');
  els['#ll_tools'].value='on';ev("llRead()");
  ok(ev("S.local.tools")===true&&/ll_tools/.test(ev("llSettingsHtml()")),'Tools switch saved (on) and rendered');
  ok(ev("llCfg().gpu")===true&&ev("(S.local=undefined,llCfg().gpu&&llCfg().tools)")===true,'defaults: GPU on, tools on');
  console.log(pass+' pass, '+fail+' fail');process.exit(fail?1:0);
})().catch(e=>{console.log('SIM ERROR',e);process.exit(1)});
