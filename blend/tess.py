#!/usr/bin/env python3
"""tess: scenes for headless Blender, written and changed in a few words, answered in numbers.

  tess check  SCENE                    check it; no Blender
  tess info   [KIT|mats]               the kits, lines and materials there are
  tess set    SCENE name.key=value ... change the file (+= and -= nudge; name.key=- clears)
  tess frame  SCENE                    where each object lands in the frame and how sharp it is; no render
  tess render SCENE [--pass P] [--draft] [--out F] [--with name.key=value ...] [--full] [--json]
                   [--engine three [--baked]]  the same scene drawn by three.js instead of Cycles
  tess export SCENE [--bake] [--out BASE]  a GLB and its lights and camera for three.js; --bake adds
                                           Cycles' light (shadows, bounce) as light maps

Blender: $TESS_BLENDER, else `blender` on the PATH.
"""
import sys, os, json, subprocess, shutil, tempfile, time, glob

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tess import lang
from tess.lang import TessError

HERE = os.path.dirname(os.path.abspath(__file__))


def blender():
    b = os.environ.get("TESS_BLENDER") or shutil.which("blender")
    if not b:
        raise TessError("no Blender: set TESS_BLENDER to the blender binary")
    return b


def read(path):
    try:
        return open(path).read()
    except OSError:
        raise TessError(f"no scene at {path}")


def opts(args, flags, valued, multi=()):
    pos, o = [], {f: False for f in flags}
    o.update({k: None for k in valued}); o.update({k: [] for k in multi})
    i = 0
    while i < len(args):
        a = args[i]
        if a in flags: o[a] = True
        elif a in valued: o[a] = args[i + 1]; i += 1
        elif a in multi:
            i += 1
            while i < len(args) and not args[i].startswith("--"): o[a].append(args[i]); i += 1
            continue
        elif a.startswith("--"): raise TessError(f"unknown option {a}")
        else: pos.append(a)
        i += 1
    return pos, o


def run_blender(lines, cmd, **job):
    job.update(cmd=cmd, lines=[dict(l.json(), set=sorted(l.raw)) for l in lines])
    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as f:
        json.dump(job, f)
    log = (job.get("out") or os.path.join(tempfile.gettempdir(), "tess")) + ".log"
    p = subprocess.run([blender(), "-b", "--factory-startup", "--python-exit-code", "1",
                        "-P", os.path.join(HERE, "tess", "blender_main.py"), "--", f.name],
                       capture_output=True, text=True)
    os.unlink(f.name)
    os.makedirs(os.path.dirname(os.path.abspath(log)), exist_ok=True)
    open(log, "w").write(p.stdout + p.stderr)
    tag = [l for l in p.stdout.splitlines() if l.startswith("@@TESS ")]
    if not tag:
        tail = [l for l in (p.stdout + p.stderr).splitlines() if l.strip()][-3:]
        raise TessError("Blender stopped: " + " | ".join(tail) + f"  (full log: {log})")
    out = json.loads(tag[-1][7:])
    if "err" in out:
        raise TessError(out["err"])
    return out


def scene_hash(lines, bake):
    """What the GLB and its light maps depend on: everything but the camera, the render settings and passes."""
    import hashlib
    keep = [l.json() for l in lines if l.kind not in ("cam", "render", "pass")]
    src = open(os.path.join(HERE, "tess", "kits.py")).read() + open(os.path.join(HERE, "tess", "mats.py")).read() + open(os.path.join(HERE, "tess", "export.py")).read()
    return hashlib.sha1((json.dumps(keep, sort_keys=True) + str(bool(bake)) + src).encode()).hexdigest()[:16]


def export(lines, base, bake):
    """Export for three.js, rebuilding the GLB (and re-baking) only when what it depends on changed."""
    h = scene_hash(lines, bake)
    meta = base + ".three.json"
    fresh = not (os.path.exists(meta) and os.path.exists(base + ".glb") and json.load(open(meta)).get("hash") == h)
    res = run_blender(lines, "export", out=base, glb=fresh, bake=bool(bake), hash=h)
    res["fresh"] = fresh
    return res


def three(base, out, pass_name, frame):
    """Draw the exported scene with three.js in headless Chromium and measure it as Cycles' renders are."""
    node = shutil.which("node")
    if not node:
        raise TessError("no node on the PATH (three.js renders run in headless Chromium through Node)")
    script = os.path.join(os.path.dirname(HERE), "tools", "tess-three.mjs")
    p = subprocess.run([node, script, base, out] + (["--pass", pass_name] if pass_name else []), capture_output=True, text=True)
    tag = [l for l in p.stdout.splitlines() if l.startswith("@@TESS ")]
    if not tag:
        tail = [l for l in (p.stdout + p.stderr).splitlines() if l.strip()][-4:]
        raise TessError("three.js render failed: " + " | ".join(tail))
    res = json.loads(tag[-1][7:])
    if "err" in res:
        raise TessError(res["err"])
    for k, row in res.get("obj", {}).items():
        f = frame["obj"].get(k, {})
        row["in"] = f.get("in"); row["blur"] = f.get("blur")
    return res


def n(x, d=2):
    s = f"{x:.{d}f}"
    return s[1:] if s.startswith("0.") else s.replace("-0.", "-.")


def table(res, prev=None, full=False):
    out = []
    e = res.get("exp")
    if e:
        out.append(f"exposure p5 {n(e['p5'], 3)} p50 {n(e['p50'], 3)} p95 {n(e['p95'], 3)} clip {e['clip']}% crush {e['crush']}%"
                   + (f" bg {res['bg']}%" if "bg" in res else ""))
    rows = res.get("obj", {})
    pr = (prev or {}).get("obj", {})
    head = "obj cov% x0 y0 x1 y1 luma blur(px) in%" if e else "obj in% x0 y0 x1 y1 dist(m) blur(px)"
    body, same = [], 0
    for k, r in rows.items():
        if prev and not full and k in pr and _close(r, pr[k]):
            same += 1; continue
        box = " ".join(n(x) for x in r["box"]) if r.get("box") else "- - - -"
        if e:
            body.append(f"{k} {r.get('cov', 0)} {box} {n(r['luma']) if 'luma' in r else '-'} {r.get('blur')} {r.get('in')}")
        else:
            body.append(f"{k} {r.get('in')} {box} {r.get('dist')} {r.get('blur')}")
    if body: out += [head] + body
    if same: out.append(f"({same} objects unchanged since the last render)")
    warn = []
    for k, r in rows.items():
        if e and r.get("cov", 1) == 0:
            warn.append(f"{k} unseen" + (" (out of frame)" if r.get("in") == 0 else " (hidden behind something)"))
        elif r.get("in") is not None and 0 < r["in"] < 100 and not e:
            pass
    if e and e["clip"] > 1: warn.append(f"{e['clip']}% of pixels clipped")
    if warn: out.append("warn: " + "; ".join(warn))
    return "\n".join(out)


def _close(a, b):
    if abs(a.get("cov", 0) - b.get("cov", 0)) > 0.2: return False
    if abs((a.get("luma") or 0) - (b.get("luma") or 0)) > 0.01: return False
    if (a.get("box") or [0] * 4) != (b.get("box") or [0] * 4): return False
    return abs((a.get("blur") or 0) - (b.get("blur") or 0)) < 0.3


def main(argv):
    if not argv or argv[0] in ("-h", "--help", "help"):
        print(__doc__.strip()); return 0
    cmd, args = argv[0], argv[1:]
    if cmd == "info":
        print(lang.info(args[0] if args else None)); return 0
    if cmd not in ("check", "set", "frame", "render", "export"):
        raise TessError(f"unknown command '{cmd}'{lang.near(cmd, ['check', 'info', 'set', 'frame', 'render', 'export'])}")
    pos, o = opts(args, ["--draft", "--full", "--json", "--no-measure", "--bake", "--baked"], ["--pass", "--out", "--engine"], ["--with"])
    if not pos:
        raise TessError(f"tess {cmd} needs a scene file")
    path = pos[0]; text = read(path)
    if cmd == "set":
        new, notes = lang.patch(text, pos[1:])
        open(path, "w").write(new if new.endswith("\n") or not text.endswith("\n") else new)
        print("; ".join(notes)); return 0
    if o["--with"]:
        text, _ = lang.patch(text, o["--with"])
    lines = lang.load(text)
    if cmd == "check":
        kinds = {}
        for l in lines: kinds[l.kind] = kinds.get(l.kind, 0) + 1
        print("ok: " + ", ".join(f"{v} {k}" for k, v in kinds.items())); return 0
    if o["--draft"]:
        r = next((l for l in lines if l.kind == "render"), None)
        if r:
            r.v["res"] = [max(16, int(r.v["res"][0] // 4)), max(16, int(r.v["res"][1] // 4))]
            r.v["samples"] = min(r.v["samples"], 16)
            r.raw["res"] = r.raw["samples"] = "draft"
    if cmd == "frame":
        res = run_blender(lines, "frame")
        c = res["cam"]
        print(f"cam lens {c['lens']:g}mm f{c['f']:g} focus {c['focus']}m hfov {c['hfov']}°")
        print(table(res)); return 0
    if cmd == "export":
        base = os.path.abspath(o["--out"] or os.path.join(os.path.dirname(os.path.abspath(path)), "out",
                                                          os.path.splitext(os.path.basename(path))[0] + ("-baked" if o["--bake"] else "")))
        res = export(lines, base, o["--bake"])
        print(f"ok {os.path.relpath(res['glb'])} ({os.path.getsize(res['glb']) // 1024} KB) + {os.path.basename(res['json'])}"
              + (f" + {res['lightmaps']} light maps" if res["lightmaps"] else "") + f" {res['s']}s" + ("" if res.get("fresh", True) else " (unchanged; description only)"))
        for l in res.get("log", []): print("  " + l)
        return 0
    engine = o["--engine"] or "cycles"
    if engine not in ("cycles", "three"):
        raise TessError(f"--engine is cycles or three{lang.near(engine, ['cycles', 'three'])}")
    if o["--baked"] and engine != "three":
        raise TessError("--baked is for --engine three (Cycles' light, baked into light maps for three.js)")
    if o["--baked"] and o["--pass"]:
        raise TessError("a pass needs live light: drop --baked (the light maps hold every light at once)")
    stem = os.path.splitext(os.path.basename(path))[0] + (f"-{o['--pass']}" if o["--pass"] else "") + ("-draft" if o["--draft"] else "") \
        + ("-three" + ("-baked" if o["--baked"] else "") if engine == "three" else "")
    out = os.path.abspath(o["--out"] or os.path.join(os.path.dirname(os.path.abspath(path)), "out", stem + ".png"))
    last = out + ".json"
    prev = json.load(open(last)) if os.path.exists(last) else None
    if engine == "three":
        base = os.path.join(os.path.dirname(os.path.abspath(path)), "out", os.path.splitext(os.path.basename(path))[0] + ("-baked" if o["--baked"] else ""))
        ex = export(lines, base, o["--baked"])
        res = three(base, out, o["--pass"], ex["frame"])
    else:
        res = run_blender(lines, "render", out=out, **{"pass": o["--pass"], "measure": not o["--no-measure"]})
    json.dump(res, open(last, "w"))
    if o["--json"]:
        print(json.dumps(res)); return 0
    rel = os.path.relpath(out)
    how = f"{res['spp']}spp" if engine == "cycles" else ("three.js, baked light" if o["--baked"] else "three.js, live light")
    print(f"ok {rel} {int(res['res'][0])}x{int(res['res'][1])} {how} {res['s']}s")
    print(table(res, prev, o["--full"]))
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:]))
    except TessError as e:
        print(str(e), file=sys.stderr); sys.exit(1)
