// 1.61000.0 L1 + 1.62000.0 L2: local Gemma 4 E4B (LiteRT-LM) through the native LocalLlm plugin.
// Provider id 'local' (g:2 in core.js). It is never in the Auto order: it runs only when Najeef picks it. If it fails, provOrder() already
// puts the cloud providers after it, so the turn falls back to them by itself.
// L2 (tools): 4 tools only (open_app, open_intent, call, send_sms). The model writes ONE line `TOOL {"name":..,"args":{..}}`, JS checks it against
// the schema and runs it through the app's own execTool (confirm cards, risk rules and tool cards are the same as for the cloud providers).
// This is prompt-based on purpose: no new native API, so nothing new to break in the CI compile. Settings > Local Gemma > Tools switches it off.
const LL_SYS="You are Chaman, Najeef's personal AI assistant. You are running locally on his phone, offline. Reply in the language he writes (Hinglish if he writes Hinglish). Keep answers short and direct, no filler. In this mode you can only chat: you cannot control the phone, open apps or use tools. If he asks for such an action, say so in one line.";
const LL_TOOLS=['open_app','open_intent','call','send_sms'],LL_LOOP=4;
const llCfg=()=>Object.assign({gpu:true,mobile:false,tools:true},S.local||{});
const llMB=b=>(b/1048576).toFixed(b>=1073741824?0:1);
const llGB=b=>(b/1073741824).toFixed(2);
function llToolsSys(){
  const ints=(typeof IN!=='undefined'?Object.keys(IN):[]).map(k=>{const p=String(IN[k].p||'').slice(0,70);return k+(p?'('+p+')':'')}).join('; ');
  return "You are Chaman, Najeef's personal AI assistant, running locally on his phone, offline. Reply in the language he writes (Hinglish if he writes Hinglish). Keep answers short and direct, no filler.\n"
   +"You have 4 tools. To use one, reply with ONLY one line in exactly this form and nothing else: TOOL {\"name\":\"<tool>\",\"args\":{...}}\n"
   +"Tools:\n"
   +"- open_app, args {\"name\":\"WhatsApp\"}: open an installed app by its name.\n"
   +"- open_intent, args {\"name\":\"<intent name>\",\"params\":{...}}: alarm, timer, calendar, settings pages, camera, maps, web search and similar jobs. Intent names (params): "+ints+"\n"
   +"- call, args {\"contact\":\"saved name or number\"}: start a phone call. Najeef confirms on a card first.\n"
   +"- send_sms, args {\"contact\":\"saved name or number\",\"text\":\"message\"}: send an SMS. Najeef confirms on a card first.\n"
   +"Rules: one tool per reply. If he asks for two jobs, do the first one now and the next one after the [app] result. Use only these tool names. Before you say no tool fits, check the open_intent list: Wi-Fi, Bluetooth, battery, location and other settings pages, alarm, timer, calendar, camera, maps, web search, music and Play Store are all open_intent. Only if nothing in the list fits, say so in one line. Copy contact names, numbers and message text exactly as he wrote them; never invent them. If a send_sms text is missing, ask him in plain text what to write and use no tool. After a tool result, say in one short line what happened (for call and SMS: the confirm card is shown, nothing is sent yet; for settings pages: the page is opened, not changed). For normal chat and questions answer in plain text and never write TOOL.\n"
   +"Examples:\n"
   +"\"Wifi on kardo\" -> TOOL {\"name\":\"open_intent\",\"args\":{\"name\":\"wifi_settings\"}}\n"
   +"\"YouTube me latest song search karo\" -> TOOL {\"name\":\"open_intent\",\"args\":{\"name\":\"web_search\",\"params\":{\"query\":\"latest song youtube\"}}}\n"
   +"\"subah 6 baje alarm laga do\" -> TOOL {\"name\":\"open_intent\",\"args\":{\"name\":\"alarm_set\",\"params\":{\"hour\":6,\"minutes\":0}}}\n"
   +"\"Rahul ko call karo\" -> TOOL {\"name\":\"call\",\"args\":{\"contact\":\"Rahul\"}}\n"
   +"\"Rahul ko SMS bhejo kal milte hain\" -> TOOL {\"name\":\"send_sms\",\"args\":{\"contact\":\"Rahul\",\"text\":\"kal milte hain\"}}\n"
   +"\"Rahul ko SMS bhejo\" (no text) -> plain text: Kya likhna hai?";
}
// Finds the first balanced {...} after TOOL (string aware), so text after the JSON does not break parsing.
function llJsonAfter(t){
  const s=String(t),i=s.indexOf('{',s.search(/TOOL/));if(i<0)return null;
  let d=0,q=false,esc=false;
  for(let k=i;k<s.length;k++){
    const c=s[k];
    if(q){if(esc)esc=false;else if(c==='\\')esc=true;else if(c==='"')q=false;continue}
    if(c==='"')q=true;else if(c==='{')d++;else if(c==='}'){d--;if(d===0)return s.slice(i,k+1)}
  }
  return null;
}
// -> {name,args} or {err}
function llParseTool(t){
  const j=llJsonAfter(t);if(!j)return{err:'JSON nahi mila'};
  let o;try{o=JSON.parse(j)}catch(e){return{err:'JSON galat hai'}}
  if(!o||typeof o!=='object')return{err:'JSON object chahiye'};
  const nm=String(o.name||o.tool||''),a=(o.args&&typeof o.args==='object'?o.args:o.arguments&&typeof o.arguments==='object'?o.arguments:{});
  if(!LL_TOOLS.includes(nm))return{err:'tool "'+nm+'" nahi hai. Sirf: '+LL_TOOLS.join(', ')};
  if(nm==='open_app'&&!String(a.name||'').trim())return{err:'open_app ko args.name chahiye'};
  if(nm==='open_intent'){
    const k=String(a.name||'');
    if(typeof IN!=='undefined'&&!IN[k])return{err:'open_intent ka name "'+k+'" list me nahi hai'};
    if(a.params!==undefined&&(typeof a.params!=='object'||a.params===null))return{err:'open_intent params object hona chahiye'};
  }
  if((nm==='call'||nm==='send_sms')&&!String(a.contact||'').trim())return{err:nm+' ko args.contact chahiye'};
  if(nm==='send_sms'&&!String(a.text||'').trim())return{err:'send_sms ko args.text chahiye'};
  if(nm==='send_sms'&&/^\s*(message|msg|sms|text|sms text|your message|message likho|text here)\s*[.!]?\s*$/i.test(String(a.text)))return{err:'send_sms ka text bana hua lagta hai. Najeef ne jo likhwaya wahi text do; na diya ho to seedha plain text me poochho: Kya likhna hai?'};
  return{name:nm,args:a};
}
const llHist=msgs=>msgs.filter(m=>m.role==='user'||m.role==='assistant').slice(-6).map(m=>({role:m.role,content:String(m.content||'').slice(0,3000)}));
async function llReady(){
  let st;
  try{st=await NPx('LocalLlm','status',{})}catch(e){throw new Error('Local Gemma sirf Android app me chalta hai')}
  if(!st||!st.ready)throw new Error('Local Gemma ka model download nahi hua. Settings > Local Gemma me Download dabao.');
  if(!st.loaded&&typeof lnSet==='function')lnSet('Local Gemma load ho raha hai (pehli baar 10-30 sec lagte hain)','wait');
  return st;
}
// One generate + poll run. tools=false: all text streams live (L1). tools=true: the first characters are held back until it is clear whether
// the reply is a TOOL line (then it is not shown as chat text) or a normal answer (then it streams). -> {text, tool}
async function llGen(hist,sys,tools){
  const c=llCfg(),tn=TURN,sig=TURN&&TURN.ac?TURN.ac.signal:undefined,stopped=()=>(sig&&sig.aborted)||!!(tn&&tn.stop);
  const run=async gpu=>{
    const o=await NPx('LocalLlm','generate',{messages:JSON.stringify(hist),system:sys,gpu:!!gpu,temperature:tools?0.2:0.7});
    const kill=()=>NPx('LocalLlm','stop',{id:o.id}).catch(()=>{});
    let text='',held='',began=false,decided=!tools,isTool=false;const t0=Date.now();
    const out=s=>{if(!began){sfBegin();began=true}sfText(s)};
    if(!tools){sfBegin();began=true}
    try{
      for(;;){
        if(stopped()){kill();throw new Error('stop')}
        if(Date.now()-t0>600000){kill();throw new Error('timeout')}
        const pr=await NPx('LocalLlm','poll',{id:o.id,wait:250});
        if(stopped()){kill();throw new Error('stop')}
        if(pr&&pr.text){
          text+=pr.text;
          if(decided)out(pr.text);
          else{held+=pr.text;if(held.trim().length>=4){decided=true;isTool=/^TOOL/.test(held.trim());if(!isTool)out(held);held=''}}
        }
        if(pr&&pr.done){if(pr.err&&!text)throw new Error('Local Gemma: '+pr.err);break}
      }
    }catch(e){if(began)sfEnd(false,false);throw e}
    if(!decided){isTool=/^TOOL/.test(held.trim());if(!isTool&&held)out(held)}
    if(began)sfEnd(true,false);
    return{text,tool:isTool};
  };
  try{return await run(c.gpu)}
  catch(e){
    // GPU could not start or run: one more try on CPU (a native GPU crash cannot be caught here, only an error that comes back)
    if(c.gpu&&!stopped()&&!/^(stop|timeout)$/.test(String(e.message))){
      if(typeof logAdd==='function')logAdd('local','GPU fail ('+String(e.message).slice(0,120)+'), CPU par dobara');
      return await run(false);
    }
    throw e;
  }
}

// L1: chat only. msgs = apiMsgs() (system + history). Local gets a short system prompt (the big DEF_SYS is far too long for an on-device model) and only the last few messages.
async function callLocal(msgs){
  await llReady();
  const g=await llGen(llHist(msgs),LL_SYS,false);
  if(!g.text.trim())throw new Error('Local Gemma ne khaali jawab diya');
  return g.text;
}

// L2: chat + the 4 tools. -> {content,by,steps} like the cloud tool loop.
async function callLocalTools(p){
  await llReady();
  const tn=TURN||{stop:false},steps=[],by=p.name,sys=llToolsSys();
  tn.steps=steps;
  const hist=llHist(apiMsgs(false));
  FILE_TURN={w:'',p:{}};SCR_STOP=false;LEFT_APP=false;PILL_ERR='';NS('reset').catch(()=>{});
  let ran=0,bad=0,lastRes='';
  const fin=c=>{
    lnEnd();
    if(LEFT_APP&&!finOpt({}).quiet)NS('finish').catch(()=>{});else NS('finish',finOpt({open:false})).catch(()=>{});
    return{content:c,by,steps};
  };
  for(let n=0;n<LL_LOOP;n++){
    if(tn.stop)throw new Error('stop');
    const g=await llGen(hist,sys,true),txt=g.text.trim();
    if(!g.tool){
      if(txt)return fin(txt);
      if(ran)return fin(String(lastRes).split('\n')[0].slice(0,200)||'Tool chal gaya.');
      throw new Error('Local Gemma ne khaali jawab diya');
    }
    const tc=llParseTool(txt);
    if(tc.err){
      bad++;
      if(typeof logAdd==='function')logAdd('local tool bad',tc.err+' | '+txt.slice(0,160));
      if(bad>=2){
        if(ran)return fin('Local Gemma ka agla tool call sahi format me nahi bana. Pehla kaam ho chuka hai.');
        throw new Error('Local Gemma ka tool call sahi format me nahi bana ('+tc.err+')');
      }
      hist.push({role:'assistant',content:txt},{role:'user',content:'[app] Tool call galat tha: '+tc.err+'. Sahi form: TOOL {"name":"<tool>","args":{...}}. Agar tool ki zarurat nahi, seedha jawab likho.'});
      continue;
    }
    // what the model chose, visible in the step list and the log, so wrong values are easy to spot
    const shown=tc.name+' '+JSON.stringify(tc.args).slice(0,200);
    steps.push('Local Gemma ne tool chuna: '+shown);
    if(typeof logAdd==='function')logAdd('local tool',shown);
    const res=await execTool(tc.name,tc.args,steps);
    if(tn.stop)throw new Error('stop');
    ran++;lastRes=String(res||'');
    hist.push({role:'assistant',content:txt},{role:'user',content:'[app] Tool result: '+lastRes.slice(0,1500)+'\nAb ek chhoti line me bata kya hua. Najeef ka doosra kaam baaki ho to agla tool chalao.'});
  }
  return fin('Local Gemma ne tool steps ki limit ('+LL_LOOP+') tak kaam kiya.'+(lastRes?'\n'+lastRes.split('\n')[0].slice(0,200):''));
}
// ask() entry: tools on -> {content,by,steps}; off -> plain chat
async function callLocalAsk(p){
  if(llCfg().tools!==false)return await callLocalTools(p);
  const t=await callLocal(apiMsgs(false));
  return t?{content:t.trim(),by:p.name}:null;
}

// ---------- Settings > Local Gemma ----------
function llSettingsHtml(){
  const c=llCfg(),opt=(v,l)=>'<option value="'+v+'">'+l+'</option>';
  return'<details class="sec"><summary><span class="st">Local Gemma (offline)</span><span class="sb" id="ll_badge">...</span></summary><div class="sbd">'
   +'<p class="hint" id="ll_st" style="margin:0 0 10px">Check ho raha hai...</p>'
   +'<progress id="ll_pr" max="100" value="0" style="width:100%;display:none"></progress>'
   +'<button type="button" class="btn" id="ll_dl">Download karo</button>'
   +'<button type="button" class="btn ghost" id="ll_cx" style="display:none">Roko (baad me resume hoga)</button>'
   +'<button type="button" class="btn ghost" id="ll_test">Test: ek line likhwao</button>'
   +'<button type="button" class="btn ghost" id="ll_rm">Model hatao</button>'
   +'<label>Chalane ka tareeka</label><select id="ll_gpu">'+opt('gpu','GPU (tez, default)')+opt('cpu','CPU (pakka chalta hai, dheema)')+'</select>'
   +'<label>Tools (open_app, open_intent, call, SMS)</label><select id="ll_tools">'+opt('on','On')+opt('off','Off (sirf chat)')+'</select>'
   +'<label>Mobile data par download</label><select id="ll_mob">'+opt('off','Nahi, sirf Wi-Fi')+opt('on','Haan allow')+'</select>'
   +'<p class="hint" id="ll_msg">Model: Gemma 4 E4B (LiteRT-LM, Hugging Face litert-community). File app ki apni storage me jati hai, bada size hai (kuch GB), isliye Wi-Fi par aur charger ke sath download karo, download chalte waqt app khula rakho. Chalane ke liye: composer me provider chip se "Gemma (local)" chuno. Tools On ho to Gemma 4 tools chala sakta hai (call/SMS confirm card ke baad). Fail ho to cloud provider khud chalta hai.</p>'
   +'</div></details>';
}
function llRead(){
  if(!$('#ll_gpu'))return;
  S.local=Object.assign({},S.local||{},{gpu:$('#ll_gpu').value==='gpu',mobile:$('#ll_mob').value==='on',tools:$('#ll_tools')?$('#ll_tools').value!=='off':true});
}
var LLT=0;
function llBind(){
  if(!$('#ll_dl'))return;
  const c=llCfg();$('#ll_gpu').value=c.gpu?'gpu':'cpu';$('#ll_mob').value=c.mobile?'on':'off';if($('#ll_tools'))$('#ll_tools').value=c.tools===false?'off':'on';
  const msg=t=>{const e=$('#ll_msg');if(e)e.textContent=t};
  const why=e=>String((e&&e.message)||e||'error');
  const show=st=>{
    if(!$('#ll_st'))return;
    const d=st.dl||{},run=st.downloading,pct=d.total>0?Math.min(100,Math.round(d.done*100/d.total)):0;
    $('#ll_badge').textContent=st.ready?'Ready':run?pct+'%':'Download baqi';
    $('#ll_st').textContent=st.ready?'Model taiyar ('+llGB(st.bytes)+' GB)'+(st.loaded?', memory me load hai ('+(st.backend||'?').toUpperCase()+')':'')+'.':run?'Download chal raha hai: '+llMB(d.done)+' / '+llMB(d.total)+' MB ('+pct+'%)':d.state==='err'?'Download ruka: '+d.err+' (Download dabao, wahin se aage badhega)':'Model abhi phone me nahi hai.';
    const pr=$('#ll_pr');pr.style.display=run?'block':'none';pr.value=pct;
    $('#ll_dl').style.display=st.ready||run?'none':'block';$('#ll_cx').style.display=run?'block':'none';$('#ll_rm').style.display=st.ready||(!run&&d.done>0)?'block':'none';$('#ll_test').style.display=st.ready?'block':'none';
  };
  const tick=()=>{
    clearTimeout(LLT);LLT=0;
    if(!$('#ll_dl'))return;   // Settings closed
    NPx('LocalLlm','status',{}).then(st=>{show(st);LLT=setTimeout(tick,st.downloading?1000:4000)}).catch(e=>{const s=$('#ll_st');if(s)s.textContent='Local Gemma sirf Android app me chalta hai.'});
  };
  $('#ll_dl').onclick=()=>{llRead();NPx('LocalLlm','download',{allowMobile:llCfg().mobile}).then(()=>{msg('Download shuru.');tick()}).catch(e=>msg('Download shuru nahi hua: '+why(e)))};
  $('#ll_cx').onclick=()=>NPx('LocalLlm','dlCancel',{}).then(()=>{msg('Roka. Dobara Download dabaoge to wahin se aage badhega.');setTimeout(tick,600)}).catch(()=>{});
  $('#ll_rm').onclick=()=>{if(!confirm('Local model file hata dun? Dobara download karna padega.'))return;NPx('LocalLlm','remove',{}).then(()=>{msg('Model hata diya.');tick()}).catch(e=>msg('Nahi hata: '+why(e)))};
  $('#ll_test').onclick=async()=>{
    llRead();msg('Test chal raha hai (pehli baar load me 10-30 sec)...');
    const t0=Date.now();
    try{
      const o=await NPx('LocalLlm','generate',{messages:JSON.stringify([{role:'user',content:'Ek line me batao: tum kaun ho?'}]),system:LL_SYS,gpu:!!llCfg().gpu,temperature:0.7});
      let text='',err='';
      for(let i=0;i<2400;i++){
        const pr=await NPx('LocalLlm','poll',{id:o.id,wait:250});
        if(pr&&pr.text)text+=pr.text;
        if(pr&&pr.done){err=pr.err||'';break}
      }
      const mode=llCfg().gpu?'GPU':'CPU';
      msg(text.trim()?'Jawab ('+Math.round((Date.now()-t0)/1000)+' sec, '+mode+'): '+text.trim():'Khaali jawab'+(err?': '+err:''));
    }catch(e){msg('Test fail: '+why(e))}
    tick();
  };
  tick();
}
