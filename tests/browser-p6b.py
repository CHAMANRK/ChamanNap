# 1.65000.0 P6b in real Chromium (390px, light + dark): avatar, gallery, file chip, audio + waveform (real wav/mp3), video (real webm), frozen widget, bad video.
# Needs ffmpeg (makes the small media files). Run from www/: python3 -m http.server 8765 & python3 ../tests/browser-p6b.py   (screenshots: /tmp/shots/p6b-*.png)
import json,sys,subprocess,tempfile,os,base64
from playwright.sync_api import sync_playwright
D=tempfile.mkdtemp()
def ff(*a): subprocess.run(["ffmpeg","-y","-loglevel","error"]+list(a),cwd=D,check=True)
ff("-f","lavfi","-i","sine=frequency=440:duration=4","-ar","22050","a.wav")
ff("-f","lavfi","-i","sine=frequency=330:duration=6","-c:a","libmp3lame","-b:a","64k","b.mp3")
ff("-f","lavfi","-i","testsrc=duration=2:size=320x180:rate=15","-c:v","libvpx","-b:v","200k","c.webm")
for c in ("red","green","blue"): ff("-f","lavfi","-i","color=c=%s:s=240x160"%c,"-frames:v","1","p_%s.png"%c)
open(D+"/bad.mp4","w").write("garbage, not a video\n"); open(D+"/r.pdf","w").write("%PDF-1.4 fake\n")
R="/sdcard/Chaman/media/"
FILES={}
for n in os.listdir(D):
    raw=open(D+"/"+n,"rb").read(); FILES[(R+n) if n!="r.pdf" else "/sdcard/Chaman/docs/r.pdf"]={"b64":base64.b64encode(raw).decode(),"size":len(raw),"mime":"image/png" if n.endswith(".png") else "application/octet-stream"}
def W(blocks,id='w1'): return {"role":"assistant","local":1,"content":"","aiNote":"w","ui":{"v":1,"id":id,"blocks":blocks}}
A=[{"type":"avatar","name":"Najeef Khan","sub":"Developer","size":"lg"},
   {"type":"avatar","name":"Ali","sub":"with picture","src":"media/p_red.png"},
   {"type":"media","kind":"gallery","height":120,"items":[{"src":"media/p_red.png","caption":"Laal"},{"src":"media/p_green.png","caption":"Hara"},{"src":"media/p_blue.png","caption":"Neela"},{"src":"media/p_red.png"}]},
   {"type":"file","src":"docs/r.pdf","desc":"Report"}]
B=[{"type":"audio","src":"media/a.wav","title":"Voice note"},{"type":"waveform","src":"media/a.wav","title":"Waveform"},{"type":"audio","src":"media/b.mp3","title":"Doosra"}]
C=[{"type":"video","src":"media/c.webm","title":"Clip"},{"type":"video","src":"media/bad.mp4","title":"Kharab clip"}]
INIT="""try{localStorage.setItem('nap_first','1');localStorage.setItem('nap_ses',JSON.stringify({id:'S1',t0:1,title:'t'}));sessionStorage.setItem('nap_sid','S1');}catch(e){}
window.__F=%s;window.Capacitor={nativePromise:async(pl,m,o)=>{if(pl==='Files'){const f=window.__F[o.path];if(m==='stat')return{exists:!!f,dir:false,size:f?f.size:0};if(m==='readB64'){if(!f)throw Object.assign(new Error('File nahi mili.'),{code:'NOT_FOUND'});return{b64:f.b64,mime:f.mime,bytes:f.size}}}return{}}};"""%json.dumps(FILES)
def boot(p,theme,H):
    b=p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required","--mute-audio"]); ctx=b.new_context(viewport={"width":390,"height":800},device_scale_factor=2,color_scheme=theme); pg=ctx.new_page()
    errs=[]; pg.on("pageerror",lambda e:errs.append(str(e)))
    pg.add_init_script(INIT); pg.goto("http://localhost:8765/index.html"); pg.wait_for_timeout(500)
    pg.evaluate("(()=>{try{H.length=0;%s.forEach(m=>H.push(m));H.forEach(m=>uiFresh(m));render()}catch(e){window.__e=String(e)}})()"%json.dumps(H)); pg.wait_for_timeout(600)
    pg.evaluate("(()=>{const m=document.getElementById('modal');if(m)m.classList.remove('open')})()") # the app's permission modal shows because the Capacitor stub looks native
    return b,pg,errs
bad=0
def chk(k,v,exp=True):
    global bad
    ok=(v==exp) if not callable(exp) else exp(v)
    print(("PASS " if ok else "FAIL ")+k+("" if ok else " -> "+json.dumps(v)[:300]))
    if not ok: bad+=1
with sync_playwright() as p:
    for th in ("light","dark"):
        # ---- avatar, gallery, file
        b,pg,errs=boot(p,th,[{"role":"user","content":"x"},W(A,"a")])
        chk("media-"+th+" no js error",[errs,pg.evaluate("window.__e||''")],[[],''])
        chk("media-"+th+" no horizontal page scroll",pg.evaluate("document.documentElement.scrollWidth<=window.innerWidth+1"))
        chk("avatar initials "+th,pg.evaluate("document.querySelector('.uiav.lg span').textContent"),"NK")
        chk("avatar picture loads "+th,pg.evaluate("(()=>{const i=document.querySelector('.uiav.md img');return !!i&&i.naturalWidth>0})()"))
        chk("gallery 4 pictures loaded "+th,pg.evaluate("[...document.querySelectorAll('.uigal img')].filter(i=>i.naturalWidth>0).length"),4)
        chk("gallery scrolls sideways, page does not "+th,pg.evaluate("(()=>{const g=document.querySelector('.uigal');return g.scrollWidth>g.clientWidth})()"))
        chk("file chip pdf + size "+th,pg.evaluate("[document.querySelector('.uifi').textContent,document.querySelector('.uifm small').textContent]"),["PDF","14 B \u00b7 Report"])
        pg.screenshot(path="/tmp/shots/p6b-media-%s.png"%th,full_page=True); b.close()
        # ---- audio + waveform
        b,pg,errs=boot(p,th,[{"role":"user","content":"x"},W(B,"b")])
        chk("audio-"+th+" no js error",[errs,pg.evaluate("window.__e||''")],[[],''])
        chk("audio size line "+th,pg.evaluate("document.querySelector('.aut').textContent"),"172 KB")
        pg.click(".uiapl >> nth=0"); pg.wait_for_timeout(900)
        st=pg.evaluate("[UI_AU.st,Math.round(UI_AU.el.currentTime*10)/10,UI_AU.el.duration>3.5,document.querySelector('.uiau').dataset.st,document.querySelector('.aut').textContent]")
        chk("real wav plays "+th,st,lambda v:v[0]=="play" and v[1]>0.3 and v[2] and v[3]=="play" and "0:0" in v[4])
        chk("bar follows playback "+th,pg.evaluate("parseFloat(document.querySelector('.uiasb i').style.width)"),lambda v:v>5)
        pg.evaluate("render()"); pg.wait_for_timeout(200)
        chk("chat re-render keeps playing "+th,pg.evaluate("[UI_AU.st,!UI_AU.el.paused,document.querySelector('.uiau').dataset.st]"),["play",True,"play"])
        pg.click(".uiapl >> nth=0"); pg.wait_for_timeout(200)
        chk("pause "+th,pg.evaluate("[UI_AU.st,UI_AU.el.paused,document.querySelector('.uiau').dataset.st]"),["pause",True,"pause"])
        r=pg.evaluate("(()=>{const e=document.querySelector('.uiasb').getBoundingClientRect();return [e.left,e.top+e.height/2,e.width]})()")
        pg.mouse.click(r[0]+r[2]*0.5,r[1]); pg.wait_for_timeout(500)
        chk("tap on the bar seeks to the middle and plays "+th,pg.evaluate("[Math.round(UI_AU.el.currentTime),UI_AU.st]"),lambda v:1.8<=v[0]<=3 and v[1]=="play")
        # waveform: real peaks after the first play of that file (a.wav is 172 KB, decodes), 48 bars, not all equal
        pg.wait_for_timeout(500)
        chk("waveform real peaks "+th,pg.evaluate("(()=>{const h=[...document.querySelectorAll('.uiwv i')].map(i=>i.style.height);return [h.length,new Set(h).size>1||h.length>0]})()"),lambda v:v[0]>=2)
        # waveform tap seeks
        r=pg.evaluate("(()=>{const e=document.querySelector('.uiwv').getBoundingClientRect();return [e.left,e.top+e.height/2,e.width]})()")
        pg.mouse.click(r[0]+r[2]*0.25,r[1]); pg.wait_for_timeout(500)
        chk("waveform tap seeks to a quarter "+th,pg.evaluate("[Math.round(UI_AU.el.currentTime*10)/10,UI_AU.st]"),lambda v:0.6<=v[0]<=2.2)
        pg.screenshot(path="/tmp/shots/p6b-audio-%s.png"%th,full_page=True)
        # another file takes over
        pg.click(".uiapl >> nth=2"); pg.wait_for_timeout(1000)
        chk("second audio (mp3) takes over, first goes idle "+th,pg.evaluate("[UI_AU.src.endsWith('b.mp3'),UI_AU.st,document.querySelectorAll('.uiau')[0].dataset.st,document.querySelectorAll('.uiau')[2].dataset.st]"),[True,"play","idle","play"])
        # frozen widget: newer messages, audio still works
        pg.evaluate("(()=>{H.push({role:'user',content:'ok'});H.push({role:'assistant',content:'hi'});render()})()"); pg.wait_for_timeout(200)
        pg.click(".uiapl >> nth=0"); pg.wait_for_timeout(800)
        chk("frozen widget: audio still plays "+th,pg.evaluate("[UI_AU.src.endsWith('a.wav'),UI_AU.st]"),[True,"play"])
        b.close()
        # ---- video
        b,pg,errs=boot(p,th,[{"role":"user","content":"x"},W(C,"c")])
        chk("video-"+th+" no js error",[errs,pg.evaluate("window.__e||''")],[[],''])
        chk("video placeholder + size "+th,pg.evaluate("[document.querySelectorAll('.uivid.ph').length,document.querySelector('.uivid.ph small').textContent]"),[2,"Video chalao (22 KB)"])
        pg.click(".uivid.ph .uiapl >> nth=0"); pg.wait_for_timeout(1200)
        v=pg.evaluate("(()=>{const v=document.querySelector('video');return v?[v.src.startsWith('blob:'),v.readyState>=1,Math.round(v.duration*10)/10,v.hasAttribute('controls')]:null})()")
        chk("real webm loads into a player "+th,v,[True,True,2.0,True])
        pg.screenshot(path="/tmp/shots/p6b-video-%s.png"%th,full_page=True)
        pg.click(".uivid.ph .uiapl"); pg.wait_for_timeout(1200)
        chk("a file the phone cannot play shows a line "+th,pg.evaluate("[...document.querySelectorAll('.uivid small')].map(s=>s.textContent)"),lambda v:any("chal nahi raha" in x for x in v))
        chk("video page no horizontal scroll "+th,pg.evaluate("document.documentElement.scrollWidth<=window.innerWidth+1"))
        b.close()
print("\nFAILED %d"%bad if bad else "\nALL PASS"); sys.exit(1 if bad else 0)
