# 1.64000.0 P6a in real Chromium (390px, light + dark): area, donut, scatter, radar, heatmap, funnel, gauge, candle, ring, tap-to-read value.
# Run from www/: python3 -m http.server 8765 & python3 ../tests/browser-p6a.py   (screenshots go to /tmp/shots/p6a-*.png)
import json,sys
from playwright.sync_api import sync_playwright
def W(blocks,id='w1'): return {"role":"assistant","local":1,"content":"","aiNote":"w","ui":{"v":1,"id":id,"blocks":blocks}}
L=['Jan','Feb','Mar','Apr','May','Jun']
A=[{"type":"chart","kind":"area","title":"Monthly sales","unit":"Rs k","labels":L,"series":[{"name":"Online","values":[12,18,15,25,22,30]},{"name":"Store","values":[8,10,14,12,18,16]}],"stacked":True},
   {"type":"chart","kind":"donut","title":"Budget","labels":["Rent","Food","Travel","Fun"],"series":[{"name":"b","values":[20000,12000,6000,4000]}],"center":"Rs 42k"}]
B=[{"type":"chart","kind":"scatter","title":"Height vs weight","xLabel":"Height cm","yLabel":"Weight kg","series":[{"name":"Men","points":[{"x":170,"y":70},{"x":175,"y":76},{"x":182,"y":84},{"x":168,"y":64}]},{"name":"Women","points":[{"x":158,"y":52},{"x":163,"y":58},{"x":170,"y":63}]}]},
   {"type":"chart","kind":"radar","title":"Phone A vs B","max":10,"labels":["Camera","Battery","Speed","Screen","Price","Design"],"series":[{"name":"A","values":[8,6,9,7,5,8]},{"name":"B","values":[6,9,5,8,7,6]}]}]
C=[{"type":"chart","kind":"heatmap","title":"Work hours","labels":["9","10","11","12","1","2","3","4"],"series":[{"name":"Mon","values":[1,5,3,0,2,6,7,4]},{"name":"Tue","values":[2,2,8,4,1,3,5,6]},{"name":"Wed","values":[0,1,2,9,8,3,2,1]}]},
   {"type":"chart","kind":"funnel","title":"Signup funnel","labels":["Visitors","Signup","Trial","Paid"],"series":[{"name":"f","values":[1000,420,160,48]}]}]
D=[{"type":"chart","kind":"gauge","title":"Battery","value":72,"min":0,"max":100,"label":"percent","zones":[{"to":30,"color":"red"},{"to":60,"color":"orange"},{"to":100,"color":"green"}]},
   {"type":"chart","kind":"candle","title":"Price","candles":[{"label":"Mon","o":100,"h":108,"l":97,"c":106},{"label":"Tue","o":106,"h":110,"l":101,"c":103},{"label":"Wed","o":103,"h":105,"l":96,"c":98},{"label":"Thu","o":98,"h":107,"l":97,"c":105},{"label":"Fri","o":105,"h":112,"l":104,"c":111}]}]
E=[{"type":"progress","style":"ring","value":70,"max":100,"label":"Daily padhai goal","color":"green"},
   {"type":"stat","items":[{"k":"Disk","v":"70","type":"ring","max":100,"color":"blue"},{"k":"RAM","v":"3","type":"ring","max":10,"color":"orange"},{"k":"Users","v":"1200","type":"number"}]}]
import math
def tap_ring(pg,sel,frac_mid):
    # tap a donut slice on the ring itself (radius 71 of 88/54), like a finger would
    r=pg.evaluate("(s)=>{const e=document.querySelector(s).getBoundingClientRect();return [e.x,e.y,e.width]}",sel)
    a=-math.pi/2+frac_mid*2*math.pi; k=r[2]/200
    pg.mouse.click(r[0]+(100+71*math.cos(a))*k, r[1]+(100+71*math.sin(a))*k)
def boot(p,theme,H):
    b=p.chromium.launch(); ctx=b.new_context(viewport={"width":390,"height":800},device_scale_factor=2,color_scheme=theme); pg=ctx.new_page()
    errs=[]; pg.on("pageerror",lambda e:errs.append(str(e)))
    pg.add_init_script("try{localStorage.setItem('nap_first','1');localStorage.setItem('nap_ses',JSON.stringify({id:'S1',t0:1,title:'t'}));sessionStorage.setItem('nap_sid','S1');localStorage.setItem('nap_h',JSON.stringify(%s));}catch(e){}"%json.dumps(H))
    pg.goto("http://localhost:8765/index.html"); pg.wait_for_timeout(500)
    pg.evaluate("(()=>{try{H.length=0;%s.forEach(m=>H.push(m));H.forEach(m=>uiFresh(m));render()}catch(e){window.__e=String(e)}})()"%json.dumps(H)); pg.wait_for_timeout(250)
    return b,pg,errs
res={}; bad=0
def chk(k,v,exp=True):
    global bad
    ok = (v==exp) if not callable(exp) else exp(v)
    print(("PASS " if ok else "FAIL ")+k+("" if ok else " -> "+json.dumps(v)))
    if not ok: bad+=1
with sync_playwright() as p:
    for th in ("light","dark"):
        for name,blocks in (("area-donut",A),("scatter-radar",B),("heat-funnel",C),("gauge-candle",D),("ring",E)):
            b,pg,errs=boot(p,th,[{"role":"user","content":"x"},W(blocks,name)])
            chk(name+"-"+th+" no js error",[errs,pg.evaluate("window.__e||''")],[[],''])
            chk(name+"-"+th+" no horizontal scroll",pg.evaluate("document.documentElement.scrollWidth<=window.innerWidth+1"))
            n=pg.evaluate("document.querySelectorAll('.ucw svg, .uirg').length"); chk(name+"-"+th+" svgs drawn",n,lambda v:v>=2)
            # every svg stays inside the screen and has real size
            sz=pg.evaluate("[...document.querySelectorAll('.ucw svg, .uirg')].map(s=>{const r=s.getBoundingClientRect();return [Math.round(r.width),Math.round(r.height),Math.round(r.right)]})")
            chk(name+"-"+th+" svg sizes sane",sz,lambda v:all(w>20 and h>20 and r<=392 for w,h,r in v))
            chk(name+"-"+th+" no NaN in svg",pg.evaluate("!document.body.innerHTML.includes('NaN')"))
            pg.screenshot(path="/tmp/shots/p6a-%s-%s.png"%(name,th),full_page=True)
            if name=="area-donut":
                tap_ring(pg,".upie",0.238); chk("donut tap shows value "+th,pg.evaluate("document.querySelectorAll('.uctip')[1].textContent"),lambda v:'Rent: 20k (48%)' in v)
                pg.click(".ucw .usv circle[data-tv] >> nth=2"); chk("area tap shows value "+th,pg.evaluate("document.querySelectorAll('.uctip')[0].textContent"),lambda v:'Mar: 15 (Online)' in v)
                chk("tapped point highlighted "+th,pg.evaluate("document.querySelectorAll('.usv [data-tv].on').length"),1)
            if name=="scatter-radar":
                pg.click(".ucw .usv circle.sp >> nth=1",force=True); chk("scatter tap "+th,pg.evaluate("document.querySelectorAll('.uctip')[0].textContent"),lambda v:'Men: (175, 76)' in v)
                pg.click(".ucw .usr circle[data-tv] >> nth=0",force=True); chk("radar tap "+th,pg.evaluate("document.querySelectorAll('.uctip')[1].textContent"),lambda v:'Camera: 8 (A)' in v)
            if name=="heat-funnel":
                pg.click(".ucw rect.hc >> nth=10"); chk("heatmap tap "+th,pg.evaluate("document.querySelectorAll('.uctip')[0].textContent"),lambda v:'Tue, 11: 8' in v)
                pg.click(".ucw rect.fn >> nth=1"); chk("funnel tap "+th,pg.evaluate("document.querySelectorAll('.uctip')[1].textContent"),lambda v:'Signup: 420 (42% of Visitors)' in v)
            if name=="gauge-candle":
                pg.click(".ucw rect.cu >> nth=0"); chk("candle tap "+th,pg.evaluate("document.querySelector('.uctip').textContent"),lambda v:'Mon: O 100' in v and 'C 106' in v)
                chk("gauge zones + needle "+th,pg.evaluate("[document.querySelectorAll('.gz').length,document.querySelectorAll('.gn').length,document.querySelectorAll('.gv').length]"),[3,1,0])
                chk("candle colours differ "+th,pg.evaluate("[getComputedStyle(document.querySelector('rect.cu')).fill,getComputedStyle(document.querySelector('rect.cd')).fill]"),lambda v:v[0]!=v[1])
            if name=="ring":
                chk("ring arc visible "+th,pg.evaluate("getComputedStyle(document.querySelector('.uirg .rv')).strokeDasharray"),lambda v:'184.7' in v)
                chk("stat rings small "+th,pg.evaluate("[...document.querySelectorAll('.uirg.sm')].map(e=>Math.round(e.getBoundingClientRect().width))"),[40,40])
            # frozen widget: add a newer user message + assistant widget, old one frozen -> tap still reads values
            if name=="area-donut":
                pg.evaluate("(()=>{H.push({role:'user',content:'ok'});H.push({role:'assistant',content:'hi'});render()})()"); pg.wait_for_timeout(150)
                tap_ring(pg,".upie",0.619); chk("frozen widget tap still works "+th,pg.evaluate("document.querySelectorAll('.uctip')[1].textContent"),lambda v:'Food: 12k' in v)
            b.close()
print("\nFAILED %d"%bad if bad else "\nALL PASS"); sys.exit(1 if bad else 0)
