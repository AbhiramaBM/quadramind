from pathlib import Path
import re


def test_index_and_static_assets_serve_200(client):
    idx = client.get("/")
    assert idx.status_code == 200
    html = idx.text
    assert "/static/vendor/chart.umd.min.js" in html
    assert "/static/css/app.css" in html
    assert "/static/js/app.js" in html

    assert client.get("/static/vendor/chart.umd.min.js").status_code == 200
    assert client.get("/static/css/app.css").status_code == 200
    assert client.get("/favicon.ico").status_code == 204


def test_all_es_module_imports_resolve(client):
    js_root = Path("web/js")
    for f in js_root.rglob("*.js"):
        rel = f.relative_to("web").as_posix()
        r = client.get(f"/static/{rel}")
        assert r.status_code == 200, rel
        for m in re.findall(r'from\s+"(\.[^"]+)"', r.text):
            target = (f.parent / m).resolve()
            assert target.exists(), f"Broken JS import {m} in {f}"


def test_routes_theme_responsive_and_charts_present():
    app_js = Path("web/js/app.js").read_text(encoding="utf-8")
    for route_path in (
        "/login", "/register", "/forgot-password", "/reset-password", "/verify-email",
        "/", "/companion", "/knowledge", "/assess", "/mood", "/journal", "/analytics",
        "/history", "/reports", "/selfcare", "/settings", "/help", "/health",
    ):
        assert f'route("{route_path}"' in app_js

    css = Path("web/css/app.css").read_text(encoding="utf-8")
    assert '@media (max-width: 820px)' in css
    assert '@media (prefers-reduced-motion: reduce)' in css
    assert ':root[data-theme="dark"]' in css

    html = Path("web/index.html").read_text(encoding="utf-8")
    assert 'localStorage.getItem("qm_theme")' in html

    ui_js = Path("web/js/ui.js").read_text(encoding="utf-8")
    assert "window.Chart" in ui_js
    assert "renderMarkdown" in ui_js


def test_no_local_ai_remnants_in_active_code():
    root = Path(".")
    for f in root.rglob("*"):
        if not f.is_file():
            continue
        s = f.as_posix()
        if any(x in s for x in (".venv/", ".git/", "data/", "__pycache__/", ".pytest_cache/", "PROJECT_AUDIT.md", "PROJECT_PROGRESS.md", "docs/", "README.md")):
            continue
        if f.suffix in (".py", ".js", ".html", ".css", ".bat", ".txt"):
            txt = f.read_text(encoding="utf-8", errors="ignore").lower()
            if f.name == "test_frontend.py":
                continue
            assert "ollama" not in txt, f"Found ollama in {f}"
            assert "gemma" not in txt, f"Found gemma in {f}"
