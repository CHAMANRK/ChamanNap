const vm=require('vm'),fs=require('fs');
const els={},handlers={};
const mk=sel=>{const o={value:'',style:{},dataset:{},options:[],classList:{add(){},remove(){},toggle(){}},addEventListener(t,f){handlers[sel+':'+t]=f},insertAdjacentHTML(){},querySelector(){return mk('x')},closest(){return null},appendChild(){},remove(){},select(){},click(){},set onclick(f){handlers[sel+':click']=f},set onchange(f){},scrollHeight:0,scrollTop:0,disabled:false,textContent:''};
 let h='';Object.defineProperty(o,'innerHTML',{get(){return h},set(v){h=v;if(sel==='#prov')o.options=v.split('<option').slice(1)}});return o};
const doc={querySelector:s=>els[s]||(els[s]=mk(s)),createElement:()=>mk('c'),body:mk('body'),documentElement:{dataset:{}}};
const store={};let n=0;const log=[],bodies=[];let reads=0;
const tc=(id,name,args)=>({id,type:'function',function:{name,arguments:JSON.stringify(args)}});
const script=[
 [tc('1','run_flow',{name:'wa_send_hi',steps:[{do:'open_url',uri:'https://example.com/?q={text}',text:'secret hello'},{do:'click',text:'Next'},{do:'type',text:'abc-secret-777'}]})],
 [tc('2','run_recipe',{name:'wa_send_hi',params:{p1:'hii',p2:'xyz'}})],
 [tc('3','run_recipe',{name:'wa_send_hi'})],
 [tc('4','run_recipe',{name:'nahi_hai'})],
 [tc('5','screen_click',{id:99})],
 [tc('6','run_flow',{name:'one',steps:[{do:'wait',seconds:1}]})],
 'Ho gaya.'];
const ctx={document:doc,localStorage:{getItem:k=>store[k]||null,setItem:(k,v)=>{store[k]=v}},matchMedia:()=>({matches:true,addEventListener(){}}),navigator:{},console,setTimeout:(f,ms)=>setTimeout(f,Math.min(ms,5)),clearTimeout,URL,Image:function(){},
 fetch:async(u,o)=>{bodies.push(o&&o.body||'');const s=script[n++];const msg=typeof s==='string'?{role:'assistant',content:s}:{role:'assistant',content:null,tool_calls:s};return{ok:true,status:200,json:async()=>({choices:[{message:msg}]}),text:async()=>''}}};
ctx.window=ctx;
const seq={A:{pkg:'com.app',items:[{i:1,k:'TextView',t:'Welcome'},{i:2,k:'EditText',f:'e',t:'Name'},{i:3,k:'Button',f:'c',t:'Next'}]},
 B:{pkg:'com.app',items:[{i:1,k:'TextView',t:'Step two'},{i:5,k:'Button',f:'c',t:'Go'}]},
 PIN:{pkg:'com.app',items:[{i:1,k:'TextView',t:'Enter PIN'},{i:2,k:'EditText',f:'e',t:'[password field]'}]}};
let cur='A',acts=0;const actLog=[];
ctx.Capacitor={nativePromise:async(pl,m,o)=>{log.push(pl+'.'+m);
 if(m==='activity')return{count:0,kbd:false,done:true};
 if(m==='read'){reads++;return seq[cur]}
 if(m==='click'){if(o.id===99){const e=new Error('element nahi mila');e.code='NOT_FOUND';throw e}acts++;actLog.push('click');if(o.text==='Next')cur='B';else if(o.id===5)cur='B';else if(o.text==='Pay')cur='PIN';return{label:o.text||'Go'}}
 if(m==='type'){actLog.push('type');return{}}
 if(m==='scroll'){actLog.push('scroll');return{}}
 if(m==='key'){actLog.push('key:'+o.key);if(o.key==='back')cur='A';return{ok:o.key!=='enter'}}
 return{}}};
vm.createContext(ctx);
for(const f of ['prompts','core','status','providers','chat','settings','attach','keys','helpers','phone','tools','termux','workspace','files','notes','slash','fast','intents','termuxapi','runner','rules','log','main'])vm.runInContext(fs.readFileSync('js/'+f+'.js','utf8'),ctx,{filename:f+'.js'});
(async()=>{
 vm.runInContext("S.keys.groq='gsk_t';S.prov='groq';",ctx);
 els['#in'].value='whatsapp me hii bhejo';
 await handlers['#f:submit']({preventDefault(){}});
 const last=JSON.parse(bodies[bodies.length-1]);
 const tr=last.messages.filter(m=>m.role==='tool').map(m=>String(m.content));
 let p=0,f=0;const ok=(c,n)=>{if(c)p++;else{f++;console.log('FAIL',n)}if(c)console.log('PASS',n)};
 ok(tr.length===6,'6 tool results ('+tr.length+')');
 ok(/Recipe "wa_send_hi" save ho gayi/.test(tr[0])&&/run_recipe/.test(tr[0]),'recipe saved after a good run_flow with name ('+tr[0].slice(0,120).replace(/\n/g,' ')+')');
 const rc=vm.runInContext("JSON.stringify(RCP)",ctx);
 ok(!/secret/.test(rc),'typed text and message not stored');
 ok(/\{p1\}/.test(rc)&&/\{p2\}/.test(rc)&&!/\{p3\}/.test(rc),'placeholders stored');
 ok(/Recipe "wa_send_hi" chali/.test(tr[1])&&/AI ke bina/.test(tr[1]),'run_recipe runs');
 ok(/params chahiye: p1/.test(tr[2]),'missing params asked');
 ok(/Recipe nahi mili/.test(tr[3]),'unknown recipe');
 ok(/Fail: /.test(tr[4])&&/SCREEN DATA/.test(tr[4])&&/id\|type\|flags/.test(tr[4]),'failed screen_click returns the screen');
 ok(!/save ho gayi/.test(tr[5]),'1-step flow not saved');
 ok(vm.runInContext("TOOLS.find(t=>t.function.name==='run_recipe').function.description.includes('wa_send_hi(p1=message text')",ctx),'run_recipe description lists saved recipes');
 ok(vm.runInContext("RCP.wa_send_hi.uses===1",ctx),'uses counted');
 // stale recipe: 2 fails in a row removes it
 vm.runInContext("RCP.wa_send_hi.steps.splice(1,0,{do:'click',text:'Nowhere',timeout_s:2})",ctx);
 const lg=vm.runInContext("logTool('run_recipe',{name:'wa_send_hi',params:{p1:'secret hello',p2:'abc-secret-777'}})+' | '+logTool('run_flow',{steps:[{do:'type',text:'abc-secret-777'}]})",ctx);
 ok(!/secret/.test(lg)&&/run_recipe wa_send_hi \(2 params\)/.test(lg),'log: recipe name + param count only, no typed text ('+lg+')');
 ok(vm.runInContext("(SCR_TURN=H.filter(m=>m.role==='user').length,rulesBlock().includes('screen_read once'))",ctx),'screen rules stay on after a screen tool ran');
 console.log(p+' pass, '+f+' fail');
})().catch(e=>{console.error('ERR',e);process.exit(1)});
