"""Public menu regression with all third-party network access blocked."""
import os
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args): pass

server = ThreadingHTTPServer(("127.0.0.1", 0), Quiet)
threading.Thread(target=server.serve_forever, daemon=True).start()
url = f"http://127.0.0.1:{server.server_port}/"
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH", "/usr/bin/chromium"), args=["--no-sandbox"])
    page = browser.new_page(viewport={"width": 390, "height": 844})
    page.route("https://**", lambda r: r.abort())
    page.goto(url)
    images = page.locator("#dynamicMenuContainer img[data-page]")
    images.first.wait_for()
    assert images.count() == 7, images.count()
    page.wait_for_function("document.querySelector('#dynamicMenuContainer img[data-page]').naturalWidth > 0")
    images.first.click()
    page.locator("#menuLightbox").wait_for(state="visible")
    page.locator("#lightboxZoomIn").click()
    assert page.locator("#lightboxZoomLevel").inner_text() != "100%"
    page.locator("#lightboxClose").click()
    assert not page.locator("#menuLightbox").is_visible()
    print("Public fallback menu: 7 saved pages and zoom work with Firebase blocked.")
    browser.close()
