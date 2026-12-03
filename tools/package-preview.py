"""Pack the sample-only browser experience into a single offline HTML file."""
import base64
import json
import mimetypes
from pathlib import Path
project=Path(__file__).resolve().parents[1]
ui=project/"ui"
html=(ui/"index.html").read_text().replace('<link rel="stylesheet" href="studio.css">','<style>'+(ui/"studio.css").read_text()+'</style>')
assets={str(path.relative_to(ui)):"data:"+mimetypes.guess_type(path.name)[0]+";base64,"+base64.b64encode(path.read_bytes()).decode() for path in sorted((ui/"media").iterdir())}
for script in ["seed.js","studio.js"]:
    content=(ui/script).read_text()
    if script=="seed.js":content="window.bundledMedia="+json.dumps(assets)+";\n"+content
    html=html.replace(f'<script src="{script}"></script>',"<script>"+content+"</script>")
(project/"双击体验.html").write_text(html)
