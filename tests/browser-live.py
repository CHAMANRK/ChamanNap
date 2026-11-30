# 1.54000.0: Live voice SCREEN (AMOLED, disc + live transcript + confirm card) in real Chromium, 390px and 360px, dark + light. The Waiting animation setting stays Off (parked).
# Run from www/:
#   (python3 -m http.server 8765 >/dev/null 2>&1 & echo $! >/tmp/srv.pid; sleep 1; python3 ../tests/browser-live.py; kill $(cat /tmp/srv.pid))
import json, os
from playwright.sync_api import sync_playwright
os.makedirs('/tmp/shots', exist_ok=True)
H = [{"role":"user","content":"aaj ka mausam batao"},{"role":"assistant","by":"DeepSeek","content":"Aaj halki dhoop hai, 28 degree."}]
INIT = "try{if(window===window.top){localStorage.setItem('nap_first','1');localStorage.setItem('nap_ses',JSON.stringify({id:'S1',t0:1,title:'t'}));sessionStorage.setItem('nap_sid','S1');localStorage.setItem('nap_h',%s);}}catch(e){}"
fails = []
def ok(c, m):
    print(('PASS ' if c else 'FAIL ') + m)
    if not c: fails.append(m)
# bounding box + dot count of the painted canvas pixels (canvas pixels in CSS px)
BOX = """(()=>{const cv=document.querySelector('.cwc');if(!cv||cv.style.display==='none')return null;
const g=cv.getContext('2d'),d=g.getImageData(0,0,cv.width,cv.height).data,w=cv.width,h=cv.height,dpr=cv.width/parseFloat(cv.style.width);
let x0=1e9,x1=-1,y0=1e9,y1=-1,n=0,mid=0;
for(let y=0;y<h;y+=2)for(let x=0;x<w;x+=2){if(d[(y*w+x)*4+3]>40){n++;if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y}}
const cx=(x0+x1)/2,cy=(y0+y1)/2,R=(x1-x0)/2;
for(let y=0;y<h;y+=2)for(let x=0;x<w;x+=2){if(d[(y*w+x)*4+3]>40&&Math.hypot(x-cx,y-cy)<R*.5)mid++}
return{n:n,w:(x1-x0)/dpr,h:(y1-y0)/dpr,cx:cx/dpr,cy:cy/dpr,mid:mid,cw:parseFloat(cv.style.width),ch:parseFloat(cv.style.height)}})()"""
def run(theme):
    with sync_playwright() as p:
        b = p.chromium.launch(); ctx = b.new_context(viewport={"width":390,"height":800}, device_scale_factor=2, color_scheme=theme, has_touch=True); pg = ctx.new_page()
        errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
        pg.add_init_script(INIT % json.dumps(json.dumps(H)))
        pg.goto("http://localhost:8765/index.html"); pg.wait_for_timeout(700)
        t = theme
        ok(pg.evaluate("cwUser()")==False and pg.evaluate("document.querySelector('.cwc').style.display")!='block', t+': animation parked, nothing drawn before live')
        ok(pg.evaluate("getComputedStyle(document.getElementById('lvs')).display")=='none', t+': live screen hidden before live')
        # live on (the native listen does not exist in a browser, so the screen and the ring are driven directly, VC.live = true like the real loop)
        pg.evaluate("VC.live=true;lvShow();cwLive('listen')"); pg.wait_for_timeout(2200)
        ok(pg.evaluate("document.getElementById('lvs').classList.contains('on')") and pg.evaluate("getComputedStyle(document.getElementById('lvs')).display")=='flex', t+': live screen is open')
        ok(pg.evaluate("getComputedStyle(document.getElementById('lvs')).backgroundColor")=='rgb(0, 0, 0)', t+': AMOLED: pure black background (also in the light theme)')
        r = pg.evaluate("(()=>{const r=document.getElementById('lvs').getBoundingClientRect();return[r.left,r.top,r.width,r.height]})()")
        ok(abs(r[0])<1 and abs(r[1])<1 and abs(r[2]-390)<1 and abs(r[3]-800)<1, t+': covers the whole screen (%s)' % r)
        ok(abs(pg.evaluate("parseFloat(getComputedStyle(document.getElementById('chat')).opacity)")-1)<0.01 and pg.evaluate("getComputedStyle(document.getElementById('chat')).filter")=='none', t+': chat is not dimmed or blurred (it is just not shown)')
        ok(pg.evaluate("cwUser()")==False and pg.evaluate("document.documentElement.classList.contains('vlive')"), t+': Settings switch still Off while live, html.vlive set')
        bx = pg.evaluate(BOX)
        ok(bx is not None and bx['n']>300, t+': dots are drawn ('+str(bx and bx['n'])+' samples)')
        ok(bx is not None and abs(bx['w']-bx['h'])<12 and bx['w']>120, t+': round (w %.0f x h %.0f px)' % (bx['w'], bx['h']))
        orb = pg.evaluate("(()=>{const r=document.getElementById('lvorb').getBoundingClientRect();return[r.left,r.top,r.width,r.height]})()")
        ok(bx is not None and abs(bx['cw']-orb[2])<1.5 and abs(bx['ch']-orb[3])<1.5, t+': the canvas is exactly the #lvorb area (%.0f x %.0f)' % (bx['cw'], bx['ch']))
        ok(bx is not None and abs(bx['cx']-bx['cw']/2)<10 and abs(bx['cy']-bx['ch']/2)<12, t+': disc is centred in that area (cx %.0f cy %.0f of %.0f x %.0f)' % (bx['cx'],bx['cy'],bx['cw'],bx['ch']))
        ok(bx is not None and bx['mid']>bx['n']*.15, t+': filled disc, dots in the centre too (%s of %s)' % (bx['mid'], bx['n']))
        ok(pg.evaluate("parseInt(getComputedStyle(document.querySelector('.cwc')).zIndex)")>pg.evaluate("parseInt(getComputedStyle(document.getElementById('lvs')).zIndex)"), t+': canvas is above the live screen')
        col = pg.evaluate("""(()=>{const cv=document.querySelector('.cwc'),g=cv.getContext('2d'),d=g.getImageData(0,0,cv.width,cv.height).data;let r=0,gg=0,bb=0,n=0;for(let i=0;i<d.length;i+=4)if(d[i+3]>200){r+=d[i];gg+=d[i+1];bb+=d[i+2];n++}return n?[r/n,gg/n,bb/n]:null})()""")
        ok(col is not None and col[1]>150 and col[0]<170, t+': dots are the bright sage of the live screen (rgb %s)' % ([round(x) for x in col] if col else None))
        # transcript
        pg.evaluate("lvNow('aaj ka mausam')"); pg.wait_for_timeout(50)
        pg.evaluate("lvNow('')"); pg.evaluate("lvEntry('lvu','pehla sawal ye tha')"); pg.evaluate("lvEntry('lva','Aaj halki dhoop hai, 28 degree. Shaam ko thodi hawa chalegi aur raat saaf rahegi.')"); pg.evaluate("lvNow('Bolo...',true)")
        pg.evaluate("lvNow('aaj ka mausam kaisa rahega kal subah')")
        pg.wait_for_timeout(100)
        tr = pg.evaluate("""(()=>{const t=document.getElementById('lvtr').getBoundingClientRect(),n=document.getElementById('lvnow').getBoundingClientRect(),s=document.getElementById('lvs').getBoundingClientRect();return{tb:t.bottom,nb:n.bottom,nh:n.height,sw:document.getElementById('lvtr').scrollWidth,cw:document.getElementById('lvtr').clientWidth,top:t.top,orbBottom:document.getElementById('lvorb').getBoundingClientRect().bottom}})()""")
        ok(tr['nh']>10 and tr['nb']<=tr['tb']+1 and tr['nb']>tr['tb']-30, t+': live partial text sits at the bottom of the transcript')
        ok(tr['sw']<=tr['cw']+1, t+': transcript does not scroll sideways')
        ok(tr['top']>=tr['orbBottom']-1, t+': transcript starts below the disc area')
        ok(pg.evaluate("document.getElementById('lvtr').querySelectorAll('.lvu,.lva').length")==2, t+': two finished lines (him, Chaman)')
        pg.screenshot(path="/tmp/shots/live-listen-%s.png" % t)
        # status line + confirm card
        pg.evaluate("H.push({role:'assistant',content:'SMS bhejna hai:\\nRahul: hi, kal milte hain',confirm:{state:'pending',type:'sms',opts:[{name:'Rahul'}]}});render();vcOrb()"); pg.wait_for_timeout(300)
        ok(pg.evaluate("document.getElementById('lvcard').hidden")==False and 'SMS bhejna hai' in pg.evaluate("document.getElementById('lvcard').textContent"), t+': confirm card shown on the live screen')
        bt = pg.evaluate("[...document.querySelectorAll('#lvcard .lvb')].map(b=>{const r=b.getBoundingClientRect();return[b.textContent,r.height,r.left,r.right,r.bottom]})")
        ok(len(bt)==2 and all(x[1]>=44 and x[2]>=0 and x[3]<=390 for x in bt), t+': card has Bhejo + Cancel, big enough to tap, inside the screen (%s)' % [x[0] for x in bt])
        ok(pg.evaluate("(()=>{const e=document.getElementById('lvend').getBoundingClientRect();return e.bottom<=800&&e.height>=44})()"), t+': stop button visible with the card open')
        ok(pg.evaluate("document.getElementById('lvst').textContent")=='Tumhare confirm ka wait', t+': status: waiting for his tap')
        pg.screenshot(path="/tmp/shots/live-card-%s.png" % t)
        # tapping the card button clicks the chat's own button
        pg.evaluate("window.__c=0;const b=document.querySelector('.abtn[data-m=\"'+(H.length-1)+'\"][data-o=\"x\"]');if(b)b.addEventListener('click',e=>{window.__c++;e.stopImmediatePropagation()},true)")
        pg.evaluate("document.querySelector('#lvcard .lvb.x').click()"); pg.wait_for_timeout(80)
        ok(pg.evaluate("window.__c")==1, t+': Cancel on the live screen clicks the chat card button')
        pg.evaluate("H[H.length-1].confirm.state='done';render();vcOrb()"); pg.wait_for_timeout(100)
        ok(pg.evaluate("document.getElementById('lvcard').hidden")==True, t+': card gone after it is answered')
        # beat while the AI works
        pg.evaluate("cwLive('think')")
        ws=[]
        for i in range(30):
            pg.wait_for_timeout(50); r=pg.evaluate(BOX); ws.append(r['w'] if r else 0)
        ok(max(ws)/max(1,min(ws))>1.08, t+': think: disc beats (width %.0f..%.0f px)' % (min(ws), max(ws)))
        ok(max(ws) <= pg.evaluate("document.querySelector('.cwc').clientWidth")+1, t+': the beat stays inside the canvas')
        pg.screenshot(path="/tmp/shots/live-think-%s.png" % t)
        pg.evaluate("cwLive('speak')"); pg.wait_for_timeout(600)
        ok(pg.evaluate(BOX) is not None, t+': speak: still drawn')
        # Back button closes it (live ends)
        n0 = pg.evaluate("history.length")
        ok(pg.evaluate("LV.hist")==True, t+': a history entry was added for the Back button (length %s)' % n0)
        pg.go_back(); pg.wait_for_timeout(500)
        ok(pg.evaluate("VC.live")==False and not pg.evaluate("document.getElementById('lvs').classList.contains('on')"), t+': phone Back closes the live screen and ends live')
        ok(pg.evaluate("CW.mode")=='off' and pg.evaluate("document.querySelector('.cwc').style.display")=='none', t+': disc is gone with it (no fade over the chat)')
        ok(not pg.evaluate("document.documentElement.classList.contains('vlive')") and not pg.evaluate("document.documentElement.classList.contains('cw')"), t+': parked again (vlive and cw classes removed)')
        # second session, closed with the X button
        pg.evaluate("VC.live=true;lvShow();cwLive('listen')"); pg.wait_for_timeout(1800)
        ok(pg.evaluate(BOX) is not None, t+': second live session draws again')
        ok(pg.evaluate("document.getElementById('lvtr').querySelectorAll('.lvu,.lva').length")==0, t+': new session starts with an empty transcript')
        pg.evaluate("document.getElementById('lvx').click()"); pg.wait_for_timeout(500)
        ok(pg.evaluate("VC.live")==False and not pg.evaluate("document.getElementById('lvs').classList.contains('on')"), t+': X closes the live screen and ends live')
        # mic button looks live
        pg.evaluate("VC.live=true;vcSt('idle')")
        ok(pg.evaluate("document.getElementById('micb').classList.contains('live')") and pg.evaluate("getComputedStyle(document.getElementById('micb')).boxShadow")!='none', t+': mic button shows the live ring')
        pg.evaluate("VC.live=false;vcSt('idle')")
        ok(not errs, t+': no JS errors ' + str(errs[:2]))
        # small phone
        pg.set_viewport_size({"width":360,"height":640}); pg.wait_for_timeout(200)
        pg.evaluate("VC.live=true;lvShow();cwLive('listen')"); pg.wait_for_timeout(1500)
        pg.evaluate("H.push({role:'assistant',content:'Call karna hai:\\nRahul',confirm:{state:'pending',type:'call',opts:[{name:'Rahul'},{name:'Rahul Sir'}]}});render();vcOrb()"); pg.wait_for_timeout(300)
        sm = pg.evaluate("""(()=>{const e=id=>document.getElementById(id).getBoundingClientRect();return{end:e('lvend').bottom,card:e('lvcard').bottom,cardTop:e('lvcard').top,tr:e('lvtr').height,orb:e('lvorb').height}})()""")
        ok(sm['end']<=640 and sm['card']<=sm['end'] and sm['tr']>=90, t+': 360x640 with a 2-name card: stop button and card still fit, transcript keeps room (%s)' % {k:round(v) for k,v in sm.items()})
        pg.screenshot(path="/tmp/shots/live-small-%s.png" % t)
        pg.evaluate("H[H.length-1].confirm.state='done';VC.live=false;lvHide();cwLive('')")
        ok(not errs, t+': no JS errors at the end ' + str(errs[:2]))
        b.close()
for th in ("dark", "light"): run(th)

# 1.54000.1: long-press on the mic, release over the live screen. The release click must NOT end live (it did on 360px: it hit "Live band karo");
# a real tap on that button afterwards must still end it. The native plugin is stubbed (listen never answers, partial is empty).
CAP = "window.Capacitor={nativePromise:(pl,m)=>{if(m==='partial')return Promise.resolve({text:'',seq:0});return new Promise(()=>{})}};"
def ghost(w, h, dx):
    with sync_playwright() as p:
        b = p.chromium.launch(); ctx = b.new_context(viewport={"width":w,"height":h}, device_scale_factor=2, has_touch=True, is_mobile=True); pg = ctx.new_page()
        errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
        pg.add_init_script(INIT % json.dumps(json.dumps(H))); pg.add_init_script(CAP)
        pg.goto("http://localhost:8765/index.html"); pg.wait_for_timeout(800)
        x, y = pg.evaluate("(()=>{const r=document.getElementById('micb').getBoundingClientRect();return[r.left+r.width/2,r.top+r.height/2]})()")
        cdp = ctx.new_cdp_session(pg)
        cdp.send("Input.dispatchTouchEvent", {"type":"touchStart","touchPoints":[{"x":x,"y":y}]}); pg.wait_for_timeout(800)
        held = pg.evaluate("VC.live")
        if dx: cdp.send("Input.dispatchTouchEvent", {"type":"touchMove","touchPoints":[{"x":x+dx,"y":y}]})
        cdp.send("Input.dispatchTouchEvent", {"type":"touchEnd","touchPoints":[]}); pg.wait_for_timeout(900)
        t = "%dx%d dx%d" % (w, h, dx)
        ok(held is True, t+': long-press opens live')
        ok(pg.evaluate("VC.live")==True and pg.evaluate("document.getElementById('lvs').classList.contains('on')"), t+': live is still on after the finger is lifted over the live screen')
        r = pg.evaluate("(()=>{const r=document.getElementById('lvend').getBoundingClientRect();return[r.left+r.width/2,r.top+r.height/2]})()")
        cdp.send("Input.dispatchTouchEvent", {"type":"touchStart","touchPoints":[{"x":r[0],"y":r[1]}]}); pg.wait_for_timeout(60)
        cdp.send("Input.dispatchTouchEvent", {"type":"touchEnd","touchPoints":[]}); pg.wait_for_timeout(500)
        ok(pg.evaluate("VC.live")==False and not pg.evaluate("document.getElementById('lvs').classList.contains('on')"), t+': a real tap on "Live band karo" still ends live')
        ok(not errs, t+': no JS errors ' + str(errs[:2]))
        b.close()
for (w, h, dx) in [(360,740,0),(360,640,0),(390,800,0),(412,915,0),(320,640,0)]: ghost(w, h, dx)
print("\nFAILS:", len(fails))
for f in fails: print(" -", f)
raise SystemExit(1 if fails else 0)
