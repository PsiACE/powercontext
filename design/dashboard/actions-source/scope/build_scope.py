import json
from pathlib import Path

from jinja2 import DictLoader, Environment


def bundle():
    folder = Path(__file__).parent

    def load(file):
        return (folder / file).read_text()

    labels = json.loads(load("labels.json"))
    labels.update(
        scope_pinned="星标空间",
        scope_pin="添加星标",
        scope_unpin="取消星标",
        scope_all_pins="全部星标空间",
        scope_pin_key="星标",
        scope_pin_limit="最多为 40 个空间添加星标。",
        scope_find_all="搜索空间名称或路径",
        scope_find_name="搜索空间名称或路径",
        scope_details="空间详情",
    )
    opts = load("scope-options.html").split("<script>")[0] + "</div>"
    templates = Environment(autoescape=True, loader=DictLoader({"components/scope-options.html": opts}))
    switch = templates.from_string(load("scope-context.html")).render(
        scope="CURRENT_SCOPE",
        scope_descriptor={"scope_id": "CURRENT_SCOPE", "title": "CURRENT_TITLE"},
        t=labels,
        page="home",
    )
    switch = (
        switch
        .replace('hx-get="/dashboard/home"', 'onsubmit="return false"')
        .replace('class="scope-form"', 'class="scope-form"')
        .replace("data-scope-trigger hidden", 'data-scope-trigger hidden data-do="switch"')
    )
    hub = templates.from_string(
        '<details class="scope-hub'
        + load("navigation.html").split('<details class="scope-hub')[1].split("</details>")[0]
        + "</details>"
    ).render(t=labels)
    tree = load("scope-tree.js").replace("import './vendor/wa-tree.js';", "").replace("export function", "function")
    library = load("wa-tree.js").replace("export{z as default};", "")
    nav = (
        load("scope-navigation.js")
        .replace("import('/dashboard/static/scope-tree.js')", "Promise.resolve({mountScopeTree})")
        .replace(
            "target.onclick = () => choose(id);",
            "if (!sidebar) target.dataset.do='scope:'+indexOfScope(id);target.onclick = () => choose(id);",
        )
        .replace(
            "  window.mountScopeNavigation = mount;",
            "  window.mountScopeNavigation = (...args) => { reads.clear();mount(...args) };",
        )
    )
    return "\n".join([
        "const switchMarkup=" + json.dumps(switch, ensure_ascii=False),
        "const hubMarkup=" + json.dumps(hub, ensure_ascii=False),
        "const scopeWords=" + json.dumps(labels, ensure_ascii=False),
        ";(()=>{",
        library,
        "})();",
        tree,
        ";(function(fetch,localStorage,navigator){",
        nav,
        "})(scopeResponse,offlineStars,{});",
    ])
