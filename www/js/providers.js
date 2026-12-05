// 1.55000.0: DeepSeek / Groq / NVIDIA stream through the native Stream plugin (streamOnce); everything else and any failure to find the plugin = normal fetch.
const T=(p,ms)=>Promise.race([p,new Promise((_,r)=>setTimeout(()=>r(new Error('timeout')),ms))]);
const TMO=p=>p.id==='nvidia'||p.think?130000:45000;
const keysOf=id=>(S.keys[id]||'').split(/[\s,]+/).filter(Boolean);

// 1.55000.0 streaming (voice V2 + chat): DeepSeek, Groq and NVIDIA answer as an SSE stream read by the native Stream plugin.
// The text is shown / spoken while it arrives (sfBegin/sfText/sfEnd -> chat live text in core.js, voice queue in voice.js). The return value is exactly
// what the normal request returned, so the agent loop does not know the difference. No native plugin (browser, old app) or Settings off = normal fetch.
const STREAM_IDS=['deepseek','groq','nvidia'];
var STR={ok:true};
const streamOn=(p,opt)=>S.stream!==false&&STR.ok&&!(opt&&opt.nostream)&&STREAM_IDS.indexOf(p.id)>=0;
const sfBegin=()=>{try{if(typeof stlBegin==='function')stlBegin();if(typeof vqBegin==='function')vqBegin()}catch(e){}};
const sfText=d=>{try{if(!TURN||TURN.stop)return;   // no running turn (it ended or was stopped): late text is dropped
  if(typeof stlText==='function')stlText(d);if(typeof vqText==='function')vqText(d)}catch(e){}};
const sfEnd=(ok,tools)=>{try{if(typeof vqEnd==='function')vqEnd(ok);if(tools&&typeof stlEnd==='function')stlEnd()}catch(e){}};
// returns {fb:true} (use the normal fetch), {status,body} (HTTP error) or {status:200,mm} (the assembled message). Network errors throw.
async function streamOnce(p,k,bodyO,sig){
  bodyO.stream=true;
  let o;
  try{o=await NPx('Stream','open',{url:p.url,headers:{'Content-Type':'application/json','Authorization':'Bearer '+k},body:JSON.stringify(bodyO),connectMs:20000,readMs:TMO(p)})}
  catch(e){if(e&&e.code==='NET')throw e;STR.ok=false;return{fb:true}}   // plugin missing / not Android: normal fetch from now on
  if(!o||typeof o.status!=='number'){STR.ok=false;return{fb:true}}
  if(o.status!==200)return{status:o.status,body:String(o.body||'')};
  const mm={role:'assistant',content:''},tcs=[];let rc='',fin=false,got=false;
  const close=()=>NPx('Stream','close',{id:o.id}).catch(()=>{});
  const tn=TURN,t0=Date.now(),stopped=()=>(sig&&sig.aborted)||!!(tn&&tn.stop);   // sig can be missing in an old WebView: the turn's own stop flag counts too
  sfBegin();
  try{
    for(;;){
      if(stopped()){close();throw new Error('stop')}
      if(Date.now()-t0>360000){close();throw new Error('timeout')}
      const pr=await NPx('Stream','poll',{id:o.id,wait:250});
      if(stopped()){close();throw new Error('stop')}   // Stop came while this poll was running: its text is dropped
      for(const ln of(pr&&pr.lines)||[]){
        if(ln==='[DONE]'){fin=true;continue}
        let j;try{j=JSON.parse(ln)}catch(e){continue}
        if(j.error&&!j.choices)throw new Error('stream error: '+String(j.error.message||j.error).slice(0,120));
        const ch=j.choices&&j.choices[0];if(!ch)continue;
        const d=ch.delta||{};
        if(d.content){mm.content+=d.content;got=true;sfText(d.content)}
        if(d.reasoning_content)rc+=d.reasoning_content;
        if(d.tool_calls)for(const tc of d.tool_calls){
          const i=tc.index==null?tcs.length:tc.index;
          const c=tcs[i]||(tcs[i]={id:'',type:'function',function:{name:'',arguments:''}});
          if(tc.id)c.id=tc.id;if(tc.type)c.type=tc.type;
          if(tc.function){if(tc.function.name&&!c.function.name)c.function.name=tc.function.name;if(tc.function.arguments)c.function.arguments+=tc.function.arguments}
          got=true;
        }
        if(ch.finish_reason)fin=true;
      }
      if(pr&&pr.done){
        if(pr.err&&!fin)throw new Error('stream toot gaya: '+pr.err);   // cut off before the end: not a usable answer
        break;
      }
    }
  }catch(e){sfEnd(false,false);throw e}
  const calls=tcs.filter(c=>c&&c.function&&c.function.name);
  calls.forEach((c,i)=>{if(!c.id)c.id='call_'+i+'_'+Date.now().toString(36)});
  if(calls.length)mm.tool_calls=calls;
  if(rc)mm.reasoning_content=rc;
  sfEnd(true,calls.length>0);
  return{status:200,mm};
}
async function callOpenAI(p,msgs,mdl,tools,tchoice,opt){
  const ks=keysOf(p.id);if(!ks.length)return null;
  const sig=TURN&&TURN.ac?TURN.ac.signal:undefined;
  const n=ks.length,start=(S.ptr[p.id]||0)%n;let last='';
  // 1.38000.0: right after ui_render a model may answer with nothing (the widget is the answer): that is not an empty-reply failure
  const lt=msgs[msgs.length-1],uiWait=!!(lt&&lt.role==='tool'&&String(lt.content||'').indexOf('Widget "')===0);
  for(let i=0;i<n;i++){
    const idx=(start+i)%n,k=ks[idx];
    if(i>0)lnSet(p.name.replace(' (optional)','')+': dusri key try kar raha hu','wait');
    if((cool[k]||0)>Date.now()){last='keys cooldown me';continue}
    try{
      const bodyO=Object.assign({model:mdl||S.models[p.id]||p.model,messages:msgs,max_tokens:p.think?8192:1024},p.think?{thinking:{type:'enabled'}}:{},tools?{tools:tools,tool_choice:tchoice||'auto'}:{});
      let ok=false,st=0,bd='',mm=null,t='';
      const sr=streamOn(p,opt)?await streamOnce(p,k,bodyO,sig):null;
      if(sr&&!sr.fb){
        st=sr.status;ok=st===200;
        if(ok){mm=sr.mm;t=mm.content}else bd=String(sr.body||'').replace(/\s+/g,' ').slice(0,140);
      }else{
        delete bodyO.stream;
        const r=await T(fetch(p.url,{method:'POST',signal:sig,headers:{'Content-Type':'application/json','Authorization':'Bearer '+k},body:JSON.stringify(bodyO)}),TMO(p));
        ok=r.ok;st=r.status;
        if(!ok){try{bd=(await r.text()).replace(/\s+/g,' ').slice(0,140)}catch(e){}}
        else{const j=await r.json();mm=j.choices&&j.choices[0]&&j.choices[0].message;t=mm&&mm.content}
      }
      if(!ok){
        if(tools&&[400,404,422].includes(st)&&/tool|function/i.test(bd))throw Object.assign(new Error('HTTP '+st+' '+bd),{noTools:true});
        cool[k]=Date.now()+(st===429?60000:(st===401||st===403)?600000:15000);last='HTTP '+st+(bd?' '+bd:'');continue}
      if(tools?!(t||(mm&&mm.tool_calls&&mm.tool_calls.length)||uiWait):!t){last='empty reply';continue}
      if(p.think&&mm&&mm.reasoning_content&&typeof lnThink==='function')lnThink(mm.reasoning_content);
      S.ptr[p.id]=idx;sv('nap_s',S);return tools?mm:t;
    }catch(e){if(e.noTools)throw e;if(sig&&sig.aborted)throw e;cool[k]=Date.now()+15000;last=e.message}
  }
  throw new Error(last);
}
async function callChaman(msgs){
  const c=S.ch;if(!c.url||!c.key)return null;
  const sig=TURN&&TURN.ac?TURN.ac.signal:undefined;
  const base=c.url.replace(/\/+$/,'')+'/gradio_api/call/chat';
  const h={'Content-Type':'application/json'};if(c.hf)h.Authorization='Bearer '+c.hf;
  const r1=await T(fetch(base,{method:'POST',signal:sig,headers:h,body:JSON.stringify({data:[JSON.stringify(msgs),c.key,400]})}),30000);
  if(!r1.ok)throw new Error('HTTP '+r1.status);
  const id=(await r1.json()).event_id;
  const r2=await T(fetch(base+'/'+id,{signal:sig,headers:h}),120000);
  const m=(await r2.text()).match(/event: complete\s*\ndata: (.*)/);
  if(!m)throw new Error('quota khatam ya Space so raha hai');
  const o=JSON.parse(JSON.parse(m[1])[0]);
  if(o.error)throw new Error(o.error);return o.reply;
}
function userText(m,vision,last){
  let t=m.content||'';
  (m.files||[]).forEach(a=>{
    const sv=a.path?'\n[Saved copy: '+a.path+' - file_read / edit_file work on this copy, the original on his phone is not changed]':(a.saveErr?'\n[Copy could not be saved in the workspace: '+a.saveErr+']':'');
    if(a.kind==='text'&&a.body!=null)t+='\n\n[File: '+a.name+' ('+kb(a.size)+')'+(a.cut?', sirf pehla hissa; baaki file_read se padho':'')+']'+sv+'\n'+a.body;
    else if(a.kind==='text')t+='\n\n[File '+a.name+' pehle attach hui thi, ab chat me uska content nahi]'+(a.path?sv:'')+(a.path?'':'\n[Content available nahi]');
    else if(a.kind==='img'){if(!(vision&&last&&m.imgs&&m.imgs.length))t+='\n\n[Image attached: '+a.name+' - tumhe ye dikhti nahi]'+sv}
    else t+='\n\n[File attached: '+a.name+', '+kb(a.size)+'. Content chat me nahi hai'+(a.path?'; use the saved copy: Termux (pdftotext, unzip, python) or file tools if it is text':', sirf naam aur size pata hai')+']'+sv;
  });
  if(m.voice&&last&&typeof VC_HINT!=='undefined')t+=VC_HINT;
  return t.trim()||'(attachment)';
}
const STEPS_KEEP=15;
function stepsNote(m){
  const a=(m.steps||[]).slice(-STEPS_KEEP).map(x=>'- '+String(x).replace(/\s+/g,' ').trim().slice(0,110));
  return a.length?'\n\n[app steps of that turn (the app wrote these, last '+a.length+' of '+m.steps.length+')]\n'+a.join('\n'):'';
}
function apiMsgs(vision){
  const hist=H.filter(m=>!m.err&&!m.info).slice(-20);let li=-1;
  hist.forEach((m,i)=>{if(m.role==='user')li=i});
  // 1.37002.0: the AI also sees the app's own step list of its last 2 tool turns, so "kya kya hua" is answered from facts, not a guess
  const withSteps=new Set();
  for(let i=hist.length-1;i>=0&&withSteps.size<2;i--)if(hist[i].role!=='user'&&hist[i].steps&&hist[i].steps.length)withSteps.add(i);
  return [{role:'system',content:S.system}].concat(hist.map((m,i)=>{
    if(m.role!=='user')return{role:m.role,content:aiText(m)+(withSteps.has(i)?stepsNote(m):'')};
    const t=userText(m,vision,i===li);
    if(vision&&i===li&&m.imgs&&m.imgs.length)return{role:'user',content:[{type:'text',text:t}].concat(m.imgs.map(u=>({type:'image_url',image_url:{url:u}})))};
    return{role:'user',content:t};
  }));
}
const provName=id=>id==='auto'?'Auto':id==='chaman'?'Chaman (sirf chat)':id==='local'?'Gemma local (sirf chat)':(P.find(p=>p.id===id)||{name:id}).name.replace(' (optional)','');
function provOrder(){
  const ORD=['deepseek','groq','nvidia','cerebras','openrouter','mistral'],rk=p=>{const i=ORD.indexOf(p.id);return i<0?99:i};
  const base=P.filter(p=>!p.g).sort((a,b)=>rk(a)-rk(b)),sel=P.find(p=>p.id===S.prov);
  return sel?[sel].concat(base.filter(p=>p!==sel)):base;
}
