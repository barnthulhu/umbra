#!/usr/bin/env python3
"""Bundle the interface with a simulated router into one preview file."""
import pathlib, re, sys
root = pathlib.Path(__file__).resolve().parent.parent
www = root / "package/umbra/files/www"
html = (www / "umbra.html").read_text()
html = re.sub(r'<meta http-equiv="Content-Security-Policy".*?>\n', "", html)
html = html.replace('<link rel="stylesheet" href="/umbra/style.css">', "<style>" + (www / "umbra/style.css").read_text() + "</style>")
js = (root / "tests/demo.js").read_text() + (www / "umbra/app.js").read_text()
html = html.replace('<script src="/umbra/app.js"></script>', "<script>" + js + "</script>")
html = html.replace("<span>Umbra</span></p>", "<span>Umbra</span><small>Preview</small></p>")
html = html.replace('<p class="name">Umbra</p>', '<p class="name">Umbra preview (simulated router)</p>')
pathlib.Path(sys.argv[1]).write_text(html)
