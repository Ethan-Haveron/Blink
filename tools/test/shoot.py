import sys, json, threading, functools, http.server, socketserver, os
from playwright.sync_api import sync_playwright

# usage: python3 tools/test/shoot.py <extension folder> <tag>
ROOT, TAG = sys.argv[1], sys.argv[2]
PORT = 8765
SHOTS = os.path.join(os.environ.get("BLINK_SHOTS", "tools/test/shots"), TAG); os.makedirs(SHOTS, exist_ok=True)

class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s,*a,**k): super().__init__(*a, directory=ROOT, **k)
    def log_message(s,*a): pass
socketserver.ThreadingTCPServer.allow_reuse_address = True
srv = socketserver.ThreadingTCPServer(("127.0.0.1", PORT), H)
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = f"http://127.0.0.1:{PORT}"

MOCK = """
(() => {
  const seed = {"blink_meta":{v:2},
    "s:docs":{u:"https://docs.google.com",t:1},"s:example":{u:"https://example.com",t:2},
    "s:mail":{u:"https://mail.google.com",t:3},"s:test":{u:"https://github.com/org/test-repo",t:4},
    "s:gh":{u:"https://github.com/{repo}",t:5}};
  const listeners = [];
  const wrap = fn => (...a) => { const cb = typeof a[a.length-1]==='function' ? a.pop() : null; const p = fn(...a); if (cb) { p.then(cb); return; } return p; };
  const mkArea = (name, init) => { const d = {...init};
    const fire = ch => listeners.forEach(l => l(ch, name));
    return { QUOTA_BYTES: 102400,
      get: wrap(async keys => { if (keys==null) return {...d}; if (typeof keys==='string') keys=[keys];
        if (Array.isArray(keys)) { const o={}; keys.forEach(k=>{ if(k in d) o[k]=d[k]; }); return o; }
        return {...keys, ...Object.fromEntries(Object.keys(keys).filter(k=>k in d).map(k=>[k,d[k]]))}; }),
      set: wrap(async o => { const ch={}; for (const [k,v] of Object.entries(o)) { ch[k]={oldValue:d[k],newValue:v}; d[k]=v; } fire(ch); }),
      remove: wrap(async ks => { ks=[].concat(ks); const ch={}; ks.forEach(k=>{ ch[k]={oldValue:d[k]}; delete d[k]; }); fire(ch); }),
      getBytesInUse: wrap(async () => JSON.stringify(d).length) }; };
  window.chrome = {
    storage: { sync: mkArea('sync', seed), local: mkArea('local', {}), onChanged: { addListener: f => listeners.push(f), removeListener: f => { const i=listeners.indexOf(f); if(i>-1) listeners.splice(i,1); } } },
    runtime: { id: 'test', lastError: null, getURL: p => location.origin + '/' + String(p).replace(/^\\//,''),
      sendMessage: (msg, cb) => { const r = (window.__blinkMsg ? window.__blinkMsg(msg) : Promise.resolve({ok:true})); if (cb) { r.then(cb); return; } return r; },
      openOptionsPage: () => {}, onMessage: { addListener(){} } },
    tabs: { create: async()=>({}), update: async()=>({}) } };
})();
"""
AUDIT = """
() => {
  const out = {fontSizes:{}, radii:{}, shadows:{}, blur:0, gradients:0, colors:new Set()};
  const walk = root => root.querySelectorAll('*').forEach(el => {
    const cs = getComputedStyle(el); if (cs.display==='none' || el.closest('[hidden]')) return;
    const r = el.getBoundingClientRect(); if (!r.width && !r.height) return;
    if (el.childNodes.length && [...el.childNodes].some(n=>n.nodeType===3 && n.textContent.trim())) out.fontSizes[cs.fontSize]=(out.fontSizes[cs.fontSize]||0)+1;
    if (cs.borderRadius!=='0px') out.radii[cs.borderRadius]=(out.radii[cs.borderRadius]||0)+1;
    if (cs.boxShadow!=='none') out.shadows[cs.boxShadow.slice(0,60)]=(out.shadows[cs.boxShadow.slice(0,60)]||0)+1;
    if (cs.backdropFilter && cs.backdropFilter!=='none') out.blur++;
    if (cs.backgroundImage.includes('gradient')) out.gradients++;
    if (el.shadowRoot) walk(el.shadowRoot);
  });
  out.clipped=[]; out.offscale=[];
  const OK=new Set(['12px','13px','14px','16px','20px','28px']);
  const desc=el=>el.tagName.toLowerCase()+(el.id?'#'+el.id:'')+(el.className&&typeof el.className==='string'?'.'+el.className.trim().split(/\\s+/).join('.'):'');
  const walk2 = root => root.querySelectorAll('*').forEach(el => {
    const cs=getComputedStyle(el); if (cs.display==='none'||el.closest('[hidden]')) return;
    if (el.scrollWidth>el.clientWidth+1 && !['auto','scroll'].includes(cs.overflowX) && cs.textOverflow!=='ellipsis' && el.clientWidth>0 && el.children.length===0) out.clipped.push(desc(el));
    if ([...el.childNodes].some(n=>n.nodeType===3&&n.textContent.trim()) && !OK.has(cs.fontSize)) out.offscale.push(desc(el)+' '+cs.fontSize);
    if (el.shadowRoot) walk2(el.shadowRoot);
  });
  walk2(document);
  delete out.colors; return out; }
"""

def surface(p, name, url, setup=None, actions=None, w=1440, h=900):
    ctx = p.new_context(viewport={"width":w,"height":h}, device_scale_factor=1)
    ctx.add_init_script(MOCK)
    page = ctx.new_page(); errs = []
    page.on("pageerror", lambda e: errs.append("pageerror: "+str(e)))
    page.on("console", lambda m: errs.append("console."+m.type+": "+m.text) if m.type in ("error",) else None)
    page.on("requestfailed", lambda r: errs.append("requestfailed: "+r.url))
    if setup: setup(page)
    page.goto(url); page.wait_for_timeout(700)
    if actions: actions(page)
    page.screenshot(path=f"{SHOTS}/{name}.png")
    a = page.evaluate(AUDIT)
    print(f"== {name}: errors={len(errs)}"); [print("   ",e) for e in errs[:6]]
    print("   clipped",a['clipped'][:6],"| offscale",a['offscale'][:6]);print("   fontSizes",dict(sorted(a['fontSizes'].items())));print("   radii",a['radii']);print("   shadows",len(a['shadows']),"blur",a['blur'],"gradients",a['gradients'])
    ctx.close(); return errs

def fake_page(page):
    page.route(BASE+"/__fake.html", lambda r: r.fulfill(content_type="text/html", body="<!doctype html><html><body style='margin:0;background:#fff;font-family:sans-serif'><h1 style='padding:40px'>Some website</h1><p style='padding:0 40px'>Page content goes here.</p></body></html>"))

with sync_playwright() as p:
    b = p.chromium.launch()
    class P:  # adapter so surface() can call p.new_context
        def new_context(self, **k): return b.new_context(**k)
    P = P()
    allerrs = []
    allerrs += surface(P,"options","%s/options.html"%BASE)
    def open_create(page):
        page.click("#createBtn"); page.wait_for_timeout(500)
    allerrs += surface(P,"options-create","%s/options.html"%BASE, actions=open_create)
    allerrs += surface(P,"notfound","%s/notfound.html?slug=standup"%BASE)
    def inject(page):
        page.evaluate("""async () => { await new Promise((res,rej)=>{const s=document.createElement('script');s.src='/storage.js';s.onload=res;s.onerror=rej;document.head.appendChild(s);});
          window.__blinkMsg = async (m) => { const S=BlinkStorage;
            if (m.type==='GET_SHORTCUTS') return {ok:true, shortcuts: await S.getShortcuts(), stats: await S.getSyncStats()};
            if (m.type==='SAVE_SHORTCUT') { const r=await S.saveShortcut(m.slug,m.url,{oldSlug:m.oldSlug}); return {ok:true,result:r,shortcuts:await S.getShortcuts(),stats:await S.getSyncStats()}; }
            if (m.type==='DELETE_SHORTCUT') { await S.deleteShortcut(m.slug); return {ok:true,shortcuts:await S.getShortcuts(),stats:await S.getSyncStats()}; }
            return {ok:true}; };
          const s=document.createElement('script'); s.src='/overlay.js'; document.head.appendChild(s); }""")
        page.wait_for_timeout(900)
    def overlay_actions(page):
        inject(page)
    allerrs += surface(P,"overlay","%s/__fake.html"%BASE, setup=fake_page, actions=overlay_actions, w=1280, h=800)
    def overlay_create(page):
        inject(page)
        try:
            page.evaluate("""() => { const sr=document.getElementById('blink-host')?.shadowRoot || [...document.querySelectorAll('div')].map(d=>d.shadowRoot).find(Boolean); window.__sr=sr; }""")
            page.evaluate("()=>{const h=[...document.querySelectorAll('*')].find(e=>e.shadowRoot&&e.shadowRoot.getElementById('blink-tab-create')); h.shadowRoot.getElementById('blink-tab-create').click();}"); page.wait_for_timeout(600)
        except Exception as e: print("overlay-create err",e)
    allerrs += surface(P,"overlay-create","%s/__fake.html"%BASE, setup=fake_page, actions=overlay_create, w=1280, h=800)
    b.close()
print("TOTAL ERRORS:", len(allerrs))
