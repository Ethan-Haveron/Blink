import sys, re, json, threading, http.server, socketserver
from playwright.sync_api import sync_playwright
# usage: python3 tools/test/func.py <extension folder>
ROOT=sys.argv[1]; PORT=0
import os
src=open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'shoot.py')).read()
MOCK=eval('"""'+re.search(r'MOCK = """(.*?)"""', src, re.S).group(1)+'"""')
MOCK=MOCK.replace("set: wrap(async o => {", "set: wrap(async o => { if (window.__log && name==='sync') window.__log(JSON.stringify(Object.keys(o)));")
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s,*a,**k): super().__init__(*a, directory=ROOT, **k)
    def log_message(s,*a): pass
socketserver.TCPServer.allow_reuse_address=True
srv=socketserver.ThreadingTCPServer(("127.0.0.1",PORT),H); threading.Thread(target=srv.serve_forever,daemon=True).start()
BASE=f"http://127.0.0.1:{srv.server_address[1]}"
res=[]
def check(name, ok, extra=""): res.append(ok); print(("PASS " if ok else "FAIL ")+name+(" "+str(extra) if extra and not ok else ""))
def newpage(b, errs, log=None):
    ctx=b.new_context(viewport={"width":1440,"height":900}); ctx.add_init_script(MOCK)
    if log is not None: ctx.expose_function("__log", lambda s: log.append(s))
    ctx.set_default_timeout(4000); pg=ctx.new_page(); pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: errs.append(m.text) if m.type=="error" else None)
    return ctx,pg
with sync_playwright() as p:
    b=p.chromium.launch(); errs=[]
    # ---------- options ----------
    ctx,pg=newpage(b,errs); pg.goto(BASE+"/options.html"); pg.wait_for_timeout(600)
    rows=lambda: pg.locator("#tableBody > div").count()
    check("options: 5 seeded rows", rows()==5, rows())
    pg.fill("#searchInput","git"); pg.wait_for_timeout(300)
    check("options: search filters to 2 rows", rows()==2, rows())
    pg.fill("#searchInput",""); pg.wait_for_timeout(300)
    pg.click("#createBtn"); pg.wait_for_timeout(300)
    check("options: create dialog opens", pg.locator("#modalBackdrop").is_visible())
    pg.fill("#modalSlug","newone"); pg.fill("#modalUrl","example.org/x"); pg.click("#modalSubmit"); pg.wait_for_timeout(600)
    check("options: created shortcut appears", rows()==6 and "newone" in pg.inner_text("#tableBody"), rows())
    check("options: dialog closed after save", not pg.locator("#modalBackdrop").is_visible())
    first=pg.locator("#tableBody > div").first; before=rows()
    first.hover(); btn=first.locator('button[aria-label^="Delete"]').first
    btn.click(); pg.wait_for_timeout(400)
    check("options: delete removes row", rows()==before-1, rows())
    check("options: undo toast visible", pg.locator("#toast").is_visible())
    pg.click("#toastUndo"); pg.wait_for_timeout(600)
    check("options: undo restores row", rows()==before, rows())
    pg.click("#menuBtn"); pg.wait_for_timeout(200)
    check("options: menu opens", pg.locator("#menuDropdown").is_visible())
    check("options: no theme toggle", pg.locator('[aria-label*="heme"]').count()==0)
    ctx.close()
    # ---------- notfound ----------
    log=[]; ctx,pg=newpage(b,errs,log)
    pg.route(re.compile(r"^https?://(?!127\.0\.0\.1).*"), lambda r: r.abort())
    pg.goto(BASE+"/notfound.html?slug=standup"); pg.wait_for_timeout(500)
    check("notfound: slug shown", "standup" in pg.inner_text("#slugBadge"))
    check("notfound: no theme toggle", pg.locator('[aria-label*="heme"]').count()==0)
    pg.fill("#urlField","example.com/standup")
    try: pg.click("#createForm button[type=submit]"); pg.wait_for_timeout(800)
    except Exception as e: errs.append("nf click: "+str(e))
    check("notfound: saves shortcut to sync storage", any("s:standup" in l for l in log), log)
    ctx.close()
    # ---------- overlay ----------
    ctx,pg=newpage(b,errs)
    pg.route(BASE+"/__fake.html", lambda r: r.fulfill(content_type="text/html", body="<!doctype html><body style='margin:0'><h1>Site</h1></body>"))
    pg.goto(BASE+"/__fake.html")
    pg.evaluate("""async () => { await new Promise((res,rej)=>{const s=document.createElement('script');s.src='/storage.js';s.onload=res;s.onerror=rej;document.head.appendChild(s);});
      window.__blinkMsg = async (m) => { const S=BlinkStorage;
        if (m.type==='GET_SHORTCUTS') return {ok:true, shortcuts: await S.getShortcuts(), stats: await S.getSyncStats()};
        if (m.type==='SAVE_SHORTCUT') { const r=await S.saveShortcut(m.slug,m.url,{oldSlug:m.oldSlug}); return {ok:true,result:r,shortcuts:await S.getShortcuts(),stats:await S.getSyncStats()}; }
        if (m.type==='DELETE_SHORTCUT') { await S.deleteShortcut(m.slug); return {ok:true,shortcuts:await S.getShortcuts(),stats:await S.getSyncStats()}; }
        return {ok:true}; };
      const s=document.createElement('script'); s.src='/overlay.js'; document.head.appendChild(s); }""")
    pg.wait_for_timeout(900)
    SR="(()=>[...document.querySelectorAll('*')].find(e=>e.shadowRoot&&e.shadowRoot.getElementById('blink-root'))?.shadowRoot)()"
    q=lambda js: pg.evaluate(f"()=>{{const sr={SR}; return sr? ({js}) : null}}")
    check("overlay: mounts", q("true") is True)
    n=lambda: q("sr.querySelectorAll('#blink-list > *').length")
    check("overlay: lists 5 shortcuts", n()==5, n())
    check("overlay: no theme toggle", q("sr.getElementById('blink-btn-theme')===null") is True)
    q("sr.getElementById('blink-tab-create').click()"); pg.wait_for_timeout(500)
    check("overlay: create tab switches", q("sr.getElementById('blink-segmented').dataset.active")=="create", q("sr.getElementById('blink-segmented').dataset.active"))
    pg.evaluate(f"()=>{{const sr={SR}; const s=sr.getElementById('blink-input-slug'); s.value='ovtest'; s.dispatchEvent(new Event('input',{{bubbles:true}})); const u=sr.getElementById('blink-input-url'); u.value='example.com/ov'; u.dispatchEvent(new Event('input',{{bubbles:true}})); sr.getElementById('blink-form').requestSubmit();}}")
    pg.wait_for_timeout(900)
    q("sr.getElementById('blink-tab-list').click()"); pg.wait_for_timeout(500)
    check("overlay: saved shortcut listed", n()==6, n())
    pg.keyboard.press("Escape"); pg.wait_for_timeout(600)
    check("overlay: Esc closes", q("true") is None)
    ctx.close(); b.close()
real=[e for e in errs if "ERR_" not in e and "Failed to load resource" not in e and "net::" not in e]
print("page errors:", real if real else "none (ignoring blocked external requests)")
print(f"RESULT {sum(res)}/{len(res)} passed")
