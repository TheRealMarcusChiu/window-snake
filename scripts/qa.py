"""Browser QA for Window Snake.

Usage: python3 scripts/qa.py            # serves the repo on a free port
       BASE_URL=https://host/path/ python3 scripts/qa.py
Screenshots go to QA_OUT (default /root/window-snake-ops/screens).
"""
import os, socket, subprocess, sys, time
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
OUT = Path(os.environ.get("QA_OUT", "/root/window-snake-ops/screens"))
OUT.mkdir(parents=True, exist_ok=True)
failures = []


def check(ok, label):
    print(("PASS " if ok else "FAIL ") + label)
    if not ok:
        failures.append(label)


def serve():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); port = s.getsockname()[1]; s.close()
    proc = subprocess.Popen([sys.executable, "-m", "http.server", str(port), "--bind", "127.0.0.1", "--directory", str(ROOT)],
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(50):
        try:
            socket.create_connection(("127.0.0.1", port), 0.2).close(); break
        except OSError:
            time.sleep(0.1)
    return proc, f"http://127.0.0.1:{port}/"


def watch(page, errors):
    page.on("console", lambda m: m.type == "error" and errors.append(f"console: {m.text}"))
    page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    page.on("response", lambda r: r.status >= 400 and errors.append(f"http {r.status}: {r.url}"))
    page.on("requestfailed", lambda r: errors.append(f"failed: {r.url}"))


def board(page, key):
    return page.get_attribute("#board", f"data-{key}")


def head(page):
    return tuple(int(n) for n in board(page, "head").split(","))


def wait_status(page, status, ms=6000):
    try:
        page.wait_for_function(f"document.querySelector('#board').dataset.status === '{status}'", timeout=ms)
        return True
    except Exception:
        return False


def no_overflow(page):
    return page.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth && document.body.scrollWidth <= innerWidth")


BOARD_FIT = """(() => {
  const m = new DOMMatrix(getComputedStyle(document.querySelector('#photo')).transform);
  const b = { left: 1052 * m.a + m.e, top: 477 * m.a + m.f, right: 1425 * m.a + m.e, bottom: 905 * m.a + m.f };  // BOX in app.js
  const chrome = [...document.querySelectorAll('#masthead > *, .controls button')].map((e) => e.getBoundingClientRect());
  const hits = chrome.filter((r) => r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top).length;
  const inside = b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight;
  return { cell: (b.bottom - b.top) / 16, hits, inside };
})()"""


def run(base):
    with sync_playwright() as p:
        browser = p.chromium.launch()

        # Desktop, keyboard
        errors = []
        ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        page = ctx.new_page(); watch(page, errors)
        page.goto(base); page.wait_for_load_state("networkidle")
        check(page.evaluate("document.querySelector('#photo').naturalWidth") == 1800, "photo bundled and decoded (1800px)")
        check(page.get_attribute("html", "data-theme") == "night", "night is the default theme")
        check(board(page, "status") == "ready", "starts in ready state")
        page.screenshot(path=str(OUT / "desktop-night-ready.png"))

        start = head(page)
        page.keyboard.press("Space")
        check(wait_status(page, "running", 1000), "Space starts the game")
        page.wait_for_timeout(500)
        moved = head(page)
        check(moved[0] == start[0] and moved[1] < start[1], f"snake moves up on its own {start} -> {moved}")
        page.keyboard.press("ArrowLeft")
        page.wait_for_timeout(400)
        check(head(page)[0] < moved[0], "ArrowLeft turns the snake left")
        page.keyboard.press("d")  # reverse of left: must be ignored
        page.keyboard.press("w")
        page.wait_for_timeout(400)
        check(board(page, "status") == "running", "queued reverse (left -> d) is ignored, no self-kill")

        # Screenshot only after pausing: a slow capture while running can let the snake hit the wall first
        page.keyboard.press("Space")
        check(wait_status(page, "paused", 500), "Space pauses")
        frozen = head(page); page.wait_for_timeout(500)
        check(head(page) == frozen, "paused snake does not move")
        check("Paused" in page.inner_text("#status"), "paused status message shown")
        page.screenshot(path=str(OUT / "desktop-night-paused.png"))

        page.keyboard.press("r")
        check(board(page, "status") == "running" and board(page, "length") == "3", "R restarts a fresh running game")
        check(wait_status(page, "over", 6000), "snake dies at the top wall")
        check(page.inner_text("#play") == "Play again", "game over offers Play again")
        page.screenshot(path=str(OUT / "desktop-night-over.png"))
        page.click("#play")
        check(board(page, "status") == "running", "Play again button restarts")

        # Space after clicking Restart pauses once; it must not press Restart again
        page.click("#restart")
        check(board(page, "status") == "running" and board(page, "length") == "3", "Restart button restarts")
        page.keyboard.press("Space")
        check(board(page, "status") == "paused", "Space after Restart click pauses (no re-restart, no double toggle)")
        page.keyboard.press("Space")
        check(board(page, "status") == "running", "second Space resumes")
        # Native button activation still works for a keyboard-focused Restart
        page.focus("#restart"); page.keyboard.press("Space")
        check(board(page, "status") == "running" and board(page, "length") == "3", "Space on focused Restart activates it natively")

        # Settings: pause on open, day theme persists across reload
        page.click("#open-settings")
        check(page.evaluate("document.querySelector('#settings').open"), "settings dialog opens")
        check(board(page, "status") == "paused", "opening settings pauses")
        check("Sean Pollock / Unsplash" in page.inner_text("#settings"), "photo credit in settings")
        check("Reach the white windows" in page.inner_text("#settings"), "objective in settings")
        page.click("#settings button[value=close]")
        check(not page.evaluate("document.querySelector('#settings').open"), "Done closes settings")
        page.keyboard.press("Space")
        check(board(page, "status") == "running" and not page.evaluate("document.querySelector('#settings').open"),
              "Space after Done resumes (does not reopen Settings)")
        page.keyboard.press("Space")
        check(board(page, "status") == "paused", "next Space pauses (single toggle)")
        page.click("#open-settings")
        page.check("input[value=day]")
        check(page.get_attribute("html", "data-theme") == "day", "Day applies immediately")
        page.keyboard.press("Escape")
        check(not page.evaluate("document.querySelector('#settings').open"), "Escape closes settings")
        page.keyboard.press("Space")
        check(board(page, "status") == "running", "Space after Escape resumes")
        page.reload(); page.wait_for_load_state("networkidle")
        check(page.get_attribute("html", "data-theme") == "day", "Day persists after reload")
        page.screenshot(path=str(OUT / "desktop-day-ready.png"))
        page.keyboard.press("Space"); page.wait_for_timeout(700)
        page.screenshot(path=str(OUT / "desktop-day-running.png"))

        # Visibility loss pauses
        page.evaluate("Object.defineProperty(document, 'hidden', {value: true, configurable: true}); document.dispatchEvent(new Event('visibilitychange'))")
        check(board(page, "status") == "paused", "visibility loss pauses")

        # Best score: stored value shown, garbage ignored
        page.evaluate("localStorage.setItem('ws-best', '7')"); page.reload()
        check(page.inner_text("#best") == "7", "best score read from storage")
        page.evaluate("localStorage.setItem('ws-best', 'abc')"); page.reload()
        check(page.inner_text("#best") == "0", "invalid stored best falls back to 0")

        # Visible focus
        page.keyboard.press("Tab")
        outline = page.evaluate("getComputedStyle(document.activeElement).outlineStyle")
        check(page.evaluate("document.activeElement.tagName") == "BUTTON" and outline != "none", "keyboard focus is visible")
        check(not errors, "desktop: no console/page/network errors " + "; ".join(errors))
        ctx.close()

        # Phones: touch, buttons, overflow
        for w, h in [(390, 844), (320, 568), (844, 390), (667, 375)]:
            errors = []
            ctx = browser.new_context(viewport={"width": w, "height": h}, has_touch=True, is_mobile=True, device_scale_factor=2)
            page = ctx.new_page(); watch(page, errors)
            page.goto(base); page.wait_for_load_state("networkidle")
            check(no_overflow(page), f"{w}x{h}: no horizontal overflow")
            small = page.evaluate("[...document.querySelectorAll('button')].filter(b => b.checkVisibility()).filter(b => { const r = b.getBoundingClientRect(); return r.width < 44 || r.height < 44 }).length")
            check(small == 0, f"{w}x{h}: all buttons >= 44px")
            overlap = page.evaluate("""(() => { const a = document.querySelector('#masthead').getBoundingClientRect(), b = document.querySelector('.controls').getBoundingClientRect();
                return a.bottom > b.top && a.right > b.left && b.right > a.left })()""")
            check(not overlap, f"{w}x{h}: title and controls do not overlap")
            fit = page.evaluate(BOARD_FIT)
            check(fit["inside"] and fit["hits"] == 0, f"{w}x{h}: board on screen, clear of title and buttons {fit}")
            check(fit["cell"] >= 16, f"{w}x{h}: board readable, cell {fit['cell']:.1f}px >= 16")
            page.screenshot(path=str(OUT / f"mobile-{w}x{h}-ready.png"))

            page.tap("#play")
            check(board(page, "status") == "running", f"{w}x{h}: tap Start runs")
            x0 = head(page)[0]
            page.tap("[data-dir=right]"); page.wait_for_timeout(400)
            check(head(page)[0] > x0, f"{w}x{h}: Right button steers")
            # swipe left->down: pointer drag on the tower
            cx, cy = w * 0.55, h * 0.5
            page.mouse.move(cx, cy); page.mouse.down(); page.mouse.move(cx, cy + 80, steps=4); page.mouse.up()
            y0 = head(page)[1]; page.wait_for_timeout(400)
            check(head(page)[1] > y0, f"{w}x{h}: swipe down steers")
            if w == 390:  # swipe that ends over the controls still counts (pointer capture)
                x0 = head(page)[0]
                page.mouse.move(w * 0.9, h - 190); page.mouse.down(); page.mouse.move(w * 0.1, h - 40, steps=4); page.mouse.up()
                page.wait_for_timeout(400)
                check(head(page)[0] < x0, f"{w}x{h}: swipe ending on controls steers left")
            page.screenshot(path=str(OUT / f"mobile-{w}x{h}-running.png"))
            check(not errors, f"{w}x{h}: no errors " + "; ".join(errors))
            ctx.close()

        # Storage blocked (privacy mode / sandboxed iframe) must not break play or settings
        errors = []
        ctx = browser.new_context(viewport={"width": 1024, "height": 768}, reduced_motion="reduce")
        ctx.add_init_script("Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError') } })")
        page = ctx.new_page(); watch(page, errors)
        page.goto(base); page.wait_for_load_state("networkidle")
        page.keyboard.press("ArrowRight"); page.wait_for_timeout(400)
        check(board(page, "status") == "running", "storage blocked: game still starts")
        page.click("#open-settings"); page.check("input[value=day]"); page.keyboard.press("Escape")
        check(page.get_attribute("html", "data-theme") == "day", "storage blocked: theme still switches")
        page.screenshot(path=str(OUT / "storage-blocked-reduced-motion.png"))
        check(not errors, "storage blocked: no errors " + "; ".join(errors))
        ctx.close()
        browser.close()


if __name__ == "__main__":
    base = os.environ.get("BASE_URL")
    proc = None
    if not base:
        proc, base = serve()
    try:
        run(base)
    finally:
        if proc:
            proc.terminate()
    print(f"\n{len(failures)} failure(s); screenshots in {OUT}")
    sys.exit(1 if failures else 0)
