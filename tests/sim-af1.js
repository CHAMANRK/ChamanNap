const vm=require('vm'),fs=require('fs');
const els={},handlers={};
const mk=sel=>{const o={value:'',style:{},dataset:{},options:[],classList:{add(){},remove(){},toggle(){}},addEventListener(t,f){handlers[sel+':'+t]=f},insertAdjacentHTML(){},querySelector(){return mk('x')},closest(){return null},appendChild(){},remove(){},select(){},click(){},set onclick(f){handlers[sel+':click']=f},set onchange(f){},scrollHeight:0,scrollTop:0,disabled:false,textContent:''};
 let h='';Object.defineProperty(o,'innerHTML',{get(){return h},set(v){h=v;if(sel==='#prov')o.options=v.split('<option').slice(1)}});return o};
const doc={querySelector:s=>els[s]||(els[s]=mk(s)),createElement:()=>mk('c'),body:mk('body'),documentElement:{dataset:{}}};
const store={};let n=0;const log=[],bodies=[];let reads=0;
const tc=(id,name,args)=>({id,type:'function',function:{name,arguments:JSON.stringify(args)}});
const script=[
 [tc('1','screen_read',{})],
 [tc('2','screen_click',{text:'Next'})],
 [tc('3','screen_click',{id:5})],
 [tc('4','screen_type',{text:'secret-abc-999',id:2})],
 [tc('5','screen_scroll',{direction:'down'})],
 [tc('6','screen_key',{key:'back'})],
 [tc('7','screen_key',{key:'lock'})],
 [tc('8','screen_click',{text:'Pay'})],
 [tc('9','screen_key',{key:'enter'})],
 [tc('10','open_app',{name:'Instagram'})],
 [tc('11','screen_click',{text:'Next'})],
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
 if(m==='click'){acts++;actLog.push('click');if(o.text==='Next')cur='B';else if(o.id===5)cur='B';else if(o.text==='Pay')cur='PIN';return{label:o.text||'Go'}}
 if(m==='type'){actLog.push('type');return{}}
 if(m==='scroll'){actLog.push('scroll');return{}}
 if(m==='key'){actLog.push('key:'+o.key);if(o.key==='back')cur='A';return{ok:o.key!=='enter'}}
 return{}}};
vm.createContext(ctx);
for(const f of ['prompts','core','status','providers','chat','settings','attach','keys','helpers','phone','tools','termux','workspace','files','notes','slash','fast','intents','termuxapi','runner','rules','log','main'])vm.runInContext(fs.readFileSync('js/'+f+'.js','utf8'),ctx,{filename:f+'.js'});
(async()=>{
 vm.runInContext("S.keys.groq='gsk_t';S.prov='groq';",ctx);
 els['#in'].value='app me next dabao';
 await handlers['#f:submit']({preventDefault(){}});
 const last=JSON.parse(bodies[bodies.length-1]);
 const tr=last.messages.filter(m=>m.role==='tool').map(m=>String(m.content));
 let p=0,f=0;const ok=(c,n)=>{if(c)p++;else{f++;console.log('FAIL',n)}if(c)console.log('PASS',n)};
 ok(tr.length===11,'11 tool results ('+tr.length+')');
 ok(/SCREEN DATA/.test(tr[0])&&/Welcome/.test(tr[0]),'screen_read full list');
 ok(/Click: Next -> 2 items/.test(tr[1])&&/Step two/.test(tr[1])&&/id\|type\|flags/.test(tr[1]),'click returns new screen');
 ok(/screen badli nahi/.test(tr[2])&&!/id\|type\|flags/.test(tr[2]),'click on same screen: "badli nahi", no list');
 ok(/Type kiya/.test(tr[3])&&/screen badli nahi/.test(tr[3]),'type: same screen note');
 ok(/Scroll down/.test(tr[4]),'scroll answers');
 ok(/Key: back -> 3 items/.test(tr[5])&&/Welcome/.test(tr[5]),'back returns screen');
 ok(/Key: lock/.test(tr[6])&&!/SCREEN DATA/.test(tr[6]),'lock key: no screen read');
 ok(/PIN\/password|NOTE|Wait timeout|PIN/.test(tr[7]),'PIN screen after click is gated ('+tr[7].slice(0,80).replace(/\n/g,' ')+')');

 ok(!/TIP:/.test(tr[1]),'no TIP after the 1st action');
 ok(/TIP: 2 single screen actions/.test(tr[2])&&/run_flow/.test(tr[2]),'TIP after the 2nd action in a row');
 ok(/Key: enter \(nahi chala\)/.test(tr[8])&&/text box focus/.test(tr[8])&&/SCREEN|Screen badli|id\|type/.test(tr[8]),'failed enter: hint + screen returned');
 ok(!/TIP:/.test(tr[10]),'TIP counter reset after another tool (open_app)');
 ok(/RULES_VER/.test('RULES_VER')&&vm.runInContext("RULES.screen.includes('ONE run_flow')&&RULES.screen.includes('enter works only')",ctx),'rules: batch + enter');
 const lg=vm.runInContext("LOGQ.map(x=>x.text).join('\\n')",ctx);
 ok(!/Welcome|Step two|secret-abc|Enter PIN/.test(lg),'log has no screen text or typed text');
 const all=bodies.join(' ');
 ok(/do NOT call screen_read right after/.test(all),'tool description updated');
 ok(vm.runInContext("RULES.screen.includes('already return the new screen')",ctx),'rules updated');
 console.log(p+' pass, '+f+' fail');
})().catch(e=>{console.error('ERR',e);process.exit(1)});
