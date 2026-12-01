// 1.56000.0 voice V3 barge-in. Run: cd chaman-nap/www && node ../tests/sim-barge.js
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
let PLAYC=0,PLAYBLOCK=0,STOPRES=null,BARGEHIT=false,BARGE_ERR=null,LSEQ=[],STREAMS=[],SCOUNT=0,NOSTREAM=false,EV=[],SNAP=[],ONPOLL=null;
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
  if(pl==='Voice'){
    if(m==='play'){calls.push({pl,m,o});EV.push('play');PLAYC++;if(PLAYBLOCK&&PLAYC>=PLAYBLOCK){await new Promise(r=>{STOPRES=r});return{stopped:true}}return{done:true}}
    if(m==='stopSpeak'){EV.push('stopSpeak');if(STOPRES){const f=STOPRES;STOPRES=null;f()}}
    if(m==='bargeStart'){calls.push({pl,m,o});EV.push('bargeStart');if(BARGE_ERR)throw err(BARGE_ERR,'BARGE');return{ok:true,aec:true,ns:true}}
    if(m==='bargePoll'){calls.push({pl,m,o});return{on:true,hit:BARGEHIT,level:0,env:0}}
    if(m==='bargeStop'){calls.push({pl,m,o});EV.push('bargeStop');return{}}
    if(m==='listen'&&LSEQ.length){calls.push({pl,m,o});EV.push('listen');return LSEQ.shift()}
  }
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
  ev("S.keys.groq='g1';S.prov='groq';S.vc={keys:'k1',voice:'voiceX',model:'mdl',speed:1,say:'mic',engine:'eleven',lang:'hi-IN',on:true,barge:'normal'}");
  const A1='Pehla vakya bilkul poora hai ji. ',A2='Doosra vakya bhi kaafi lamba likha hua hai yahan. ',A3='Teesra aakhri vakya.';
  const rs=()=>{reset();PLAYC=0;PLAYBLOCK=0;STOPRES=null;BARGEHIT=false;BARGE_ERR=null;LSEQ=[];ev("VB.warned=false;VC.said=[];VC.barged=false;VC.barging=false;VC.noBarge=false;if(VC.live)vcLiveStop();S.vc.barge='normal'")};
  const waitFor=async(f,ms)=>{for(let i=0;i<(ms||600)/10;i++){if(f())return true;await sleep(10)}return f()};

  // ---------- 1) monitor runs only while Chaman speaks ----------
  rs();
  await ev("vcSpeak('Ye ek test vakya hai jo bola jayega.')");await idle();
  const bs=all('bargeStart');
  ok(bs.length===1&&bs[0].o.sens===2,'barge monitor starts when speech starts, sens 2 (normal)');
  ok(EV.indexOf('bargeStop')>EV.indexOf('bargeStart'),'and stops when the speech is over ('+EV.join(',')+')');
  rs();ev("S.vc.barge='high'");await ev("vcSpeak('Ye ek test vakya hai jo bola jayega.')");await idle();
  ok(all('bargeStart')[0].o.sens===3,'high sensitivity = 3');
  rs();ev("S.vc.barge='low'");await ev("vcSpeak('Ye ek test vakya hai jo bola jayega.')");await idle();
  ok(all('bargeStart')[0].o.sens===1,'low sensitivity = 1');
  rs();ev("S.vc.barge='off'");await ev("vcSpeak('Ye ek test vakya hai jo bola jayega.')");await idle();
  ok(all('bargeStart').length===0&&all('bargePoll').length===0,'Off: the mic is never opened');
  rs();ev("VC.noBarge=true");await ev("vcSpeak('Ye ek test vakya hai jo bola jayega.')");await idle();
  ok(all('bargeStart').length===0,'Settings voice test does not use barge-in');
  rs();LSEQ=[{text:'hello'}];STREAMS=[sse([dl(A1)])];
  await ev('vcMic()');await idle();
  ok(all('bargeStart').length===1&&all('listen').length===1,'a listen after speech: monitor is closed before the recognizer needs the mic');
  ok(EV.indexOf('bargeStop')<EV.length&&EV.lastIndexOf('bargeStop')>EV.indexOf('bargeStart'),'monitor stop was sent');

  // ---------- 2) he talks over the voice after the turn has finished ----------
  rs();PLAYBLOCK=2;LSEQ=[{text:'hello'},{text:'ruk'}];
  STREAMS=[sse([dl(A1),dl(A2),dl(A3)])];
  await ev('vcMic()');
  await waitFor(()=>EV.filter(e=>e==='play').length>=2&&!ev('busy'),1500);
  const nb=all('ttsFetch').length,np=all('play').length;
  BARGEHIT=true;
  await waitFor(()=>EV.indexOf('stopSpeak')>=0,800);await sleep(150);
  const lastA=ev('H.filter(x=>x.role==="assistant"&&!x.info).slice(-1)[0]');
  ok(EV.indexOf('stopSpeak')>=0&&ev('VC.st')==='idle','barge hit: speech stopped at once');
  ok(lastA&&typeof lastA.barge==='string'&&lastA.barge.indexOf('Pehla vakya bilkul poora hai ji.')>=0&&lastA.barge.indexOf('Teesra')<0,'answer keeps only what was fully spoken ('+JSON.stringify(lastA&&lastA.barge)+')');
  ok(lastA&&lastA.content.indexOf('Teesra aakhri vakya.')>=0,'chat still shows the full text');
  const am=ev('apiMsgs(false)').filter(x=>x.role==='assistant').slice(-1)[0];
  ok(am&&/Pehla vakya bilkul poora hai ji\./.test(am.content)&&/beech me roka gaya/.test(am.content)&&am.content.indexOf('Teesra')<0,'the AI sees only the spoken part + the cut note ('+JSON.stringify(am&&am.content)+')');
  ok(all('play').length===np,'no new piece starts playing after the cut ('+np+' plays before, '+all('play').length+' after)');
  await waitFor(()=>all('listen').length>=2,800);
  ok(all('listen').length===2,'mic opened again after the barge (not live mode)');
  await sleep(100);
  ok(ev('H.filter(x=>x.role==="user").length')===1&&ev('busy')===false,'the stop word "ruk" was not sent as a message');
  ok(EV.indexOf('bargeStop')>=0,'monitor closed');

  // ---------- 3) he talks over it while the answer is still being written ----------
  rs();PLAYBLOCK=1;LSEQ=[{text:'hello'},{text:''}];
  STREAMS=[sse([dl(A1),dl(A2),dl(A3),dl(' Chautha.'),dl(' Paanchva.')],{delay:60,lastDelay:200})];
  ONPOLL=k=>{if(k===3)BARGEHIT=true};
  await ev('vcMic()');
  await waitFor(()=>ev('H.some(x=>x.info&&/Beech me roka gaya/.test(x.content))'),1500);await sleep(250);
  ok(ev('H.some(x=>x.info&&x.content==="Beech me roka gaya.")'),'running turn is stopped with its own note ("Beech me roka gaya.", not "Stop dabaya gaya.")');
  const pb=ev('H.filter(x=>x.role==="assistant"&&x.barge!==undefined).slice(-1)[0]');
  ok(pb&&pb.barge===''&&pb.content==='(kuch bola nahi gaya)','nothing was fully spoken yet: marked as such');
  ok(EV.indexOf('close')>=0,'the stream was closed (no more tokens, no cost)');
  ok(!ev('busy')&&ev('VC.st')==='idle','turn over, state idle');
  ok(ev('H.filter(x=>x.role==="assistant"&&!x.info).slice(-1)[0].barge')==='','voice does not speak the cut answer again at turn end');
  const tt=all('ttsFetch').length;await sleep(200);
  ok(all('ttsFetch').length===tt,'no speech restarts later');

  // ---------- 4) live mode keeps running and listens again at once ----------
  rs();PLAYBLOCK=2;LSEQ=[{text:'hello'},{text:''},{text:''},{text:''}];
  STREAMS=[sse([dl(A1),dl(A2),dl(A3)])];
  ev('vcLiveStart()');
  await waitFor(()=>EV.filter(e=>e==='play').length>=2&&!ev('busy'),2500);
  const l0=all('listen').length,t0=Date.now();
  BARGEHIT=true;
  await waitFor(()=>all('listen').length>l0,1500);
  ok(ev('VC.live')===true,'live mode is still on after a barge-in');
  ok(all('listen').length>l0&&Date.now()-t0<700,'live loop listens again right away ('+(Date.now()-t0)+' ms, no 450 ms wait)');
  ev('vcLiveStop()');BARGEHIT=false;

  // ---------- 5) stop words ----------
  const sw=t=>ev('vcStopWord('+JSON.stringify(t)+')');
  ok(['ruk','Ruko.','ruk jao','bas','bas karo','Bas!','chup','chup raho','stop','thehro','रुको','बस','चुप रहो'].every(sw),'stop words recognised');
  ok(!['bas ek minute mausam batao','ruk ke batao','stopwatch chalao','chup chaap sunao','kal ka mausam'].some(sw),'normal sentences are not stop words');
  rs();LSEQ=[{text:'Ruk!'}];
  await ev('vcMic()');await idle();
  ok(ev('H.filter(x=>x.role==="user").length')===0&&all('open').length===0,'a spoken stop word is not sent to the AI');

  // ---------- 6) errors / settings ----------
  rs();BARGE_ERR='mic nahi khula';
  await ev("vcSpeak('Ye ek test vakya hai jo bola jayega.')");await idle();
  ok(all('play').length===1&&ev('H.filter(x=>x.info&&/Beech me bolna chalu nahi hua/.test(x.content)).length')===1,'monitor cannot start: one note, speech still plays');
  await ev("vcSpeak('Ye doosra test vakya bhi bola jayega.')");await idle();
  ok(ev('H.filter(x=>x.info&&/Beech me bolna chalu nahi hua/.test(x.content)).length')===1&&all('play').length===2,'the note is shown only once');
  rs();
  const e=doc.querySelector('#vc_barge');e.value='high';
  ok(ev('vcForm().barge')==='high','Settings value is read');
  e.value='weird';ok(ev('vcForm().barge')==='normal','unknown value -> normal');
  ok(/id=\\"vc_barge\\"/.test(ev('vcSettingsHtml()'))||/id="vc_barge"/.test(ev('vcSettingsHtml()')),'Settings has the barge-in select');
  ok(ev("VC_DEF.barge")==='normal','default is normal');

  console.log('\n'+pass+' pass, '+fail+' fail');process.exit(fail?1:0);
})().catch(e=>{console.log('SIM ERROR',e);process.exit(2)});
