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
ok(/folder dekh raha hu/.test(h)&&!/class="lnk/.test(h),'tool running: line = the AI\'s own why, no arrow (story shows rows)');
ok(h.lastIndexOf('class="lnl"')>h.lastIndexOf('class="tlr')&&h.lastIndexOf('class="lnl"')>h.indexOf('class="aisay"'),'story order: tool row and AI text first, status line LAST');
// 1.60000.1: the AI's in-between text is a real message now (always visible), not a row the list hides until tapped
ok(/class="aisay"/.test(h)&&/Pehle folder dekhta hu/.test(h),'list closed: the AI text between calls already shows, no tap needed');
ok(/class="tl st"/.test(h)&&/class="tlr k-term run/.test(h)&&!/class="tlr k-say/.test(h),'story: only tool cards are rows, the AI text is not one of them');
ev("tcEnd(c1,TURN.steps,'termux_run',{command:'ls'},false,'r','Termux: exit 0');lnStepEnd(it,'termux_run',{command:'ls'},false,'r','Termux: exit 0')");
ev("lnSet('DeepSeek se jawab ka wait','wait')");
h=ev("lnHtml(false)");
ok(/DeepSeek se jawab ka wait/.test(h)&&/class="tlr k-term ok/.test(h),'waiting again: line = wait text, finished step stays in the list');
ev("LN.d=1");h=ev("lnHtml(false)");
ok(/class="tlb /.test(h)&&!/class="tlr k-term ok/.test(h)&&h.lastIndexOf('class="lnl"')>h.indexOf('class="tlb '),'detail open: detail sits inside the story, line still last');
ev("LN.d=-1;LN.th='soch raha hu'");h=ev("lnHtml(false)");
ok(/class="lnth"/.test(h)&&/soch raha hu/.test(h),'thinking shows under the story, above the line');
// think rows: tap = full text
ev("tcThink(TURN.steps,'lamba reasoning text jo expand hona chahiye');LN.to={}");h=ev("lnHtml(false)");
ok(/class="tlr k-think dt"/.test(h)&&/aria-expanded="false"/.test(h),'think row is tappable (dt), closed');
const ti=ev("TURN.steps.cards.findIndex(c=>c.k==='think')");
ev("LN.to={};LN.to["+ti+"]=true");h=ev("lnHtml(false)");
ok(/k-think dt xo/.test(h),'think row open after tap');
ev("LN.to={}");
// >3 tools in a row = one summary row, tap opens
ev("for(var q=0;q<4;q++){tcBegin(TURN.steps,'file_read',{path:'/z'+q},'')}");h=ev("lnHtml(false)");
ok(/class="tcsum tlsum/.test(h)&&/4 kaam/.test(h),'4 tool cards in a row = one summary row');
// second group after AI text: story keeps order [group][text][group]
ev("tcSay(TURN.steps,'Ab dusra kaam');tcBegin(TURN.steps,'file_read',{path:'/y'},'')");h=ev("lnHtml(false)");
ok(h.indexOf('Ab dusra kaam')>h.indexOf('tcsum')&&h.indexOf('Ab dusra kaam')<h.lastIndexOf('class="lnl"'),'AI text then new group keep order, line last');
// line wording when the tool has no why
ev("var c2=tcBegin(TURN.steps,'file_read',{path:'/a.txt'},'');lnStep('file_read',{path:'/a.txt'});lnStepEnd(null)");
ev("LN.v=0;LN.state='run'");h=ev("lnHtml(false)");
ok(/File padh raha hu/.test(h),'no why: falls back to the app label');
// persistence filter
ev("tcThink(TURN.steps,'secret reasoning')");
ok(ev("tcKeep(TURN.steps.cards).every(c=>c.k!=='think')")&&ev("TURN.steps.cards.some(c=>c.k==='think')"),'think rows live only');
console.log(fail?'FAILED '+fail:'ALL PASS '+pass);process.exit(fail?1:0);
