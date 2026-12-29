from pathlib import Path

from markdown_it import MarkdownIt

root = Path(__file__).resolve().parents[1]


def write(name, title, body):
    doc = (
        """<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>"""
        + title
        + """</title><style>
 *{box-sizing:border-box}body{margin:0;color:#20334c;font:16px/1.8 system-ui,sans-serif;background:white}a{color:#0055d8;text-underline-offset:4px;text-decoration-thickness:1px}a:hover{color:#00379d}header{display:flex;gap:18px;align-items:center;flex-wrap:wrap;padding:14px 4vw;border-bottom:1px solid #dce3ed;background:white}header b{margin-right:auto}main{width:min(1110px,92%);margin:40px auto 100px}h1,h2,h3{line-height:1.4;letter-spacing:-.02em;color:#13274a}h1{font-size:32px;margin-bottom:24px}h2{margin:52px 0 18px;border-top:2px solid #cdd9ea;padding-top:24px}p,li{max-width:930px}main>p:first-of-type{font-size:19px}th,td{border-bottom:1px solid #dce3ed;vertical-align:top;padding:12px;text-align:left;min-width:175px}th{background:#eff5ff}table{font-size:15px;border-collapse:collapse;width:100%}.table{overflow:auto}code{font-size:.92em;background:#eef4fc;overflow-wrap:anywhere}pre{overflow:auto;padding:14px;background:#eef4fc}li{margin-bottom:10px}img{max-width:100%;border:1px solid #dde5ef;border-radius:8px}nav{display:flex;gap:8px 14px;flex-wrap:wrap;line-height:1.55}nav a{padding:4px 6px}aside{background:#f2f6fb;border-left:3px solid #0059ff;padding:14px 20px}button{font:inherit;color:inherit;background:#fff;padding:4px 10px;border:1px solid #bbcadd;border-radius:6px;cursor:pointer}textarea{width:100%;font:inherit}details{margin-top:16px}summary{cursor:pointer;color:#0059ff}.comment{background:#fcf7e7;padding:12px 18px;border-radius:8px}summary:hover{text-decoration:underline}@media print{header,details,nav{display:none}main{width:100%;margin:0}body,table{font-size:11pt}tr,img{break-inside:avoid}pre{white-space:pre-wrap}h2{break-after:avoid}}
 </style><header><b>PowerContext　 /　 Dashboard</b><a href="dashboard-actions.html">交互设计</a><a href="actions-review.html">评审建议</a><a href="dashboard-coverage.html">覆盖清单</a><button id="export">导出页内批注</button></header><main>"""
        + body
        + """</main>
 <script>
 const headings=Array.from(document.querySelectorAll('h2'))
 const nav=document.createElement('nav')
 headings[0].before(nav)
 const entries=[]
 headings.forEach((h,i)=>{
 const a=document.createElement('a');h.id=h.id||'section'+i;a.href='#'+h.id;a.textContent=h.textContent;nav.append(a)
 const key='pc-review-'+location.pathname+h.id
 const el=document.createElement('details')
 el.innerHTML='<summary>添加批注</summary><div class="comment"><textarea rows="3" aria-label="批注" placeholder="填写本节建议。仅保存于当前浏览器。关闭前可导出。"></textarea><span></span></div>'
 h.after(el)
 const t=el.querySelector('textarea')
 try{t.value=localStorage.getItem(key)||''}catch{}
 const update=()=>{el.querySelector('summary').textContent=t.value?'查看批注 · '+t.value.slice(0,30):'添加批注'}
 t.oninput=()=>{update();try{localStorage.setItem(key,t.value)}catch{el.querySelector('span').textContent='无法在本机保存。请导出批注。'}}
 entries.push([h.textContent,t]);update()
 })
 document.getElementById('export').onclick=()=>{let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([entries.filter(e=>e[1].value).map(e=>'## '+e[0]+'\\n\\n'+e[1].value).join('\\n\\n')],{type:'text/markdown'}));a.download='review-notes.md';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)}
 </script></html>"""
    )
    (root / name).write_text(doc.rstrip() + "\n")


body = MarkdownIt().enable("table").render((root / "actions-review.md").read_text())
write(
    "actions-review.html",
    "Dashboard 2.0 · 设计建议",
    body
    .replace("<h2>字体与操作规范</h2>", '<h2 id="ui-standards">字体与操作规范</h2>')
    .replace("<table>", '<div class="table"><table>')
    .replace("</table>", "</table></div>"),
)
