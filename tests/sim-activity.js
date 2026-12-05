// 1.60000.0: live status line + activity timeline (line -> list -> detail). Run from www/: node ../tests/sim-activity.js
const fs=require('fs'),vm=require('vm');
const ctx={console,Date,Math,JSON,String,Object,Array,Number,RegExp,setTimeout,clearTimeout,setInterval,clearInterval,Promise,WeakMap};
ctx.window=ctx;const fakeEl={addEventListener(){},querySelector(){return null},insertAdjacentHTML(){},scrollTop:0};
ctx.$=()=>fakeEl;ctx.document={addEventListener(){},querySelectorAll(){return[]}};
ctx.esc=s=>String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
ctx.H=[];ctx.S={lg:{on:true}};ctx.ICO_COPY='<svg></svg>';ctx.busy=true;ctx.NS=()=>Promise.resolve({});ctx.cwOk=()=>false;ctx.chFollow=()=>{};
ctx.logClean=s=>s;
vm.createContext(ctx);
for(const f of['js/devui.js','js/status.js'])vm.runInContext(fs.readFileSync(f,'utf8'),ctx);
const ev=c=>vm.runInContext(c,ctx);
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('PASS '+m)}else{fail++;console.log('FAIL '+m)}};
ev("var TURN={steps:[],stop:false};TURN.steps.cards=[];lnBegin('Message bhej raha hu','wait')");
let h=ev("lnHtml(false)");
ok(/class="lnl"/.test(h)&&/Message bhej raha hu/.test(h)&&!/class="tl"/.test(h)&&!/lnk/.test(h),'start: only the wait line, no arrow yet');
// API answered: say + tool
ev("tcSay(TURN.steps,'Pehle folder dekhta hu');var c1=tcBegin(TURN.steps,'termux_run',{command:'ls'},'folder dekh raha hu');var it=lnStep('termux_run',{command:'ls'})");
h=ev("lnHtml(false)");
ok(/folder dekh raha hu/.test(h)&&/class="lnk/.test(h)&&!/class="tl"/.test(h),'tool running: line = the AI\'s own why, arrow appears, list closed');
// 1.60000.1: the AI's in-between text is a real message now (always visible), not a row the list hides until tapped
ok(/class="aisay"/.test(h)&&/Pehle folder dekhta hu/.test(h),'list closed: the AI text between calls already shows, no tap needed');
ev("LN.v=1");h=ev("lnHtml(false)");
ok(/class="tl"/.test(h)&&/class="tlr k-term run/.test(h)&&!/class="tlr k-say/.test(h),'list open: only tool cards are rows, the AI text is not one of them');
ok(/class="aisay"/.test(h)&&/Pehle folder dekhta hu/.test(h),'list open: the AI text still shows above/outside the list');
ev("tcEnd(c1,TURN.steps,'termux_run',{command:'ls'},false,'r','Termux: exit 0');lnStepEnd(it,'termux_run',{command:'ls'},false,'r','Termux: exit 0')");
ev("lnSet('DeepSeek se jawab ka wait','wait')");
h=ev("lnHtml(false)");
ok(/DeepSeek se jawab ka wait/.test(h)&&/class="tlr k-term ok/.test(h),'waiting again: line = wait text, finished step stays in the list');
ev("LN.v=2;LN.d=0");h=ev("lnHtml(false)");
ok(/class="tlb /.test(h)&&!/class="tl"/.test(h)&&/class="lnl"/.test(h),'detail open: line stays on top, list replaced by the detail');
ev("LN.th='soch raha hu';LN.v=0");h=ev("lnHtml(false)");
ok(/class="lnth"/.test(h)&&/soch raha hu/.test(h),'closed: thinking shows under the line');
ev("LN.v=1");h=ev("lnHtml(false)");
ok(!/class="lnth"/.test(h),'open: thinking not repeated under the line');
// line wording when the tool has no why
ev("var c2=tcBegin(TURN.steps,'file_read',{path:'/a.txt'},'');lnStep('file_read',{path:'/a.txt'});lnStepEnd(null)");
ev("LN.v=0;LN.state='run'");h=ev("lnHtml(false)");
ok(/File padh raha hu/.test(h),'no why: falls back to the app label');
// persistence filter
ev("tcThink(TURN.steps,'secret reasoning')");
ok(ev("tcKeep(TURN.steps.cards).every(c=>c.k!=='think')")&&ev("TURN.steps.cards.some(c=>c.k==='think')"),'think rows live only');
console.log(fail?'FAILED '+fail:'ALL PASS '+pass);process.exit(fail?1:0);
