// 1.66000.0: callOpenAI tries every key (cooled keys last, not skipped); status line shows key n/N; 5xx/timeout no cooldown.
// 1.55000.0: DeepSeek / Groq / NVIDIA stream through the native Stream plugin (streamOnce); everything else and any failure to find the plugin = normal fetch.
const T=(p,ms)=>Promise.race([p,new Promise((_,r)=>setTimeout(()=>r(new Error('timeout')),ms))]);
const TMO=p=>p.id==='nvidia'||p.think?130000:45000;
const keysOf=id=>(S.keys[id]||'').split(/[\s,]+/).filter(Boolean);

// 1.55000.0 streaming (voice V2 + chat): DeepSeek, Groq and NVIDIA answer as an SSE stream read by the native Stream plugin.
// The text is shown / spoken while it arrives (sfBegin/sfText/sfEnd -> chat live text in core.js, voice queue in voice.js). The return value is exactly
// what the normal request returned, so the agent loop does not know the difference. No native plugin (browser, old app) or Settings off = normal fetch.
const STREAM_IDS=['deepseek','groq','nvidia'];
var STR={ok:true};
const streamOn=(p,opt)=>S.stream!==false&&STR.ok&&!(opt&&opt.nostream)&&(STREAM_IDS.indexOf(p.id)>=0||!!(p.cu&&p.st));   // 1.63000.0: a custom provider streams only when its own Streaming switch is On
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
  const n=ks.length,start=(S.ptr[p.id]||0)%n,lab=p.name.replace(' (optional)','');
  // 1.66000.0: every key gets its try, in order: the last working key first, then the rest. A key on cooldown is not skipped any more: it goes to the end of the line.
  const now=Date.now(),order=[];
  for(let i=0;i<n;i++)order.push((start+i)%n);
  const tryList=order.filter(i=>(cool[ks[i]]||0)<=now).concat(order.filter(i=>(cool[ks[i]]||0)>now));
  const fails=[];
  // 1.66000.0: right after ui_render a model may answer with nothing (the widget is the answer): that is not an empty-reply failure
  const lt=msgs[msgs.length-1],uiWait=!!(lt&&lt.role==='tool'&&String(lt.content||'').indexOf('Widget "')===0);
  for(let j=0;j<tryList.length;j++){
    const idx=tryList[j],k=ks[idx],num=idx+1;
    const coolNow=(cool[k]||0)>Date.now();
    const nextTxt=j+1<tryList.length?', key '+(tryList[j+1]+1)+'/'+n+' try kar raha hu':'';
    const fail=why=>{fails.push(num+'/'+n+' '+why);lnSet(lab+' key '+num+'/'+n+' fail ('+why+')'+nextTxt,'wait')};
    lnSet(lab+' key '+num+'/'+n+(coolNow?' (pehle fail, ab last try)':'')+' se jawab ka wait','wait');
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
        else{const j2=await r.json();mm=j2.choices&&j2.choices[0]&&j2.choices[0].message;t=mm&&mm.content}
      }
      if(!ok){
        if(tools&&[400,404,422].includes(st)&&/tool|function/i.test(bd))throw Object.assign(new Error('HTTP '+st+' '+bd),{noTools:true});
        // only a rate limit / bad key puts the key on cooldown; a server error (5xx) is not the key's fault
        if(st===429)cool[k]=Date.now()+60000;else if(st===401||st===403)cool[k]=Date.now()+600000;
        fail('HTTP '+st);continue}
      if(tools?!(t||(mm&&mm.tool_calls&&mm.tool_calls.length)||uiWait):!t){fail('empty reply');continue}
      if(p.think&&mm&&mm.reasoning_content&&typeof lnThink==='function')lnThink(mm.reasoning_content);
      S.ptr[p.id]=idx;sv('nap_s',S);return tools?mm:t;
    }catch(e){
      if(e.noTools)throw e;if(sig&&sig.aborted)throw e;
      fail(/timeout/i.test(String(e&&e.message))?'timeout':'error');
    }
  }
  throw new Error(fails.join(' | ')||'koi key try nahi hui');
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
const provName=id=>id==='auto'?'Auto':id==='chaman'?'Chaman (sirf chat)':id==='local'?'Gemma local (offline)':(P.find(p=>p.id===id)||{name:id}).name.replace(' (optional)','');
function provOrder(){
  const ORD=['deepseek','groq','nvidia','cerebras','openrouter','mistral'],rk=p=>{const i=ORD.indexOf(p.id);return i<0?99:i};
  const base=P.filter(p=>!p.g).sort((a,b)=>rk(a)-rk(b)),sel=P.find(p=>p.id===S.prov);
  return sel?[sel].concat(base.filter(p=>p!==sel)):base;
}

// ---- 1.63000.0: custom providers. S.cp = [{id,name,url,model,stream}] (max 5), keys in S.keys[id] like every provider.
// They live in P (flag cu:1) so the order, chip, /provider, vision list and the phone's AI schedules all see them with no special case.
// OpenAI chat-completions format only, Authorization: Bearer <key>, https only (the native stream + notification AI refuse http).
const CP_MAX=5;
const cpUrlOk=u=>/^https:\/\/[^\s\/]+[^\s]*$/i.test(String(u||'').trim());
function cpSync(){
  for(let i=P.length-1;i>=0;i--)if(P[i].cu)P.splice(i,1);
  (Array.isArray(S.cp)?S.cp:[]).slice(0,CP_MAX).forEach(c=>{
    if(c&&c.id&&c.name&&cpUrlOk(c.url)&&c.model)P.push({id:String(c.id),name:String(c.name),url:String(c.url).trim(),model:String(c.model),cu:1,st:!!c.stream});
  });
}
cpSync();
// One real small call with the typed values (nothing is saved). Returns {ok,t}.
async function cpTest(c,keysStr){
  const u=String(c.url||'').trim(),m=String(c.model||'').trim(),k=String(keysStr||'').split(/[\s,]+/).filter(Boolean)[0];
  if(!cpUrlOk(u))return{ok:false,t:'URL https:// se shuru honi chahiye.'};
  if(!m)return{ok:false,t:'Model ka naam likho.'};
  if(!k)return{ok:false,t:'Pehle key daalo.'};
  const body={model:m,messages:[{role:'user',content:'Reply with just the number: 2+2'}],max_tokens:200},t0=Date.now();
  const sec=()=>((Date.now()-t0)/1000).toFixed(1)+'s',hd={'Content-Type':'application/json','Authorization':'Bearer '+k};
  let st=0,txt='',bd='',via='';
  if(c.stream&&STR.ok){
    body.stream=true;
    let o=null;
    try{o=await NPx('Stream','open',{url:u,headers:hd,body:JSON.stringify(body),connectMs:20000,readMs:45000})}catch(e){if(e&&e.code==='NET')return{ok:false,t:'Network error: '+errMsg(e)};o=null}
    if(o&&typeof o.status==='number'){
      via='stream';st=o.status;
      if(st!==200)bd=String(o.body||'');
      else{
        try{
          for(;;){
            if(Date.now()-t0>60000)throw new Error('timeout');
            const pr=await NPx('Stream','poll',{id:o.id,wait:250});
            for(const ln of(pr&&pr.lines)||[]){
              if(ln==='[DONE]')continue;let j;try{j=JSON.parse(ln)}catch(e){continue}
              if(j.error&&!j.choices)throw new Error(String(j.error.message||j.error).slice(0,120));
              const d=j.choices&&j.choices[0]&&j.choices[0].delta;if(d&&d.content)txt+=d.content;
            }
            if(pr&&pr.done){if(pr.err&&!txt)throw new Error('stream toot gaya: '+pr.err);break}
          }
        }catch(e){NPx('Stream','close',{id:o.id}).catch(()=>{});return{ok:false,t:'Stream fail ('+sec()+'): '+errMsg(e).split(k).join('***')}}
        NPx('Stream','close',{id:o.id}).catch(()=>{});
      }
    }
  }
  if(!via){
    delete body.stream;via='normal';
    try{
      const r=await T(fetch(u,{method:'POST',headers:hd,body:JSON.stringify(body)}),30000);
      st=r.status;
      if(!r.ok){try{bd=await r.text()}catch(e){}}
      else{const j=await r.json();const mm=j.choices&&j.choices[0]&&j.choices[0].message;txt=(mm&&mm.content)||'';if(!txt&&mm&&mm.reasoning_content)txt='(sirf reasoning aayi, max_tokens chhota tha)'}
    }catch(e){return{ok:false,t:'Call fail ('+sec()+'): '+errMsg(e).split(k).join('***')}}
  }
  if(st!==200){
    const why=st===401||st===403?' - key galat ya permission nahi':st===404?' - URL ya model galat':st===429?' - limit/rate':'';
    return{ok:false,t:'HTTP '+st+why+' ('+sec()+'): '+String(bd).replace(/\s+/g,' ').split(k).join('***').slice(0,160)}
  }
  txt=String(txt).replace(/\s+/g,' ').trim();
  if(!txt)return{ok:false,t:'HTTP 200 ('+sec()+') par jawab khali aaya.'+(via==='stream'?' Shayad ye server stream nahi karta: Streaming Off karke dobara test karo.':'')};
  return{ok:true,t:'OK, chal raha hai ('+via+', '+sec()+'). Jawab: '+txt.slice(0,80)};
}
