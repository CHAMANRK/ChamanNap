// 1.56000.0 Voice V3 (barge-in): speak over Chaman and it stops (section 'barge-in' below: vb* = native mic monitor, vcBarge/vcBargeMark/vcBargeListen, stop words). Native: BargeVad.java + BargeMonitor.java + VoicePlugin bargeStart/bargePoll/bargeStop.
// 1.55000.0 Voice V2: the answer is spoken while it streams (section 'voice V2' below: vqBegin/vqText/vqEnd/vqCut/vqPut/vqRun/vqTurnEnd; vcTurnEnd asks vqTurnEnd first).
// 1.54000.1 FIX: live mode closed at once after the long-press. The live screen opens while his finger is still on the mic; when he lifts it Chrome sends a click to whatever is under the finger
//   (the screen's own 'Live band karo' button on narrow phones), which ended live. A click whose press began before the screen opened is now ignored (lvGhost). Live also says why it closed when the recognizer cancels.
// 1.54000.0 Live mode now opens its own full-screen AMOLED screen (#lvs): the dotted disc in the middle + live transcript (partial results of the recognizer),
//   status line, and the confirm card (sms / call / risky command) so he can still tap Allow. Chat is not shown (and not blurred) behind it.
//   Also: Settings > Voice pause length + mic beep off, a busy recognizer is retried in live mode instead of ending it.
// 1.53000.0 Live mode: long-press the mic = a conversation loop (listen -> AI -> speak -> listen again), with the dotted ring (anim.js cwLive).
// 1.52000.0 Voice v0.1: mic (STT) -> normal message -> AI reply -> TTS.
//  - mic button in the composer: tap = listen (hi-IN / en-IN), the spoken text is sent like a typed message (same submit path as the Send button).
//  - after the reply: ElevenLabs (keys rotate, a failing key cools down) -> Android TTS if ElevenLabs fails. Code blocks, links, tables are not spoken.
//  - v0.1 has no streaming: the whole reply is spoken after it arrives (v0.2: streaming + sentence by sentence).
// Native side: native/VoicePlugin.java (STT, download + play of the mp3, Android TTS). Keys are never hardcoded or logged; they come from Settings > Voice.
const NV=(m,o)=>NPx('Voice',m,o);
var VC={st:'idle',tok:0,send:false,speakNext:false,note:false,ptr:0,vid:'',live:false,lt:0,empty:0,quietAt:0,waitTurn:false,sentAt:0,hidAt:0,orbT:0,retry:0};
// reply-short hint for a message that came from the mic (added only to the AI request, never shown in chat)
const VC_HINT='\n\n[voice mode: tumhara jawab bola jayega. 2-4 chhote vakya me, bolne layak likho. Code, link, table ya lambi list tab hi likho jab sach me chahiye, wo bola nahi jayega.]';
// model default is the usual multilingual one; it is NOT verified from here. Settings > Voice > "Models ki list" shows the real list of the account.
const VC_DEF={on:true,engine:'eleven',model:'eleven_multilingual_v2',voice:'',speed:1,lang:'hi-IN',say:'mic',keys:'',pause:1.8,beep:'mute',barge:'normal'};
const vcCfg=()=>Object.assign({},VC_DEF,S.vc||{});
const vcKeys=c=>String((c||vcCfg()).keys||'').split(/[\s,]+/).filter(Boolean);
const vcWhy=e=>String(errMsg(e)).replace(/\s+/g,' ').slice(0,90);
const MIC_SVG='<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg>';
const MIC_STOP_SVG='<svg viewBox="0 0 24 24"><rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor"/></svg>';

// ---------- text that is worth speaking ----------
function vcClean(t){
  t=String(t==null?'':t);
  t=t.replace(/```[\s\S]*?(```|$)/g,' ');                                   // code blocks (also one that never closes)
  // tables: rows with a leading pipe, the header row above a |---| line, and --- lines
  const sep=l=>/^\s*[-:| ]{3,}\s*$/.test(l),ln=t.split('\n');
  t=ln.filter((l,i)=>!/^\s*\|/.test(l)&&!sep(l)&&!(l.indexOf('|')>=0&&i+1<ln.length&&sep(ln[i+1])&&ln[i+1].indexOf('|')>=0)).join('\n');
  t=t.replace(/!\[[^\]]*\]\([^)]*\)/g,' ').replace(/\[([^\]]+)\]\([^)]*\)/g,'$1').replace(/https?:\/\/\S+|www\.\S+/gi,' '); // images, links
  t=t.replace(/<[^>]+>/g,' ').replace(/`([^`]*)`/g,'$1');
  t=t.replace(/^\s{0,3}#{1,6}\s*/gm,'').replace(/^\s*>\s?/gm,'').replace(/^\s*([-*+]|\d+[.)])\s+/gm,'').replace(/[*_~#>|]+/g,' ');
  t=t.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu,'');
  return t.replace(/[ \t]+/g,' ').replace(/\s*\n\s*/g,'\n').trim();
}
// pieces of <= max chars at sentence ends (the next piece is downloaded while this one plays). Total is capped.
function vcChunks(t,max,cap){
  max=max||450;cap=cap||3000;
  const out=[];let cur='',tot=0;
  const push=()=>{const x=cur.trim();if(x)out.push(x);cur=''};
  const sents=String(t||'').match(/[^.!?।\n]+[.!?।]*\s*/g)||[];
  for(let s of sents){
    if(tot>=cap)break;
    while(s.length>max){   // one very long sentence: cut at a space
      if(tot>=cap){s='';break}
      let k=s.lastIndexOf(' ',max);if(k<max/2)k=max;
      if(cur.length+k>max)push();
      cur+=s.slice(0,k);push();tot+=k;s=s.slice(k);
    }
    if(cur.length+s.length>max)push();
    cur+=s;tot+=s.length;
  }
  push();
  return out;
}
const vcLang=t=>/[ऀ-ॿ]/.test(t)?'hi-IN':'en-IN';

// ---------- state + mic button ----------
function vcSt(st){
  VC.st=st;
  if(st==='speak')vbStart();else vbStop();   // 1.56000.0: the barge-in mic runs only while Chaman speaks
  const b=$('#micb');if(!b)return;
  if(b.classList&&b.classList.toggle){b.classList.toggle('rec',st==='listen');b.classList.toggle('spk',st==='speak')}
  if(b.classList&&b.classList.toggle)b.classList.toggle('live',!!VC.live);
  b.setAttribute&&b.setAttribute('aria-label',VC.live?'Live mode band karo':st==='speak'?'Bolna band karo':st==='listen'?'Sunna band karo':'Mic');
  b.innerHTML=st==='speak'?MIC_STOP_SVG:MIC_SVG;
  const i=$('#in');if(i&&'placeholder' in i)i.placeholder=st==='listen'?'Sun raha hu... bolo':VC.live?'Live mode on':'Message likho';
  vcOrb();
}
// a confirm card (sms / call / risky command) is waiting for his tap
function vcPending(){for(let k=H.length-1;k>=0&&k>=H.length-8;k--){const m=H[k];if(m&&m.confirm&&m.confirm.state==='pending')return true}return false}
// tells the dotted ring what to do: speak = soft rhythm, listen = slow breathing, think (AI working / waiting for a tap) = beat
function vcOrb(){
  lvStat();lvCard();
  if(typeof cwLive!=='function')return;
  try{cwLive(!VC.live?'':VC.st==='speak'?'speak':VC.st==='listen'?'listen':(busy||VC.waitTurn||vcPending())?'think':'listen')}catch(e){}
}
// ---------- live screen (1.54000.0) ----------
var LV={on:false,hist:false,sig:'',poll:0,busy:false,pt:'',at:0};
// ghost click guard: time of the last press anywhere (capture phase). A click on the live screen whose press started BEFORE the screen opened is the release of the long-press on the mic, not a tap on the screen.
var LVG={dt:0};   // (no mousedown here: for a touch the browser sends mousedown AFTER the finger is lifted)
if(typeof document!=='undefined'&&document.addEventListener)['pointerdown','touchstart'].forEach(t=>document.addEventListener(t,()=>{LVG.dt=Date.now()},true));
const lvGhost=()=>!!LV.on&&LVG.dt>0&&LVG.dt<LV.at;   // the press that makes this click began before the screen opened
const lvq=id=>{try{return document.querySelector('#'+id)}catch(e){return null}};
function lvScroll(){const t=lvq('lvtr');if(t)t.scrollTop=t.scrollHeight}
// the line that is being spoken right now (partial text) or the hint "Bolo..."
function lvNow(text,ph){
  try{const n=lvq('lvnow');if(!n)return;n.textContent=text||'';if(n.classList&&n.classList.toggle)n.classList.toggle('ph',!!ph);lvScroll()}catch(e){}
}
// a finished line of the transcript: cls = lvu (him) | lva (Chaman) | lvn (app note)
function lvEntry(cls,text){
  try{
    const n=lvq('lvnow');if(!n||!n.insertAdjacentHTML)return;
    n.insertAdjacentHTML('beforebegin','<div class="'+cls+'">'+esc(text)+'</div>');
    const t=lvq('lvtr'),es=t&&t.querySelectorAll&&t.querySelectorAll('.lvu,.lva,.lvn');
    if(es)for(let i=0;i<es.length-12;i++)es[i].remove();
    lvScroll();
  }catch(e){}
}
function lvStat(){
  if(!LV.on)return;
  try{
    const el=lvq('lvst');if(!el)return;
    let t='';
    if(VC.st==='speak')t='Bol raha hu';
    else if(VC.st==='listen')t='Sun raha hu';
    else if(busy||VC.waitTurn)t=(typeof LN!=='undefined'&&LN&&LN.on&&LN.text)?LN.text:'Soch raha hu';
    else if(vcPending())t='Tumhare confirm ka wait';
    if(el.textContent!==t)el.textContent=t;
  }catch(e){}
}
// the newest pending confirm card of the chat, compact, with its buttons (a tap clicks the chat's own .abtn button, like the floating panel does)
function lvCard(){
  if(!LV.on)return;
  try{
    const el=lvq('lvcard');if(!el)return;
    let idx=-1;
    for(let k=H.length-1;k>=0&&k>=H.length-8;k--){const m=H[k];if(m&&m.confirm&&m.confirm.state==='pending'){idx=k;break}}
    const sig=idx<0?'':idx+':'+String(H[idx].content||'').length;
    if(sig===LV.sig)return;LV.sig=sig;
    if(idx<0){el.hidden=true;el.innerHTML='';return}
    const m=H[idx],c=m.confirm,lines=String(m.content||'').split('\n');
    const title=(lines.shift()||'').replace(/:\s*$/,'').trim()||'Confirm chahiye';
    const body=lines.filter(l=>!/^```/.test(l)).join('\n').replace(/\n{2,}/g,'\n').trim().slice(0,320);
    const lab=c.lab||(c.type==='sms'?'Bhejo':c.type==='termux'?'Chalao':'Call karo');
    const btns=(c.opts||[]).map((o,i)=>({l:(c.opts.length>1?lab+': '+o.name:lab).slice(0,28),o:String(i)}));
    btns.push({l:'Cancel',o:'x'});
    el.innerHTML='<div class="lvct">'+esc(title.slice(0,80))+'</div>'+(body?'<div class="lvcb">'+esc(body)+'</div>':'')
      +'<div class="lvbt">'+btns.map(b=>'<button type="button" class="lvb'+(b.o==='x'?' x':'')+'" data-m="'+idx+'" data-o="'+b.o+'">'+esc(b.l)+'</button>').join('')+'</div>';
    el.hidden=false;
  }catch(e){}
}
function lvShow(){
  try{
    const s=lvq('lvs');if(!s)return;
    LV.on=true;LV.at=Date.now();LV.sig='\u0000';LV.pt='';
    const t=lvq('lvtr');if(t&&t.querySelectorAll)t.querySelectorAll('.lvu,.lva,.lvn').forEach(e=>e.remove()); // fresh transcript for this live session
    lvNow('');
    if(s.classList&&s.classList.add)s.classList.add('on');
    if(s.setAttribute)s.setAttribute('aria-hidden','false');
    // phone Back closes the screen (live ends) instead of leaving the app
    if(!LV.hist&&typeof history!=='undefined'&&history.pushState){try{history.pushState({lv:1},'');LV.hist=true}catch(e){}}
    lvStat();lvCard();
  }catch(e){}
}
function lvHide(){
  try{
    LV.on=false;lvPollStop();
    const s=lvq('lvs');
    if(s){if(s.classList&&s.classList.remove)s.classList.remove('on');if(s.setAttribute)s.setAttribute('aria-hidden','true')}
    const c=lvq('lvcard');if(c){c.hidden=true;c.innerHTML=''}
    lvNow('');
    if(LV.hist){LV.hist=false;try{history.back()}catch(e){}}
  }catch(e){}
}
async function lvPollTick(){
  if(LV.busy||!LV.on)return;LV.busy=true;
  try{
    const r=await NV('partial'),t=String((r&&r.text)||'').trim();
    if(t&&t!==LV.pt&&VC.st==='listen'&&LV.poll){LV.pt=t;lvNow(t)}
  }catch(e){}
  LV.busy=false;
}
function lvPollStop(){if(LV.poll){clearInterval(LV.poll);LV.poll=0}}
// a listen started: hint + start reading the partial text. text = the final text when it ended ('' = nothing heard).
function lvListenBegin(){if(!LV.on)return;LV.pt='';lvNow('Bolo...',true);lvPollStop();LV.poll=setInterval(lvPollTick,200)}
function lvListenEnd(text){
  if(!LV.on)return;
  lvPollStop();
  if(text)lvEntry('lvu',text);
  lvNow('');
}
// what the live screen shows as Chaman's answer of the turn (the spoken text is the same cleaned text)
function lvReply(m){
  if(!LV.on||!m)return;
  if(m.err)lvEntry('lva',"Jawab nahi aaya. Chat me dekho.");
  else if(m.ui)lvEntry('lva','Widget chat me dikha diya.');
  else if(!m.info){const t=vcClean(m.content);lvEntry('lva',t||'Jawab chat me hai (code ya table).')}
}
if(typeof window!=='undefined'&&window.addEventListener)window.addEventListener('popstate',()=>{if(LV.hist){LV.hist=false;if(VC.live)vcLiveStop()}});
{const e=lvq('lvcard');if(e&&e.addEventListener)e.addEventListener('click',ev=>{
  const b=ev.target&&ev.target.closest&&ev.target.closest('.lvb');if(!b||lvGhost())return;
  const bt=document.querySelector('.abtn[data-m="'+Number(b.dataset.m)+'"][data-o="'+String(b.dataset.o).replace(/[^0-9x]/g,'')+'"]');
  if(bt&&bt.click)bt.click();
})}
{const e=lvq('lvx');if(e&&e.addEventListener)e.addEventListener('click',()=>{if(!lvGhost())vcLiveStop()})}
{const e=lvq('lvend');if(e&&e.addEventListener)e.addEventListener('click',()=>{if(!lvGhost())vcLiveStop()})}

function vcInfo(m){H.push({role:'assistant',content:m,by:'App',info:1});persist();render();lvEntry('lvn',m)}
function vcNote(m){if(VC.note)return;VC.note=true;vcInfo(m)}

// ---------- speak ----------
async function vcAutoVoice(k){
  if(VC.vid)return VC.vid;
  const r=await NV('elGet',{key:k,what:'voices'}),v=r&&r.items&&r.items[0];
  if(!v||!v.id)throw new Error('Account me koi voice nahi mili. Settings > Voice me voice chuno.');
  VC.vid=v.id;return VC.vid;
}
// one piece -> {path} (mp3 in the app cache). Keys rotate round-robin; 429 / 401 / other failures put that key on cooldown (shared cool[] with providers).
async function vcElFetch(text,c){
  const ks=vcKeys(c);if(!ks.length)throw new Error('ElevenLabs key nahi hai');
  const voice=c.voice||await vcAutoVoice(ks[0]);
  const n=ks.length,st=VC.ptr%n;let last='';
  for(let i=0;i<n;i++){
    const idx=(st+i)%n,k=ks[idx];
    if((cool[k]||0)>Date.now()){last='keys cooldown me';continue}
    try{const r=await NV('ttsFetch',{key:k,voice,model:c.model,speed:Number(c.speed)||1,text});VC.ptr=idx+1;return r}
    catch(e){const s=Number(e&&e.code);cool[k]=Date.now()+(s===429?60000:(s===401||s===403)?600000:15000);last=errMsg(e)}
  }
  throw new Error(last);
}
async function vcSpeak(text){
  const chunks=vcChunks(vcClean(text));if(!chunks.length)return;
  const c=vcCfg(),tok=++VC.tok;VC.note=false;VC.said=[];vcSt('speak');
  let el=c.engine!=='android'&&vcKeys(c).length>0;
  const fetchOf=i=>el?vcElFetch(chunks[i],c).catch(e=>({err:e})):Promise.resolve(null);
  try{
    let next=fetchOf(0);
    for(let i=0;i<chunks.length;i++){
      const r=await next;
      if(VC.tok!==tok){if(r&&r.path)NV('discard',{path:r.path}).catch(()=>{});return}
      if(r&&r.err){el=false;vcNote('ElevenLabs fail ('+vcWhy(r.err)+'), Android awaaz chali.')}
      next=i+1<chunks.length?fetchOf(i+1):null;   // prefetch: next piece downloads while this one plays
      let played=false;
      if(r&&r.path){try{await NV('play',{path:r.path});played=true}catch(e){if(VC.tok!==tok)return;el=false;vcNote('Audio play fail ('+vcWhy(e)+'), Android awaaz chali.')}}
      if(!played){
        if(VC.tok!==tok)return;
        await NV('speakAndroid',{text:chunks[i],lang:vcLang(chunks[i]),rate:Number(c.speed)||1});
      }
      if(VC.tok===tok)VC.said.push(chunks[i]);
    }
  }catch(e){if(VC.tok===tok)vcNote('Voice fail: '+vcWhy(e))}
  finally{if(VC.tok===tok)vcSt('idle')}
}
function vcStop(){VC.tok++;NV('stopSpeak').catch(()=>{});vcSt('idle')}

// ---------- voice V2 (1.55000.0): speak while the answer streams ----------
// providers.js feeds the text of a streaming answer (vqBegin / vqText / vqEnd). Every finished sentence goes to a queue that is spoken piece by piece
// (the next piece downloads from ElevenLabs while one plays), so the first sentence is heard long before the whole answer exists.
// One speech session per turn (s.my = VC.tok at the start; any VC.tok change = somebody cut the speech). vcTurnEnd asks vqTurnEnd whether the final answer
// was already spoken here; if not (answer came without streaming) the old whole-answer speak runs.
var VQ={on:false,raw:'',from:0,last:'',dirty:false,s:null};
function vqWanted(){const c=vcCfg();if(!c.on)return false;if(c.say==='off'&&!VC.live)return false;return c.say==='all'||!!VC.speakNext}
function vqBegin(){
  VQ.last='';
  if(!vqWanted()){VQ.on=false;return}
  if(VQ.on&&VQ.dirty&&VQ.s&&VQ.s.spoke){vcStop();VQ.s=null}   // the earlier attempt of this answer broke off: its speech is cut, this one speaks from its start
  VQ.on=true;VQ.raw='';VQ.from=0;VQ.dirty=false;
}
function vqText(d){if(!VQ.on)return;VQ.raw+=d;VQ.dirty=true;vqScan(false)}
function vqEnd(ok){if(!VQ.on)return;if(ok){vqScan(true);VQ.last=VQ.raw;VQ.dirty=false}}
// end index of the last finished sentence / line in raw (after from), or -1. Never inside an open ``` block, never a table row.
function vqCut(raw,from,min){
  let e=-1,m;const re=/[.!?\u0964]+["')\]]*(?=\s)|\n/g;re.lastIndex=from;
  while((m=re.exec(raw)))e=m.index+m[0].length;
  if(e<=from)return -1;
  const head=raw.slice(0,e);
  if((head.match(/```/g)||[]).length%2){const k=head.lastIndexOf('```');e=k>from?k:-1;if(e<0)return -1}
  // table rows (lines with a pipe) at the end wait until the table is complete (vcClean drops the whole table then)
  const seg=raw.slice(from,e);let end=seg.length;
  for(;;){
    const t=seg.slice(0,end).replace(/\n$/,''),k=t.lastIndexOf('\n'),line=t.slice(k+1);
    if(end>0&&line.indexOf('|')>=0)end=k+1;else break;
  }
  e=from+end;
  return e-from>=min?e:-1;   // too short for one piece: wait for more text (small pieces sound choppy and cost more requests)
}
function vqScan(final){
  const raw=VQ.raw,e=final?raw.length:vqCut(raw,VQ.from,(VQ.s&&VQ.s.spoke)?80:25);
  if(e<=VQ.from)return;
  const txt=vcClean(raw.slice(VQ.from,e));VQ.from=e;
  if(txt)vqPut(txt);
}
function vqPut(txt){
  let s=VQ.s;
  if(s&&VC.tok!==s.my)return;   // he cut the speech (mic tap / Stop): the rest of this turn stays silent
  if(!s){s=VQ.s={my:++VC.tok,q:[],fin:false,wake:null,tot:0,spoke:0,busy:false};VC.note=false;VC.said=[]}
  if(s.tot>=3000)return;
  vcChunks(txt,450,3000-s.tot).forEach(x=>{s.q.push({text:x,p:null});s.tot+=x.length;s.spoke++});
  if(s.wake){const w=s.wake;s.wake=null;w()}
  if(!s.busy){s.busy=true;vqRun(s).catch(()=>{}).then(()=>{s.busy=false})}
}
async function vqRun(s){
  const c=vcCfg(),my=s.my;let el=c.engine!=='android'&&vcKeys(c).length>0;
  const pre=()=>{if(!el)return;for(let i=0;i<Math.min(2,s.q.length);i++){const it=s.q[i];if(!it.p)it.p=vcElFetch(it.text,c).catch(e=>({err:e}))}};
  vcSt('speak');
  try{
    for(;;){
      if(VC.tok!==my)return;
      pre();
      const it=s.q.shift();
      if(!it){if(s.fin)break;await new Promise(r=>{s.wake=r});continue}   // wait for the next sentence or for the end of the turn
      const r=it.p?await it.p:null;
      if(VC.tok!==my){if(r&&r.path)NV('discard',{path:r.path}).catch(()=>{});return}
      if(r&&r.err){el=false;vcNote('ElevenLabs fail ('+vcWhy(r.err)+'), Android awaaz chali.')}
      pre();
      let played=false;
      if(r&&r.path){try{await NV('play',{path:r.path});played=true}catch(e){if(VC.tok!==my)return;el=false;vcNote('Audio play fail ('+vcWhy(e)+'), Android awaaz chali.')}}
      if(!played){if(VC.tok!==my)return;await NV('speakAndroid',{text:it.text,lang:vcLang(it.text),rate:Number(c.speed)||1})}
      if(VC.tok===my)VC.said.push(it.text);   // fully spoken (for the barge-in note)
    }
  }catch(e){if(VC.tok===my)vcNote('Voice fail: '+vcWhy(e))}
  finally{if(VC.tok===my)vcSt('idle')}
}
// the turn is over: no more text will come. true = nothing more to speak for this answer (already spoken here, cut by the user, or not speakable)
function vqTurnEnd(m){
  const s=VQ.s;VQ.on=false;VQ.dirty=false;VQ.s=null;
  if(!s||!s.spoke)return false;
  s.fin=true;if(s.wake){const w=s.wake;s.wake=null;w()}
  if(VC.tok!==s.my)return true;   // he cut the speech (mic tap / Stop): it must not start again
  if(!m||m.err||m.info||m.ui)return true;
  const lt=String(VQ.last||'').trim();
  return !!lt&&String(m.content||'').indexOf(lt)>=0;
}

// ---------- barge-in (1.56000.0): speak over Chaman and it stops ----------
// While Chaman speaks, the native BargeMonitor listens to the mic (echo-cancelled source) and BargeVad decides "someone talks over the voice".
// JS only polls it (70 ms). A hit: speech stops at once, a still-running answer is stopped, what he really heard is kept as the answer
// (m.barge = spoken text; aiText adds "[beech me roka gaya ...]" for the AI), and the mic opens (live mode: its loop does it, without the 450 ms wait).
var VB={on:false,n:0,tm:0,busy:false,warned:false};
const vbSens=()=>({off:0,low:1,normal:2,high:3})[vcCfg().barge]||0;
function vbStart(){
  if(VB.on||VC.noBarge||!vcCfg().on||!vbSens())return;
  VB.on=true;const my=++VB.n;
  NV('bargeStart',{sens:vbSens()}).then(r=>{
    if(!VB.on||VB.n!==my)return;   // stopped meanwhile: vbStop already sent bargeStop (the plugin runs calls in order)
    VB.aec=!!(r&&r.aec);VB.tm=setInterval(vbTick,70);
  }).catch(e=>{
    if(VB.n===my)VB.on=false;
    if(!VB.warned){VB.warned=true;vcNote('Beech me bolna chalu nahi hua: '+vcWhy(e)+'. Bolna normal chalega.')}
  });
}
function vbStop(){
  if(!VB.on)return;
  VB.on=false;VB.n++;
  if(VB.tm){clearInterval(VB.tm);VB.tm=0}
  NV('bargeStop').catch(()=>{});
}
async function vbTick(){
  if(VB.busy||!VB.on)return;VB.busy=true;
  try{const r=await NV('bargePoll');if(VB.on&&r&&r.hit)vcBarge()}catch(e){}
  VB.busy=false;
}
const vcSaid=()=>(VC.said||[]).join(' ').trim();
function vcBarge(){
  if(VC.st!=='speak'||VC.barging)return;
  VC.barging=true;
  const said=vcSaid(),was=busy;
  vbStop();
  vcStop();   // VC.tok changes: the speech worker ends, native speech stops, state idle
  VC.barged=true;
  logAdd('barge','Beech me bola, Chaman ruk gaya'+(was?' (jawab abhi likha ja raha tha)':''));
  if(was&&TURN){TURN.barge=true;stopTurn()}
  vcBargeMark(said,was);
  if(VC.live)VC.barging=false;else vcBargeListen();
}
function vcBargeMark(said,was){
  if(was)H.push({role:'assistant',content:said||'(kuch bola nahi gaya)',by:'Voice',barge:said});   // the answer was still being written: what he heard is the answer
  else for(let k=H.length-1;k>=0;k--){const x=H[k];if(x.role==='user')break;if(x.role==='assistant'&&!x.confirm&&!x.info&&!x.err){x.barge=said;break}}
  persist();render();
}
async function vcBargeListen(){
  for(let i=0;i<40&&busy;i++)await vcSleep(75);   // the stopped turn needs a moment to finish
  VC.barging=false;
  if(VC.live||VC.st!=='idle'||busy)return;
  VC.barged=false;
  await vcListen();
}
// "ruk" / "bas" / "chup": only stops Chaman (it already stopped), nothing is sent to the AI
const VC_STOPW=/^(ruk(o|\s?jao|\s?ja|\s?jaa)?|bas(\s(karo|kar|bhai|ho\sgaya))?|chup(\s(raho|kar|ho\sjao))?|stop|thehro|theher\sjao|\u0930\u0941\u0915\u094b|\u0930\u0941\u0915|\u0930\u0941\u0915\s\u091c\u093e\u0913|\u092c\u0938|\u092c\u0938\s\u0915\u0930\u094b|\u091a\u0941\u092a|\u091a\u0941\u092a\s\u0930\u0939\u094b|\u0920\u0939\u0930\u094b)$/i;
function vcStopWord(t){return VC_STOPW.test(String(t||'').toLowerCase().replace(/[.,!?\u0964"'-]+/g,' ').replace(/\s+/g,' ').trim())}

// ---------- listen ----------
function vcSend(t){
  const i=$('#in'),old=i.value,pend=PEND;
  PEND=[];i.value=t;VC.send=true;VC.speakNext=true;VC.waitTurn=true;VC.sentAt=Date.now();vcOrb();
  try{$('#f').dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}))}
  finally{i.value=old;PEND=pend;if(VC.send){VC.speakNext=false;VC.waitTurn=false}VC.send=false}
}
// one listen. Returns 'sent' | 'empty' (heard nothing) | 'cancel' | 'err' | 'busy'
async function vcListen(){
  if(busy)return 'busy';
  VC.tok++;NV('stopSpeak').catch(()=>{});
  vcSt('listen');lvListenBegin();
  let r=null;
  try{const c=vcCfg();r=await NV('listen',{lang:c.lang,pauseMs:Math.round((Number(c.pause)||1.8)*1000),partial:true,mute:c.beep!=='on'})}
  catch(e){
    vcSt('idle');lvListenEnd('');
    if(VC.live&&e&&e.code==='STT_8')return 'retry';   // the speech service was still busy from the last listen: try again, do not end live mode
    vcInfo(e&&e.code==='PERMISSION'?errMsg(e):'Mic: '+errMsg(e));return 'err'}
  vcSt('idle');
  let t=String((r&&r.text)||'').trim();
  // 1.54000.3: the recognizer often ends with NO_MATCH / an empty final result although it had already heard words (partial results).
  // The native side still holds the last partial text of this listen: use it instead of throwing the sentence away.
  if(!t&&r&&r.reason!=='cancelled'){try{const p=await NV('partial');t=String((p&&p.text)||'').trim()}catch(e){}}
  lvListenEnd(t);
  if(!t){if(!r||r.reason!=='cancelled'){if(!VC.live)vcInfo('Kuch suna nahi. Mic dabake saaf bolo.');return 'empty'}return 'cancel'}
  if(vcStopWord(t))return 'empty';   // 1.56000.0: a stop word is not a message
  if(busy)return 'busy';
  vcSend(t);return 'sent';
}
async function vcMic(){
  if(!vcCfg().on)return;
  if(VC.live){vcLiveStop();return}
  if(VC.st==='speak'){vcStop();return}
  if(VC.st==='listen'){NV('stopListen').catch(()=>{});return}
  await vcListen();
}

// ---------- live mode (1.53000.0): listen -> AI -> speak -> listen again, until he stops it ----------
const VC_QUIET_MS=120000;
const vcSleep=ms=>new Promise(r=>setTimeout(r,ms));
// waits for a quiet moment: AI finished, speech finished, no confirm card waiting for a tap, app visible. false = live was stopped meanwhile.
async function vcLiveQuiet(my){
  for(;;){
    if(!VC.live||VC.lt!==my)return false;
    if(VC.waitTurn&&!busy&&Date.now()-VC.sentAt>2500)VC.waitTurn=false;   // the message never became a turn
    const hid=typeof document!=='undefined'&&document.hidden;
    if(hid){if(!VC.hidAt)VC.hidAt=Date.now();else if(Date.now()-VC.hidAt>60000){vcInfo('Live mode band: app 1 minute background me rahi.');vcLiveStop();return false}}else VC.hidAt=0;
    if(!hid&&!busy&&!VC.waitTurn&&VC.st==='idle'&&!vcPending())return true;
    await vcSleep(200);
  }
}
async function vcLiveRun(my){
  VC.empty=0;VC.retry=0;VC.quietAt=0;
  while(VC.live&&VC.lt===my){
    if(!await vcLiveQuiet(my))return;
    if(VC.barged)VC.barged=false;else await vcSleep(450);   // the end of the spoken reply must not be heard as speech (after a barge-in the voice was cut, nothing to wait for)
    if(!VC.live||VC.lt!==my)return;
    if(busy||VC.st!=='idle'||vcPending())continue;
    if(!VC.quietAt)VC.quietAt=Date.now();   // silence clock starts when the mic is free again (AI think/speak time does not count)
    const r=await vcListen();
    if(!VC.live||VC.lt!==my)return;
    if(r==='retry'){if(++VC.retry>3){vcInfo('Live mode band: speech service busy hi rahi.');vcLiveStop();return}await vcSleep(600);continue}
    VC.retry=0;
    if(r==='sent')VC.quietAt=0;
    if(r==='err'){vcLiveStop();return}
    if(r==='cancel'){if(typeof document!=='undefined'&&document.hidden)continue;vcInfo('Live mode band: mic ne sunna khud cancel kar diya.');vcLiveStop();return}
    if(r==='empty'){   // 1.54000.2: silence alone does not end live mode (the recognizer times out after ~5-8 s); only ~2 minutes of nothing does
      if(Date.now()-VC.quietAt>=VC_QUIET_MS){vcInfo('Live mode band: 2 minute kuch suna nahi.');vcLiveStop();return}
      await vcSleep(600);   // never a tight loop if the recognizer fails fast
    }
    else if(r==='sent')VC.empty=0;
  }
}
function vcLiveStart(){
  if(!vcCfg().on||VC.live)return;
  VC.live=true;VC.empty=0;VC.quietAt=0;VC.waitTurn=false;VC.hidAt=0;
  const my=++VC.lt;
  if(VC.st==='speak')vcStop();
  lvShow();   // the AMOLED live screen (disc + transcript) opens before the first ring frame
  vcSt(VC.st);
  if(!VC.orbT)VC.orbT=setInterval(vcOrb,250);
  vcLiveRun(my).catch(()=>{if(VC.lt===my)vcLiveStop()});
}
function vcLiveStop(){
  if(!VC.live)return;
  VC.live=false;VC.lt++;VC.waitTurn=false;VC.hidAt=0;
  if(VC.orbT){clearInterval(VC.orbT);VC.orbT=0}
  NV('stopListen').catch(()=>{});
  lvHide();
  vcStop();   // speech off, state idle, mic button back to normal, ring gone
}
function vcLiveToggle(){VC.live?vcLiveStop():vcLiveStart()}
function vcOnStop(){if(TURN&&TURN.barge)return;if(VC.live)vcLiveStop();else if(VQ.s)vcStop()}   // the Stop button of a turn (chat.js)

// called by the submit handler (chat.js) for every real message: a new message cuts the old speech, and a mic message is marked for the voice hint
function vcOnSend(um){
  if(VQ.s){VQ.s.fin=true;if(VQ.s.wake){const w=VQ.s.wake;VQ.s.wake=null;w()}VQ.s=null}VQ.on=false;VQ.dirty=false;
  if(VC.live&&!VC.send)vcLiveStop();   // a typed message ends live mode
  if(VC.st==='speak')vcStop();
  if(VC.send){um.voice=1;VC.send=false}
}
// called when a turn ends (chat.js, next to bubTurnEnd)
function vcTurnEnd(){
  const c=vcCfg(),sp=VC.speakNext;VC.speakNext=false;VC.waitTurn=false;
  let m=null;
  for(let k=H.length-1;k>=0;k--){const x=H[k];if(x.role==='user')break;if(x.role==='assistant'&&!x.confirm&&!x.imgp){m=x;break}}
  lvReply(m);
  const cut=!!(m&&m.barge!=null),done=vqTurnEnd(m);
  if(done||cut)return;   // 1.55000.0: spoken while it streamed. 1.56000.0: or he talked over it, then it is not spoken again
  if(!c.on||(c.say==='off'&&!VC.live)||!(c.say==='all'||sp))return;
  if(!m||m.err||m.info||m.ui)return;
  vcSpeak(m.content).catch(()=>{});
}

// ---------- Settings > Voice ----------
function vcSettingsHtml(){
  const c=vcCfg(),n=vcKeys(c).length;
  const opt=(v,l)=>'<option value="'+v+'">'+l+'</option>';
  return'<details class="sec"><summary><span class="st">Voice (mic + awaaz)</span><span class="sb">'+(c.on?(n?'ElevenLabs':'Android'):'Off')+'</span></summary><div class="sbd">'
   +'<label>Voice</label><select id="vc_on">'+opt('on','On: mic button aur bolna')+opt('off','Off')+'</select>'
   +'<label>Reply kab bole</label><select id="vc_say">'+opt('mic','Sirf mic se bheje message ka')+opt('all','Har reply')+opt('off','Kabhi nahi')+'</select>'
   +'<label>Awaaz engine</label><select id="vc_eng">'+opt('eleven','ElevenLabs (fail ho to Android)')+opt('android','Sirf Android')+'</select>'
   +'<label>ElevenLabs keys (comma ya nayi line se alag; Keys import file se bhi aa sakti hain)</label><textarea id="vc_keys" style="min-height:64px" autocomplete="off" autocapitalize="off" spellcheck="false">'+esc(c.keys)+'</textarea>'
   +'<label>Model id</label><input id="vc_model" value="'+esc(c.model)+'" autocapitalize="off" spellcheck="false">'
   +'<label>Voice id (khaali = account ki pehli voice)</label><input id="vc_voice" value="'+esc(c.voice)+'" autocapitalize="off" spellcheck="false">'
   +'<button type="button" class="btn ghost" id="vc_lm">Models ki list (asli call)</button><button type="button" class="btn ghost" id="vc_lv">Voices ki list (asli call)</button><div id="vc_list"></div>'
   +'<label>Speed (0.7 se 1.2)</label><input id="vc_speed" type="number" min="0.7" max="1.2" step="0.05" value="'+esc(String(c.speed))+'">'
   +'<label>Bolne ki bhasha (mic)</label><select id="vc_lang">'+opt('hi-IN','Hindi + English (hi-IN)')+opt('en-IN','English (en-IN)')+'</select>'
   +'<label>Ruk-ke bolne par kitna wait (sunna kab khatam maane)</label><select id="vc_pause">'+opt('1.2','Chhota (1.2 sec)')+opt('1.8','Normal (1.8 sec)')+opt('2.6','Lamba (2.6 sec)')+'</select>'
   +'<label>Beech me bolna (Chaman bol raha ho tab tum bolo to wo ruk jaye)</label><select id=\"vc_barge\">'+opt('off','Off')+opt('low','Kam (aaram se bolna padega)')+opt('normal','Normal')+opt('high','Zyada (halki awaaz par bhi)')+'</select>'
   +'<label>Mic ki beep</label><select id="vc_beep">'+opt('mute','Sunte waqt band')+opt('on','Rehne do')+'</select>'
   +'<button type="button" class="btn" id="vc_test">Awaaz test karo</button><p class="hint" id="vc_msg">Mic ko lamba dabao = Live mode (alag AMOLED screen: gol + live transcript; sunna, jawab, bolna, phir dobara sunna). Pause/beep ka asar Google speech service par bhi nirbhar hai. Test form ki abhi ki values se chalta hai (Save zaroori nahi). Model/voice ka naam yaad se nahi, list dabake asli account se chuno.</p>'
   +'</div></details>';
}
function vcForm(){
  const g=id=>{const e=$('#'+id);return e?e.value:''};
  const sp=parseFloat(g('vc_speed'));
  return{on:g('vc_on')!=='off',say:g('vc_say')||'mic',engine:g('vc_eng')==='android'?'android':'eleven',keys:g('vc_keys').split(/[\s,]+/).filter(Boolean).join(', '),
    model:g('vc_model').trim()||VC_DEF.model,voice:g('vc_voice').trim(),speed:isFinite(sp)?Math.max(0.7,Math.min(1.2,sp)):1,lang:g('vc_lang')==='en-IN'?'en-IN':'hi-IN',
    pause:[1.2,1.8,2.6].indexOf(parseFloat(g('vc_pause')))>=0?parseFloat(g('vc_pause')):1.8,beep:g('vc_beep')==='on'?'on':'mute',barge:['off','low','normal','high'].indexOf(g('vc_barge'))>=0?g('vc_barge'):'normal'};
}
function vcRead(){if(!$('#vc_on'))return;S.vc=vcForm();VC.vid='';vcMicShow();if(!vcCfg().on)vcLiveStop()}
function vcMicShow(){const b=$('#micb');if(b)b.hidden=!vcCfg().on}
function vcBind(){
  if(!$('#vc_on'))return;
  const c=vcCfg();
  $('#vc_on').value=c.on?'on':'off';$('#vc_say').value=c.say;$('#vc_eng').value=c.engine==='android'?'android':'eleven';$('#vc_lang').value=c.lang;$('#vc_pause').value=String(c.pause);$('#vc_beep').value=c.beep==='on'?'on':'mute';$('#vc_barge').value=['off','low','normal','high'].indexOf(c.barge)>=0?c.barge:'normal';
  const msg=t=>{$('#vc_msg').textContent=t};
  const pick=(what)=>{
    const f=vcForm(),k=vcKeys(f)[0];
    if(!k){msg('Pehle ElevenLabs key daalo.');return}
    msg('List aa rahi hai...');
    NV('elGet',{key:k,what}).then(r=>{
      const it=(r&&r.items)||[];
      if(!it.length){$('#vc_list').innerHTML='';msg('Kuch nahi mila.');return}
      $('#vc_list').innerHTML=it.map(x=>'<button type="button" class="btn ghost vcp" data-w="'+what+'" data-id="'+esc(x.id)+'">'+esc(x.name||x.id)+(x.info?' ('+esc(x.info)+')':'')+'</button>').join('');
      $('#vc_list').onclick=e=>{const b=e.target.closest&&e.target.closest('.vcp');if(!b)return;$(b.dataset.w==='models'?'#vc_model':'#vc_voice').value=b.dataset.id;msg('Chuna: '+b.dataset.id+'. Ab Save dabao.')};
      msg(it.length+' mile. Tap karke chuno.');
    }).catch(e=>msg('List fail: '+vcWhy(e)));
  };
  $('#vc_lm').onclick=()=>pick('models');
  $('#vc_lv').onclick=()=>pick('voices');
  $('#vc_test').onclick=async()=>{
    const f=Object.assign(vcCfg(),vcForm());
    msg('Test chal raha hai...');
    const prev=S.vc;S.vc=f;VC.note=false;VC.noBarge=true;
    try{
      await vcSpeak('Namaste, main Chaman hu. Ye meri awaaz ka test hai.');
      msg(VC.note?'Test ho gaya, par ElevenLabs fail hua. Chat me wajah likhi hai (Settings band karke dekho).':(f.engine==='android'||!vcKeys(f).length?'Android awaaz chali.':'ElevenLabs awaaz chali.'));
    }catch(e){msg('Test fail: '+vcWhy(e))}
    S.vc=prev;VC.noBarge=false;
  };
}
{const b=$('#micb');if(b){
  // tap = one listen (as before), long press = Live mode on / off
  let lp=0,fired=false;const clr=()=>{if(lp){clearTimeout(lp);lp=0}};
  if(b.addEventListener){
    b.addEventListener('pointerdown',()=>{fired=false;clr();lp=setTimeout(()=>{lp=0;fired=true;vcLiveToggle()},550)});
    ['pointerup','pointercancel','pointerleave'].forEach(t=>b.addEventListener(t,clr));
    b.addEventListener('contextmenu',e=>{if(e&&e.preventDefault)e.preventDefault()});
  }
  b.onclick=()=>{if(fired){fired=false;return}vcMic()};
  vcSt('idle');vcMicShow()}}
