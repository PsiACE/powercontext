import base64
import json
import re
from pathlib import Path

from scope.build_scope import bundle

root = Path(__file__).resolve().parent
dest = root.parent
static = dest.parents[1] / "src/powercontext/server/dashboard/static"


def asset(name):
    return root / name if (root / name).is_file() else static / name


def read(name):
    return asset(name).read_text()


def data(name):
    ext = "svg+xml" if name.endswith(".svg") else "png"
    return "data:image/" + ext + ";base64," + base64.b64encode(asset(name).read_bytes()).decode()


p = read("product.html").replace("ACCESS_JS", read("access.js"))
p = (
    p
    .replace("SCOPE_COMPONENT", bundle())
    .replace("DESIGN_COMPONENT", read("collaboration.js"))
    .replace("PROTOTYPE_CSS", read("prototype.css") + "\n" + read("workflows.css") + read("usage.css"))
    .replace(
        "FLOW_ACTIONS",
        read("workflows.js")
        + read("usage.js")
        + read("source-preview.js")
        + read("discovery.js")
        + read("library.js")
        + read("focus.js")
        + read("return.js")
        + "\nconst uxGuides="
        + json.dumps({k: read("guide-" + k + ".html") for k in ("zh", "en")}, ensure_ascii=False)
        + "\n"
        + "\n".join(read(name + ".js") for name in ("continuity", "operations", "surfaces", "commands")),
    )
)
p = (
    p
    .replace("NAVIGATION_JS", read("navigation.js"))
    .replace("HOME_DESIGN", read("desk.js"))
    .replace(
        "</style>",
        "\n"
        + read("design.css")
        + read("density.css")
        + read("library.css")
        + read("focus.css")
        + read("return.css")
        + read("standards.css")
        + read("continuity.css")
        + "\n</style>",
        1,
    )
)
p = re.sub(r'<link rel="stylesheet" href="([^"]+)">', lambda m: "<style>" + read(m[1]) + "</style>", p)
p = re.sub(r'<script src="([^"]+)"></script>', lambda m: "<script>" + read(m[1]) + "</script>", p)
p = re.sub(r"url\(((?:vendor/icons/)?[\w-]+\.svg)\)", lambda m: "url(" + data(m[1]) + ")", p)
imgs = {
    x.stem: data(str(Path(folder) / x.name))
    for folder in ("brand", "vendor/icons")
    for x in sorted(asset(folder).glob("*"))
    if "favicon" not in x.name
}
p = (
    p
    .replace("const $=s=>", "const imgs=" + json.dumps(imgs) + ";const $=s=>")
    .replace("vendor/icons/${k}.svg", "${imgs[k]}")
    .replace(
        "brand/powercontext-${dark?'reverse':'color'}.png", "${imgs[dark?'powercontext-reverse':'powercontext-color']}"
    )
)
symbols = "".join(
    '<symbol id="ic-'
    + x.stem
    + '" viewBox="0 0 24 24">'
    + x.read_text().split(">", 1)[1].split("</svg>")[0]
    + "</symbol>"
    for x in sorted((root / "vendor/icons").glob("*.svg"))
)
p = p.replace("<body>", '<body><svg xmlns="http://www.w3.org/2000/svg" style="display:none">' + symbols + "</svg>")
studio = read("studio.html").replace("PRODUCT_SOURCE", json.dumps(p, ensure_ascii=False).replace("</", "<\\/"))
(dest / "dashboard-actions.html").write_text(studio.rstrip() + "\n")
(dest / "ui-standards.html").write_text(read("guide.html").replace("actions-source/", root.name + "/"))
print(len(studio.encode()))
