import html
from datetime import datetime

SECTION_TITLES = [
    ("main_concerns", "Main concerns"), ("emotional_patterns", "Observed emotional patterns"),
    ("contributing_factors", "Possible contributing factors"), ("behavioural_observations", "Behavioural observations"),
    ("strengths", "Identified strengths"), ("areas_for_attention", "Areas that may need attention"),
]

CSS = """body{font-family:'Segoe UI','Nirmala UI',system-ui,sans-serif;max-width:760px;margin:2rem auto;padding:0 1rem;color:#26233a;line-height:1.6}
h1{font-family:Georgia,serif}h2{font-family:Georgia,serif;margin-top:1.8rem;border-bottom:1px solid #ddd;padding-bottom:.2rem}
blockquote{margin:.3rem 0 .8rem;padding-left:.8rem;border-left:3px solid #b9aef0;color:#555}.muted{color:#666;font-size:.9rem}
.box{background:#f4f2fd;padding:.8rem 1rem;border-radius:8px}.warn{background:#fff2f0;border:1px solid #e9a79b;padding:.8rem 1rem;border-radius:8px}
table{border-collapse:collapse;width:100%}td,th{border:1px solid #ddd;padding:.35rem .5rem;text-align:left;font-size:.92rem}"""


def e(x):
    return html.escape(str(x), quote=True)


def to_html(r):
    out = [f"<!doctype html><html lang='en'><meta charset='utf-8'><title>{e(r['title'])}</title><style>{CSS}</style><body>"]
    out.append(f"<h1>Reflection report</h1><p class='muted'>Created {e(datetime.fromtimestamp(r['created']).strftime('%d %B %Y, %H:%M'))}. "
               f"Category: {e(r.get('category') or 'not classified')}.</p>")
    s = r["safety"]
    if s["level"] != "none":
        h = s["helplines"]
        lines = [h["emergency"], *h["india"], *h["international"]]
        out.append(f"<div class='warn'><b>{e(s['headline'])}</b><p>{e(s['message'])}</p><ul>" +
                   "".join(f"<li>{e(x['name'])}: {e(x['number'])}</li>" for x in lines) + "</ul></div>")
    out.append(f"<h2>What you came to explore</h2><p>{e(r['entry']['value'])}</p>")
    if r.get("summary"):
        out.append(f"<h2>Overview</h2><div class='box'>{e(r['summary'])}</div>")
    for key, title in SECTION_TITLES:
        items = r["sections"].get(key) or []
        if items:
            out.append(f"<h2>{e(title)}</h2>")
            for it in items:
                out.append(f"<p>{e(it['text'])}</p>" + "".join(f"<blockquote>“{e(ev['quote'])}”</blockquote>" for ev in it["evidence"]))
    if r.get("scores"):
        out.append("<h2>Questionnaire scores</h2><table><tr><th>Questionnaire</th><th>Score</th><th>Band</th></tr>" +
                   "".join(f"<tr><td>{e(x['name'])}</td><td>{x['total']}/{x['max']}</td><td>{e(x['band'])}</td></tr>" for x in r["scores"]) +
                   "</table><p class='muted'>Scored by fixed rules, not by the AI.</p>")
    if r.get("coping"):
        out.append("<h2>Suggested coping steps</h2><ul>" + "".join(f"<li>{e(c['text'])}<br><span class='muted'>{e(c['why'])}</span></li>" for c in r["coping"]) + "</ul>")
    if r.get("selfcare"):
        out.append("<h2>Suggested self-care activities</h2><ul>" + "".join(f"<li><b>{e(a['title'])}</b> ({a['minutes']} min). {e(a['why'])}</li>" for a in r["selfcare"]) + "</ul>")
    if r.get("recommendations"):
        out.append("<h2>Wellbeing recommendations</h2><ul>" + "".join(f"<li>{e(x['text'])}</li>" for x in r["recommendations"]) + "</ul>")
    steps = r.get("next_steps") or []
    out.append("<h2>Recommended next steps</h2><ul>" + "".join(f"<li>{e(x['text'])}</li>" for x in steps) + f"<li>{e(r['professional_help']['text'])}</li></ul>")
    if r.get("questions"):
        out.append("<h2>Questions and your answers</h2>")
        for q in r["questions"]:
            ans = "(skipped)" if q["skipped"] else q["answer"]
            out.append(f"<p><b>{q['n']}. {e(q['question'])}</b><br>{e(ans)}</p>")
    if r["checks"].get("consistency"):
        out.append("<h2>Notes on consistency</h2><ul>" + "".join(f"<li>{e(x)}</li>" for x in r["checks"]["consistency"]) + "</ul>")
    out.append(f"<p class='muted' style='margin-top:2rem'>{e(r['disclaimer'])}</p></body></html>")
    return "".join(out)


def compare(a, b):
    sa = {s["id"]: s for s in a.get("scores", [])}
    sb = {s["id"]: s for s in b.get("scores", [])}
    scales = []
    for sid in sorted(set(sa) | set(sb)):
        x, y = sa.get(sid), sb.get(sid)
        scales.append({"id": sid, "name": (x or y)["name"], "max": (x or y)["max"],
                       "a": {"total": x["total"], "band": x["band"]} if x else None,
                       "b": {"total": y["total"], "band": y["band"]} if y else None,
                       "change": (y["total"] - x["total"]) if x and y else None})

    def side(r):
        return {"id": r["id"], "title": r["title"], "created": r["created"], "category": r.get("category", ""),
                "concern": r["entry"]["value"], "help": r["professional_help"]["level"],
                "concerns": [i["text"] for i in r["sections"].get("main_concerns", [])],
                "strengths": [i["text"] for i in r["sections"].get("strengths", [])],
                "patterns": [i["text"] for i in r["sections"].get("emotional_patterns", [])]}
    first, second = (a, b) if a["created"] <= b["created"] else (b, a)
    if first is b:
        scales = [{**s, "a": s["b"], "b": s["a"], "change": (-s["change"] if s["change"] is not None else None)} for s in scales]
    return {"first": side(first), "second": side(second), "scales": scales,
            "note": "Scores are compared only where both reports used the same questionnaire. A difference between two self-reports is not a measure of clinical change."}
