// 1.63000.0: custom providers. Run: cd www && node ../tests/sim-cprov.js
// Real calls are mocked: fetch (normal path) and the native Stream plugin (open / poll / close).
const vm=require('vm'),fs=require('fs');
const els={},handlers={};
const mk=sel=>{const o={value:'',style:{},dataset:{},options:[],innerHTML:'',classList:{add(){},remove(){},toggle(){},contains(){return false}},addEventListener(t,f){handlers[sel+':'+t]=f},insertAdjacentHTML(){},querySelector(){return mk('x')},querySelectorAll(){return[]},closest(){return null},appendChild(){},remove(){},select(){},click(){},set onclick(f){handlers[sel+':click']=f},get onclick(){return handlers[sel+':click']},set onchange(f){},set oninput(f){},scrollHeight:0,scrollTop:0,disabled:false,textContent:'',children:[],setAttribute(){},getAttribute(){return null}};return o};
const doc={querySelector:s=>els[s]||(els[s]=mk(s)),createElement:()=>mk('c'),body:mk('body'),documentElement:{dataset:{}},addEventListener(){}};
const store={};let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('PASS',m)}else{fail++;console.log('FAIL',m)}};
const calls=[],stream=[];let fetchRes=null,streamOpen=null,streamLines=[];
const ctx={document:doc,localStorage:{getItem:k=>store[k]||null,setItem:(k,v)=>{store[k]=v}},matchMedia:()=>({matches:true,addEventListener(){}}),navigator:{},console,setTimeout:(f,ms)=>setTimeout(f,Math.min(ms,3)),clearTimeout,URL,Image:function(){},
 fetch:async(u,o)=>{calls.push({u,h:o.headers,b:JSON.parse(o.body)});const r=fetchRes;if(r.status!==200)return{ok:false,status:r.status,text:async()=>r.body||'err',json:async()=>({})};return{ok:true,status:200,json:async()=>({choices:[{message:r.msg}]}),text:async()=>''}}};
ctx.window=ctx;
ctx.Capacitor={nativePromise:async(pl,m,o)=>{
  if(pl==='Stream'){stream.push({m,o});
    if(m==='open')return streamOpen||{status:200,id:'s1'};
    if(m==='poll'){const l=streamLines;streamLines=[];return{lines:l,done:true}}
    return{}}
  return{}}};
vm.createContext(ctx);
for(const f of ['prompts','core','status','providers','chat','settings','attach','keys','helpers','phone','tools','termux','workspace','files','notes','slash','fast','intents','termuxapi','runner','imagegen','rules','log','sched','main'])
  try{vm.runInContext(fs.readFileSync('js/'+f+'.js','utf8'),ctx,{filename:f+'.js'})}catch(e){if(f==='sched'||f==='main')console.log('(load note '+f+': '+e.message.slice(0,60)+')');else throw e}
const ev=c=>vm.runInContext(c,ctx);
(async()=>{
 // ---- 1. P is built from S.cp; bad entries are dropped
 ev("S.cp=[{id:'cp_a',name:'MyAI',url:'https://my.example.com/v1/chat/completions',model:'m1',stream:false},{id:'cp_b',name:'Plain',url:'http://insecure.example.com/x',model:'m2'},{id:'cp_c',name:'NoModel',url:'https://x.example.com/v1',model:''},{id:'cp_d',name:'Fast',url:'https://fast.example.com/v1/chat/completions',model:'m4',stream:true}];S.keys.cp_a='ka1, ka2';S.keys.cp_d='kd1';cpSync();");
 ok(ev("P.filter(p=>p.cu).map(p=>p.id).join()")==='cp_a,cp_d','only valid https+model entries become providers: '+ev("P.filter(p=>p.cu).map(p=>p.id).join()"));
 ok(ev("cpUrlOk('https://a.b/c')&&!cpUrlOk('http://a.b')&&!cpUrlOk('https://')&&!cpUrlOk('ftp://a.b')&&!cpUrlOk('https://a b')"),'cpUrlOk: https only');
 ev("cpSync();cpSync();");ok(ev("P.filter(p=>p.cu).length")===2,'cpSync twice does not duplicate');
 ok(ev("P.slice(0,8).every(p=>!p.cu)"),'built-ins keep their place');
 // ---- 2. order: built-ins first, custom last; chosen custom goes first
 ev("S.prov='auto';");
 const o1=ev("provOrder().map(p=>p.id).join()");
 ok(/mistral,cp_a,cp_d$/.test(o1),'auto order: custom after Mistral: '+o1);
 ev("S.prov='cp_d';");ok(ev("provOrder()[0].id")==='cp_d','chosen custom provider is first');
 ev("S.prov='auto';");
 ok(ev("provName('cp_a')")==='MyAI','provName shows the custom name');
 // ---- 3. normal call: url, Bearer key, model; no Stream plugin used
 fetchRes={status:200,msg:{role:'assistant',content:'Namaste'}};
 let r=await ev("callOpenAI(P.find(p=>p.id==='cp_a'),[{role:'user',content:'hi'}])");
 ok(r==='Namaste','custom provider answers: '+r);
 ok(calls[0].u==='https://my.example.com/v1/chat/completions'&&calls[0].h.Authorization==='Bearer ka1'&&calls[0].b.model==='m1','url + Bearer key + model sent');
 ok(!calls[0].b.stream&&stream.length===0,'streaming Off: plain request, no Stream plugin');
 // key rotation on 401 uses the next key
 calls.length=0;let n=0;
 ctx.fetch=async(u,o)=>{calls.push({u,h:o.headers,b:JSON.parse(o.body)});n++;return n===1?{ok:false,status:401,text:async()=>'bad key',json:async()=>({})}:{ok:true,status:200,json:async()=>({choices:[{message:{role:'assistant',content:'second key ok'}}]}),text:async()=>''}};
 r=await ev("callOpenAI(P.find(p=>p.id==='cp_a'),[{role:'user',content:'hi'}])");
 ok(r==='second key ok'&&calls[1].h.Authorization==='Bearer ka2','401 on first key -> second key');
 // tools 400 -> noTools error (agent loop then retries without tools)
 ctx.fetch=async(u,o)=>({ok:false,status:400,text:async()=>'tools not supported',json:async()=>({})});
 let e=null;try{await ev("callOpenAI(P.find(p=>p.id==='cp_a'),[{role:'user',content:'hi'}],'',[{type:'function',function:{name:'x',parameters:{}}}])")}catch(x){e=x}
 ok(!!(e&&e.noTools===true),'tools 400 -> noTools (loop retries without tools), like built-ins');
 // ---- 4. streaming On provider uses the native Stream plugin
 stream.length=0;streamLines=['{"choices":[{"delta":{"content":"Hel"}}]}','{"choices":[{"delta":{"content":"lo"}}]}','[DONE]'];
 ev("TURN={stop:false}");
 r=await ev("callOpenAI(P.find(p=>p.id==='cp_d'),[{role:'user',content:'hi'}])");
 const op=stream.find(x=>x.m==='open');
 ok(r==='Hello'&&op&&op.o.url==='https://fast.example.com/v1/chat/completions'&&/Bearer kd1/.test(op.o.headers.Authorization),'streaming On custom: SSE assembled through Stream plugin: '+r);
 ev("TURN=null");
 // ---- 5. cpTest
 ctx.fetch=async(u,o)=>{calls.push({u,h:o.headers,b:JSON.parse(o.body)});const r=fetchRes;if(r.status!==200)return{ok:false,status:r.status,text:async()=>r.body||'err',json:async()=>({})};return{ok:true,status:200,json:async()=>({choices:[{message:r.msg}]}),text:async()=>''}};
 let t=await ev("cpTest({url:'http://x.com',model:'m',stream:false},'k')");ok(!t.ok&&/https/.test(t.t),'test: http refused: '+t.t);
 t=await ev("cpTest({url:'https://x.com/v1',model:'',stream:false},'k')");ok(!t.ok&&/Model/.test(t.t),'test: model missing');
 t=await ev("cpTest({url:'https://x.com/v1',model:'m',stream:false},'')");ok(!t.ok&&/key/i.test(t.t),'test: key missing');
 fetchRes={status:200,msg:{role:'assistant',content:'4'}};
 t=await ev("cpTest({url:'https://x.com/v1',model:'m',stream:false},'sekret-key')");ok(t.ok&&/OK/.test(t.t)&&/4/.test(t.t),'test: real call ok: '+t.t);
 fetchRes={status:401,body:'invalid key sekret-key'};
 t=await ev("cpTest({url:'https://x.com/v1',model:'m',stream:false},'sekret-key')");ok(!t.ok&&/401/.test(t.t)&&t.t.indexOf('sekret-key')<0,'test: 401 shown, key never echoed: '+t.t);
 fetchRes={status:404,body:'no'};t=await ev("cpTest({url:'https://x.com/v1',model:'m',stream:false},'k')");ok(/URL ya model/.test(t.t),'test: 404 hint');
 fetchRes={status:200,msg:{role:'assistant',content:''}};t=await ev("cpTest({url:'https://x.com/v1',model:'m',stream:false},'k')");ok(!t.ok&&/khali/.test(t.t),'test: empty reply is not OK');
 stream.length=0;streamLines=['{"choices":[{"delta":{"content":"4"}}]}','[DONE]'];
 t=await ev("cpTest({url:'https://x.com/v1',model:'m',stream:true},'k')");ok(t.ok&&/stream/.test(t.t),'test: streaming path: '+t.t);
 streamOpen={status:401,body:'nope'};t=await ev("cpTest({url:'https://x.com/v1',model:'m',stream:true},'k')");ok(!t.ok&&/401/.test(t.t),'test: streaming 401');streamOpen=null;
 // ---- 6. /provider by name
 ev("H.length=0;setProv('myai')");ok(ev("S.prov")==='cp_a','/provider myai picks the custom provider by name');
 ev("setProv('')");ok(/MyAI/.test(ev("H[H.length-1].content"))&&!/cp_a/.test(ev("H[H.length-1].content")),'/provider list shows names, not ids');
 ev("setProv('groq')");ok(ev("S.prov")==='groq','built-in still works');ev("S.prov='auto'");
 // ---- 7. Settings: draft -> cpRead -> cpApply
 const h=ev("cpHtml()");
 ok(/Custom providers/.test(h)&&/id="k_cp_a"/.test(h)&&/id="cp_t_0"/.test(h)&&/Provider jodo/.test(h),'settings section renders cards + Add + Test');

 // draft cards as the DOM would hold them (cpRead reads them through cpGrab)
 const card=(i,id,n,u,m,st,k)=>{els['#cp_n_'+i]={value:n};els['#cp_u_'+i]={value:u};els['#cp_m_'+i]={value:m};els['#cp_s_'+i]={value:st?'on':'off'};els['#k_'+id]={value:k}};
 const GOOD='https://my.example.com/v1/chat/completions';
 ev("CPD=[{id:'cp_a'},{id:'cp_e'}]");
 card(0,'cp_a','MyAI',GOOD,'m1',false,'ka1');card(1,'cp_e','','','',false,'');
 let c=ev("cpRead()");ok(c&&c.out&&c.out.length===1&&c.out[0].id==='cp_a','empty new card is dropped, filled one kept');
 card(1,'cp_e','','https://q.com/v1','mm',false,'k');c=ev("cpRead()");ok(c.err&&/naam/.test(c.err),'name missing -> error: '+c.err);
 card(1,'cp_e','Two','http://q.com/v1','mm',false,'k');c=ev("cpRead()");ok(c.err&&/https/.test(c.err),'http url -> error');
 card(1,'cp_e','Two','https://q.com/v1','','false','k');c=ev("cpRead()");ok(c.err&&/model/.test(c.err),'model missing -> error');
 card(1,'cp_e','Groq','https://q.com/v1','mm',false,'k');c=ev("cpRead()");ok(c.err&&/naam/.test(c.err),'name equal to a built-in provider -> error');
 card(1,'cp_e','myai','https://q.com/v1','mm',false,'k');c=ev("cpRead()");ok(c.err&&/naam/.test(c.err),'duplicate custom name (case-insensitive) -> error');
 card(1,'cp_e','Two','https://q.com/v1','mm',true,'kk1, kk2');c=ev("cpRead()");
 ok(c.out&&c.out.length===2&&c.out[1].stream===true&&c.out[1].keys==='kk1, kk2','valid draft: 2 providers, streaming + keys kept');
 // apply: S.cp, keys, P, and removed ones disappear
 ev("S.prov='cp_d';S.vision={provider:'cp_d',model:'vv'};");
 ev("cpApply("+JSON.stringify(c.out)+")");
 ok(ev("S.cp.length")===2&&ev("S.keys.cp_e")==='kk1, kk2'&&ev("P.filter(p=>p.cu).map(p=>p.id).join()")==='cp_a,cp_e','apply: S.cp, keys and P updated');
 ok(ev("S.keys.cp_d")===undefined,'removed provider: its keys are deleted');
 ok(ev("S.prov")==='auto'&&ev("S.vision.provider")==='openrouter','removed provider was the chosen/vision one -> back to Auto / OpenRouter');
 ok(ev("JSON.stringify(S.cp).indexOf('kk1')")<0,'keys are not stored inside S.cp');
 ev("S.vision={provider:'cp_e',model:'vv'};cpApply([])");
 ok(ev("S.cp.length")===0&&ev("P.every(p=>!p.cu)"),'delete all custom providers');
 // 5 max
 ev("S.cp=[1,2,3,4,5,6,7].map(n=>({id:'cp_x'+n,name:'N'+n,url:'https://a.b/'+n,model:'m'}));cpSync();");
 ok(ev("P.filter(p=>p.cu).length")===5,'max 5 custom providers');
 ev("S.cp=[{id:'cp_a',name:'MyAI',url:'"+GOOD+"',model:'m1',stream:false}];S.keys.cp_a='ka1, ka2';cpSync();");
 // key import by provider name
 const o=ev("parseKeys('MyAI: abcdefghij12345\\nGROQ_KEY=gsk_aaaaaaaaaa')");
 ok(o.keys.cp_a&&o.keys.cp_a[0]==='abcdefghij12345'&&o.keys.groq,'key import: label with the custom name fills that provider');
 // phone's AI schedules see the custom provider (https only, keys passed)
 if(ev("typeof schAiCfg")==='function'){const cfg=ev("schAiCfg()");const x=cfg.find(q=>q.id==='cp_a');ok(!!x&&x.url===GOOD&&x.keys.length===2&&x.model==='m1','AI schedule config includes the custom provider')}
 // Settings page: custom section + vision dropdown
 try{ev("sheet()");const html=els['#sbody'].innerHTML;ok(/Custom providers/.test(html)&&/<option value="cp_a">MyAI<\/option>/.test(html),'Settings sheet: Custom providers section + vision dropdown lists MyAI');ok(html.split('id="k_cp_a"').length===2,'custom key box drawn once (built-in loop skips custom)')}catch(e){ok(false,'sheet() threw: '+e.message)}
 // ---- finish
 console.log('pass='+pass+' fail='+fail);process.exit(fail?1:0);
})().catch(e=>{console.log('CRASH',e&&e.stack||e);process.exit(1)});
