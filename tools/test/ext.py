import sys, os, tempfile, threading, socketserver, http.server, json, re
from playwright.sync_api import sync_playwright
# usage: python3 tools/test/ext.py <extension folder>   (loads the real unpacked extension in Chromium)
EXT=sys.argv[1]
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(s,*a): pass
    def do_GET(s):
        s.send_response(200); s.send_header("Content-Type","text/html"); s.end_headers(); s.wfile.write(b"<!doctype html><title>t</title><body>plain page</body>")
socketserver.ThreadingTCPServer.allow_reuse_address=True
srv=socketserver.ThreadingTCPServer(("127.0.0.1",0),H); threading.Thread(target=srv.serve_forever,daemon=True).start()
PAGE=f"http://127.0.0.1:{srv.server_address[1]}/x.html"
out=[]
def check(n,ok,extra=""): out.append(ok); print(("PASS " if ok else "FAIL ")+n+(" -> "+str(extra) if (extra!="" and not ok) else ""), flush=True)
with sync_playwright() as p:
    ud=tempfile.mkdtemp()
    ctx=p.chromium.launch_persistent_context(ud, channel="chromium", headless=True,
        args=[f"--disable-extensions-except={EXT}", f"--load-extension={EXT}", "--no-sandbox", "--host-resolver-rules=MAP b 127.0.0.1"], viewport={"width":1280,"height":800})
    ctx.set_default_timeout(8000)
    sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker", timeout=15000)
    ext_id = sw.url.split("/")[2]; print("extension id:", ext_id, flush=True)
    check("service worker starts", True)
    ver = sw.evaluate("chrome.runtime.getManifest().version"); print("manifest version:", ver)
    perms = sw.evaluate("chrome.runtime.getManifest().permissions"); print("permissions:", perms)
    import time; time.sleep(1.5)
    rules = sw.evaluate("chrome.declarativeNetRequest.getDynamicRules().then(r=>r.length)")
    check("DNR rules installed (2 base + starter shortcuts)", rules>=5, rules)
    seeded = sw.evaluate("chrome.storage.sync.get(null).then(d=>Object.keys(d).filter(k=>k.startsWith('s:')).sort())")
    check("starter shortcuts seeded", seeded==["s:docs","s:gh","s:mail"], seeded)
    pg=ctx.new_page(); errs=[]
    pg.on("pageerror", lambda e: errs.append(str(e)))
    # --- redirects via DNR ---
    pg.route(re.compile(r"^https://(docs|github)\.com/.*|^https://docs\.google\.com/.*|^https://github\.com/.*"), lambda r: r.fulfill(content_type="text/html", body="<title>dest</title>destination"))
    try:
        pg.goto("http://b/docs", wait_until="commit"); pg.wait_for_timeout(1200)
    except Exception as e: print("goto err", str(e)[:100])
    check("b/docs redirects to Google Docs", pg.url.startswith("https://docs.google.com"), pg.url)
    try: pg.goto("http://b/gh/vercel", wait_until="commit"); pg.wait_for_timeout(1200)
    except Exception as e: print("goto err", str(e)[:100])
    check("b/gh/vercel redirects to github.com/vercel", pg.url.startswith("https://github.com/vercel"), pg.url)
    try: pg.goto("http://b/", wait_until="commit"); pg.wait_for_timeout(1500)
    except Exception as e: print("goto err", str(e)[:100])
    check("b/ opens the options page", pg.url.startswith(f"chrome-extension://{ext_id}/options.html"), pg.url)
    tok = pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--surface-page').trim()")
    check("options page loads tokens.css (real extension context)", tok.upper()=="#0F0F0F", tok)
    n=pg.evaluate("document.querySelectorAll('#tableBody > div').length"); check("options page lists the 3 starter shortcuts", n==3, n)
    try: pg.goto("http://b/nonsense", wait_until="commit"); pg.wait_for_timeout(1500)
    except Exception as e: print("goto err", str(e)[:100])
    check("unknown slug opens not-found page", "notfound.html" in pg.url and "slug=nonsense" in pg.url, pg.url)
    tok = pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--surface-page').trim()")
    check("not-found page loads tokens.css", tok.upper()=="#0F0F0F", tok)
    # --- overlay stylesheet through a web page (WAR + @import) ---
    pg2=ctx.new_page(); pg2.goto(PAGE)
    res = pg2.evaluate("""async (id) => {
      const host=document.createElement('div'); document.body.appendChild(host); const sr=host.attachShadow({mode:'open'});
      const link=document.createElement('link'); link.rel='stylesheet'; link.href=`chrome-extension://${id}/overlay.css`; sr.appendChild(link);
      const root=document.createElement('div'); root.id='blink-root'; sr.appendChild(root);
      await new Promise(r=>{link.onload=r; link.onerror=r; setTimeout(r,3000)}); await new Promise(r=>setTimeout(r,400));
      const cs=getComputedStyle(root); return {base: cs.getPropertyValue('--surface-base').trim(), bg: cs.backgroundColor, radius: cs.borderRadius, blur: cs.backdropFilter};
    }""", ext_id)
    print("overlay computed:", res)
    check("overlay.css @import of tokens.css works from a web page (WAR)", res["base"].upper()=="#161616" and res["bg"]=="rgb(22, 22, 22)", res)
    check("overlay panel: solid background, 24px radius, no blur", res["radius"]=="24px" and res["blur"] in ("none",""), res)
    ctx.close()
print(f"RESULT {sum(out)}/{len(out)}")
