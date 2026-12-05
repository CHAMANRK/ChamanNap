// step26: a turn started from the floating panel must not pull Chaman to the front or show the "Done. Tap to open" pill
const finOpt=o=>(typeof bubQuiet==='function'&&bubQuiet())?Object.assign({},o,{open:false,quiet:true}):o;
async function runWithTools(p){
  const r=await runLoop(p);
  if(r){
    lnEnd();
    if(r.steps&&r.steps.length&&PILL_ERR){r.steps.push('Status line nahi dikhi: '+PILL_ERR);PILL_ERR=''}
    if(r.steps&&r.steps.length&&LEFT_APP&&!finOpt({}).quiet)NS('finish').catch(()=>{});else NS('finish',finOpt({open:false})).catch(()=>{});
  }
  return r;
}
// 1.37002.0: step limit 30 (was 20). At the limit the AI gets one last call with no tools to say what was done and what it found.
const LOOP_MAX=30;
const LIMIT_ASK='[app] Tool steps ki limit ho gayi. Ab koi tool mat chalao. 3-4 chhoti lines me bata: ab tak kya kiya, kya mila (jaise count ya jo bhi Najeef ne pucha), aur kaam kahan tak hua ya kya baaki hai. Sirf wahi likho jo tumne asli me dekha ya app ne bataya, andaza mat lagao.';
async function runLoop(p){
  const tn=TURN||{stop:false},msgs=apiMsgs(false),steps=[],by=p.name.replace(' (optional)',''),used={run:0,write:false,mem:false};
  tn.steps=steps;
  const stopped=()=>({content:'Stop dabaya gaya.',by,steps});
  const mem=await wsLoadMem();if(mem)msgs[0].content+=mem;
  const rb=rulesBlock();if(rb)msgs[0].content+=rb;
  const uh=typeof uiHint==='function'?uiHint():'';if(uh)msgs[0].content+=uh;
  const cb=typeof crBlock==='function'?crBlock():'';if(cb)msgs[0].content+=cb;
  const ab=typeof cnBlock==='function'?cnBlock():'';if(ab)msgs[0].content+=ab;
  const guard={n:0};
  let tools=typeof uiTools==='function'?uiTools():TOOLS;
  if(typeof tcWhyTools==='function')tools=tcWhyTools(tools);
  FILE_TURN={w:'',p:{}};SCR_STOP=false;LEFT_APP=false;PILL_ERR='';NS('reset').catch(()=>{});
  const fin=async c=>{if(used.ui&&c==='(khaali jawab)')c='';if(tools){await autoMem(p,msgs,used,c,steps);if(typeof autoPresent==='function')await autoPresent()}return{content:c,by,steps,uiOnly:!c&&used.ui}};
  const finChk=async c=>{
    if(fakeOut(c)){
      if(!guard.n){guard.n=1;lnSet('Jawab dobara pooch raha hu','wait');msgs.push({role:'assistant',content:c},{role:'user',content:FAKE_MSG});logAdd('guard','AI ne khud tool-output jaisa likha, ek baar dobara pucha');return null}
      c=FAKE_WARN+c;
    }
    return await fin(c);
  };
  const limitEnd=async()=>{
    const fixed='Tool steps ki limit ('+LOOP_MAX+') ho gayi, kaam adhura ho sakta hai.';
    if(tn.stop)return stopped();
    try{
      lnSet(by+' se aakhri report ka wait','wait');
      msgs.push({role:'user',content:LIMIT_ASK});
      const o=await callOpenAI(p,msgs,undefined,tools,'none');
      const c=String(o&&typeof o==='object'?(o.content||''):(o||'')).trim();
      if(tn.stop)return stopped();
      if(c)return await fin(c+'\n\n('+fixed+')');
    }catch(e){if(tn.stop)return stopped()}
    return await fin(fixed);
  };
  for(let n=0;n<LOOP_MAX;n++){
    if(tn.stop)return stopped();
    let out;
    lnSet(by+' se jawab ka wait','wait');LN.th='';
    try{out=await callOpenAI(p,msgs,undefined,tools)}
    catch(e){if(e.noTools&&tools){tools=null;n--;continue}throw e}
    if(tn.stop)return stopped();
    if(out===null)return null;
    if(typeof out==='string'){const r=await finChk(out.trim());if(r)return r;continue}
    const tc=out.tool_calls||[];
    if(!tc.length){const r=await finChk((out.content||'').trim()||'(khaali jawab)');if(r)return r;continue}
    msgs.push(Object.assign({role:'assistant',content:out.content||'',tool_calls:tc},p.think&&out.reasoning_content?{reasoning_content:out.reasoning_content}:{}));
    if(typeof tcSay==='function'){if(p.think)tcThink(steps,out.reasoning_content);tcSay(steps,out.content)}   // 1.60000.0: the AI's text between tool calls stays as a step
    for(const c of tc){
      let args={};try{args=JSON.parse(c.function.arguments||'{}')}catch(e){}
      const nm=c.function.name;
      if(nm==='termux_run')used.run++;else if(nm==='termux_write_file'||nm==='file_write'||nm==='edit_file')used.write=true;else if(nm==='memory_save')used.mem=true;else if(nm==='ui_render')used.ui=true;
      if(tn.stop)return stopped();
      tn.tool=nm;
      msgs.push({role:'tool',tool_call_id:c.id,content:await execTool(nm,args,steps)});
      tn.tool='';
    }
    if(tn.stop)return stopped();
    if(SCR_STOP)return{content:'Stop dabaya gaya, kaam rok diya.',by,steps};
  }
  return await limitEnd();
}
async function ask(){
  const tn=TURN||{stop:false},lm=H[H.length-1];
  if(lm&&lm.imgs&&lm.imgs.length){
    const vp=P.find(p=>p.id===S.vision.provider)||P.find(p=>p.id==='nvidia');
    let t;
    lnSet('Photo dekh raha hu: '+vp.name,'wait');
    const vmod=vp.think&&!/^deepseek/i.test(S.vision.model||'')?vp.model:S.vision.model;
    try{t=await callOpenAI(vp,apiMsgs(true),vmod)}catch(e){if(tn.stop)throw e;throw new Error('Vision ('+vp.name+') fail: '+e.message)}
    if(!t)throw new Error('Vision ke liye '+vp.name+' ki key Settings me daalo.');
    return{content:t.trim(),by:vp.name+' - vision'};
  }
  const errs=[],ord=provOrder();
  for(let i=0;i<ord.length;i++){
    const p=ord[i];
    if(tn.stop)throw new Error('stop');
    try{
      if(p.g===2){if(tn.rule)continue;const r=await callLocalAsk(p);if(r&&r.content)return r;continue}
      if(p.g){if(tn.rule)continue;const t=await callChaman(apiMsgs(false));if(t)return{content:t.trim(),by:p.name};continue}
      const r=await runWithTools(p);if(r)return r;
    }catch(e){
      if(tn.stop)throw e;
      errs.push(p.name+': '+e.message);
      const nx=ord[i+1];
      if(nx)lnSet(p.name.replace(' (optional)','')+' fail ('+lnWhy(e)+'), '+nx.name.replace(' (optional)','')+' try kar raha hu','wait');
    }
  }
  throw new Error(errs.length?'Saare providers fail:\n'+errs.join('\n'):tn.rule?'/rule ke liye tools wala provider chahiye (DeepSeek, Groq, Cerebras, OpenRouter, NVIDIA ya Mistral). Chaman model sirf chat karta hai.':'Koi provider set nahi hai. Settings me key daalo.');
}
function setProv(v){
  v=(v||'').toLowerCase();const ids=['auto'].concat(P.map(p=>p.id));
  const nm=id=>{const p=P.find(x=>x.id===id);return p&&p.cu?p.name:id},names=ids.map(nm);   // custom providers are picked by their name
  const say=c=>H.push({role:'assistant',content:c,by:'App',info:1});
  if(!v)say('Abhi provider: '+provName(S.prov)+'\nOptions: '+names.join(', ')+'\nBadalne ke liye: /provider groq');
  else{
    const id=ids.find(x=>x===v||nm(x).toLowerCase()===v)||ids.find(x=>x.startsWith(v)||nm(x).toLowerCase().startsWith(v));
    if(!id)say('"'+v+'" provider nahi mila. Options: '+names.join(', '));
    else{S.prov=id;sv('nap_s',S);syncProv();say('Provider ab: '+provName(id))}
  }
  persist();render();
}
// ---------- Stop: the Send button turns into Stop while a turn runs ----------
// Each turn has TURN={stop,ac,steps,tool}. Stop aborts the running AI request, tells the phone side to stop (screen tasks, face check) and
// ends the turn in the UI at once. A tool that was already running (e.g. a Termux command) is not killed: it finishes in the background,
// but nothing new starts, and the next message waits up to 4 s for it.
const SEND_SVG=($('#send')||{}).innerHTML||'';
const STOP_SVG='<svg class="ib" style="width:20px;height:20px" viewBox="0 0 24 24"><rect x="6.5" y="6.5" width="11" height="11" rx="2" fill="currentColor"/></svg>';
const STOPPED={stopped:1};
function setBusy(on){
  busy=on;if(on&&typeof chJump==='function')chJump();   // sending a message always goes to the bottom once
  const b=$('#send');if(!b)return;
  b.disabled=false;
  if(b.classList&&b.classList.toggle)b.classList.toggle('stop',!!on);
  if(b.setAttribute)b.setAttribute('aria-label',on?'Stop':'Send');
  b.innerHTML=on?STOP_SVG:SEND_SVG;
}
function turnBegin(){TURN={stop:false,ac:typeof AbortController!=='undefined'?new AbortController():null,steps:null,tool:'',wake:null,p:null,settled:false};return TURN}
// Resolves with p's value, or with STOPPED as soon as Stop is pressed (p itself may keep running in the background).
function turnWait(t,p){
  t.p=Promise.resolve(p).then(()=>{t.settled=true},()=>{t.settled=true});
  return Promise.race([p,new Promise(res=>{t.wake=()=>res(STOPPED)})]);
}
function stopNote(t){return{role:'assistant',content:(t.barge?'Beech me roka gaya.':'Stop dabaya gaya.')+(t.tool?'\n('+t.tool+' us waqt chal raha tha, wo background me poora ho sakta hai.)':''),by:'App',info:1,steps:(t.steps||[]).slice(),cards:(t.steps&&t.steps.cards&&t.steps.cards.length?(typeof tcKeep==='function'?tcKeep(t.steps.cards.slice()):t.steps.cards.slice()):undefined)}}
function stopTurn(){
  const t=TURN;if(!busy||!t||t.stop)return;
  t.stop=true;LAST_STOP=t;
  try{if(t.ac)t.ac.abort()}catch(e){}
  NS('stop').catch(()=>{});
  if(typeof FL_BUSY!=='undefined'&&FL_BUSY&&typeof FLN==='function')FLN('cancel').catch(()=>{});
  logAdd('stop','Stop dabaya gaya');
  if(typeof vcOnStop==='function')vcOnStop();
  if(t.wake)t.wake();
}
{const sb=$('#send');if(sb&&sb.addEventListener)sb.addEventListener('click',e=>{if(busy){e.preventDefault();stopTurn()}})}
$('#f').addEventListener('submit',async e=>{
  e.preventDefault();if(busy)return;
  const i=$('#in'),t=i.value.trim();if(!t&&!PEND.length)return;
  let sl=(typeof slashTake==='function'&&!PEND.length)?slashTake(t):null;
  // /rule <message>: a normal AI turn, but with Najeef's custom rules added to the instructions (crBlock). /rule alone shows the help.
  let rmode=false;
  if(sl&&sl.cmd.rulemode&&String(sl.arg).trim()){rmode=true;sl=null}
  if(typeof hideSlash==='function')hideSlash();
  if(sl){i.value='';i.style.height='auto';await slashRun(sl,t);return}
  i.value='';i.style.height='auto';setBusy(true);const tn=turnBegin();tn.rule=rmode;
  if(typeof sesEnsure==='function')sesEnsure();
  logAdd('you',t+(PEND.length?' [files: '+PEND.map(a=>a.name).join(', ')+']':''));
  const pl=PEND.slice(),um={role:'user',content:t,files:pl.map(a=>({name:a.name,size:a.size,kind:a.kind,body:a.body,cut:a.cut})),imgs:pl.filter(a=>a.kind==='img').map(a=>a.img)};
  if(typeof UI_CHIP!=='undefined'&&UI_CHIP){um.chip=UI_CHIP;UI_CHIP=''}
  if(typeof vcOnSend==='function')vcOnSend(um);
  H.push(um);
  PEND=[];rendP();render();
  lnBegin('Message bhej raha hu','wait');
  try{
    const pv=LAST_STOP;
    if(pv&&!pv.settled&&pv.p){lnSet('Pichla kaam ruk raha hai','wait');await Promise.race([pv.p,sleep(4000)])}
    if(pl.length&&typeof saveUploads==='function'){
      lnSet('File save ho rahi hai','wait');
      await saveUploads(pl);
      um.files.forEach((f,k)=>{f.path=pl[k].path;f.saveErr=pl[k].saveErr});
      logAdd('upload',pl.map(a=>a.name+(a.path?' -> '+a.path.replace(WS_ROOT+'/',''):' (copy fail: '+a.saveErr+')')).join(', '));
    }
const r=await turnWait(tn,ask());
    if(r===STOPPED||tn.stop)H.push(stopNote(tn));
    else{if(r.uiOnly&&!r.content&&typeof uiMerge==='function')uiMerge(r);else{H.push({role:'assistant',content:r.content,by:r.by,steps:r.steps,cards:(r.steps&&r.steps.cards&&r.steps.cards.length?(typeof tcKeep==='function'?tcKeep(r.steps.cards):r.steps.cards):undefined)});if(typeof uiFresh==='function')uiFresh(H[H.length-1])}logAdd('chaman','('+(r.by||'?')+') '+r.content)}}
  catch(err){if(tn.stop)H.push(stopNote(tn));else{H.push({role:'assistant',content:err.message,err:1});logAdd('error',err.message)}}
  const lnWas=LN.on;lnEnd();if(lnWas)NS('finish',finOpt({open:false})).catch(()=>{});
  if(typeof stlEnd==='function')stlEnd();
  H=H.slice(-100);persist();TURN=null;setBusy(false);render();logFlush();
  if(typeof bubTurnEnd==='function')bubTurnEnd();
  if(typeof vcTurnEnd==='function')vcTurnEnd();
});
$('#in').addEventListener('input',e=>{e.target.style.height='auto';e.target.style.height=e.target.scrollHeight+'px'});
$('#newb').onclick=()=>{if(!H.length)return;H=[];sv('nap_h',H);render()}; // replaced by sessions.js (sesNew)

