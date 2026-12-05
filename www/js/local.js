// 1.61000.0 L1: local Gemma 4 E4B (LiteRT-LM) through the native LocalLlm plugin. Chat only (no tools yet: that is L2).
// Provider id 'local' (g:2 in core.js). It is never in the Auto order: it runs only when Najeef picks it. If it fails, provOrder() already
// puts the cloud providers after it, so the turn falls back to them by itself.
const LL_SYS="You are Chaman, Najeef's personal AI assistant. You are running locally on his phone, offline. Reply in the language he writes (Hinglish if he writes Hinglish). Keep answers short and direct, no filler. In this local mode you can only chat: you cannot control the phone, open apps or use tools yet. If he asks for such an action, say so in one line.";
const llCfg=()=>Object.assign({gpu:false,mobile:false},S.local||{});
const llMB=b=>(b/1048576).toFixed(b>=1073741824?0:1);
const llGB=b=>(b/1073741824).toFixed(2);

// msgs = apiMsgs() (system + history). Local gets a short system prompt (the big DEF_SYS is far too long for an on-device model) and only the last few messages.
async function callLocal(msgs){
  let st;
  try{st=await NPx('LocalLlm','status',{})}catch(e){throw new Error('Local Gemma sirf Android app me chalta hai')}
  if(!st||!st.ready)throw new Error('Local Gemma ka model download nahi hua. Settings > Local Gemma me Download dabao.');
  const c=llCfg();
  const hist=msgs.filter(m=>m.role==='user'||m.role==='assistant').slice(-6).map(m=>({role:m.role,content:String(m.content||'').slice(0,3000)}));
  if(!st.loaded&&typeof lnSet==='function')lnSet('Local Gemma load ho raha hai (pehli baar 10-30 sec lagte hain)','wait');
  const o=await NPx('LocalLlm','generate',{messages:JSON.stringify(hist),system:LL_SYS,gpu:!!c.gpu,temperature:0.7});
  const tn=TURN,sig=TURN&&TURN.ac?TURN.ac.signal:undefined,stopped=()=>(sig&&sig.aborted)||!!(tn&&tn.stop);
  const kill=()=>NPx('LocalLlm','stop',{id:o.id}).catch(()=>{});
  let text='';const t0=Date.now();
  sfBegin();
  try{
    for(;;){
      if(stopped()){kill();throw new Error('stop')}
      if(Date.now()-t0>600000){kill();throw new Error('timeout')}
      const pr=await NPx('LocalLlm','poll',{id:o.id,wait:250});
      if(stopped()){kill();throw new Error('stop')}
      if(pr&&pr.text){text+=pr.text;sfText(pr.text)}
      if(pr&&pr.done){if(pr.err&&!text)throw new Error('Local Gemma: '+pr.err);break}
    }
  }catch(e){sfEnd(false,false);throw e}
  sfEnd(true,false);
  if(!text.trim())throw new Error('Local Gemma ne khaali jawab diya');
  return text;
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
   +'<label>Chalane ka tareeka</label><select id="ll_gpu">'+opt('cpu','CPU (pakka chalta hai)')+opt('gpu','GPU (tez, par kuch phones par atak sakta hai)')+'</select>'
   +'<label>Mobile data par download</label><select id="ll_mob">'+opt('off','Nahi, sirf Wi-Fi')+opt('on','Haan allow')+'</select>'
   +'<p class="hint" id="ll_msg">Model: Gemma 4 E4B (LiteRT-LM, Hugging Face litert-community). File app ki apni storage me jati hai, bada size hai (kuch GB), isliye Wi-Fi par aur charger ke sath download karo, download chalte waqt app khula rakho. Chalane ke liye: composer me provider chip se "Gemma (local)" chuno. Abhi sirf chat; tools agle step me. Fail ho to cloud provider khud chalta hai.</p>'
   +'</div></details>';
}
function llRead(){
  if(!$('#ll_gpu'))return;
  S.local=Object.assign({},S.local||{},{gpu:$('#ll_gpu').value==='gpu',mobile:$('#ll_mob').value==='on'});
}
var LLT=0;
function llBind(){
  if(!$('#ll_dl'))return;
  const c=llCfg();$('#ll_gpu').value=c.gpu?'gpu':'cpu';$('#ll_mob').value=c.mobile?'on':'off';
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
