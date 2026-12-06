#!/usr/bin/env python3
"""tess: scenes for headless Blender, written and changed in a few words, answered in numbers.

  tess check  SCENE                    check it; no Blender
  tess info   [KIT|mats]               the kits, lines and materials there are
  tess set    SCENE name.key=value ... change the file (+= and -= nudge; name.key=- clears)
  tess frame  SCENE [--frames A-B [--every N]]   where each object lands in the frame and how sharp it
                                           is; no render. With --frames, the range of each over the shot
  tess render SCENE [--pass P] [--draft] [--out F] [--with name.key=value ...] [--full] [--json]
                   [--frame N]             a still at frame N of a keyed scene
                   [--engine three [--baked]]  the same scene drawn by three.js instead of Cycles
                   [--engine mosaic]       the scene rebuilt from tesserae, in Cycles' baked light
  tess film   SCENE [--frames A-B] [--every N] [--draft] [--pass P] [--engine three [--baked]|mosaic] [--out DIR]
                                           every frame of the keys (or A-B) as PNGs, an mp4, and the range
                                           of each object's numbers over the shot, with warnings by frame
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
    p = subprocess.Popen([blender(), "-b", "--factory-startup", "--python-exit-code", "1",
                          "-P", os.path.join(HERE, "tess", "blender_main.py"), "--", f.name],
                         stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    text, n = [], len(job.get("frames_list") or [])
    for line in p.stdout:
        text.append(line)
        if line.startswith("@@FRAME ") and sys.stderr.isatty():
            sys.stderr.write(f"\r  frame {line.split()[1]} ({sum(t.startswith('@@FRAME') for t in text)}/{n})"); sys.stderr.flush()
    p.wait(); text = "".join(text)
    if n and sys.stderr.isatty(): sys.stderr.write("\r" + " " * 40 + "\r")
    os.unlink(f.name)
    os.makedirs(os.path.dirname(os.path.abspath(log)), exist_ok=True)
    open(log, "w").write(text)
    tag = [l for l in text.splitlines() if l.startswith("@@TESS ")]
    if not tag:
        tail = [l for l in text.splitlines() if l.strip()][-3:]
        raise TessError("Blender stopped: " + " | ".join(tail) + f"  (full log: {log})")
    out = json.loads(tag[-1][7:])
    if "err" in out:
        raise TessError(out["err"])
    return out


def scene_hash(lines, bake):
    """What the GLB and its light maps depend on: everything but the camera, the render settings and passes."""
    import hashlib
    keep = [l.json() for l in lines if l.kind not in ("cam", "render", "pass") and (bake or l.kind != "key")]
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


PAGES = {"three": "examples/tess-view.html", "mosaic": "examples/tess-mosaic.html"}


def engine_of(o):
    """--engine and --baked, checked: (engine, baked). The mosaic always takes Cycles' baked light."""
    engine = o["--engine"] or "cycles"
    if engine not in ("cycles", "three", "mosaic"):
        raise TessError(f"--engine is cycles, three or mosaic{lang.near(engine, ['cycles', 'three', 'mosaic'])}")
    if o["--baked"] and engine == "cycles":
        raise TessError("--baked is for --engine three (Cycles' light, baked into light maps for three.js)")
    baked = o["--baked"] or engine == "mosaic"
    if baked and o["--pass"]:
        raise TessError("a pass needs live light: drop --baked (the light maps hold every light at once)" if engine == "three"
                        else "the mosaic takes every light at once from the light maps: drop --pass")
    return engine, baked


def engine_stem(engine, baked):
    return {"cycles": "", "three": "-three" + ("-baked" if baked else ""), "mosaic": "-mosaic"}[engine]


def engine_how(engine, baked, res):
    return {"cycles": f"{res.get('spp')}spp", "three": "three.js, baked light" if baked else "three.js, live light",
            "mosaic": f"mosaic, {res.get('tiles') or (res.get('frames') or [{}])[0].get('tiles', '?')} tiles in Cycles' baked light"}[engine]


def three(base, out, pass_name, frame, at=None, frames=None, page="three"):
    """Draw the exported scene with three.js in headless Chromium and measure it as Cycles' renders are.
    With frames, out is a folder and every frame is drawn into it as f0001.png ...; frame is then a list of framings."""
    node = shutil.which("node")
    if not node:
        raise TessError("no node on the PATH (three.js renders run in headless Chromium through Node)")
    script = os.path.join(os.path.dirname(HERE), "tools", "tess-three.mjs")
    extra = ["--page", PAGES[page]] + (["--pass", pass_name] if pass_name else []) + (["--frame", str(at)] if at is not None else []) \
        + (["--frames", ",".join(map(str, frames))] if frames else [])
    p = subprocess.run([node, script, base, out] + extra, capture_output=True, text=True)
    tag = [l for l in p.stdout.splitlines() if l.startswith("@@TESS ")]
    if not tag:
        tail = [l for l in (p.stdout + p.stderr).splitlines() if l.strip()][-4:]
        raise TessError("three.js render failed: " + " | ".join(tail))
    res = json.loads(tag[-1][7:])
    if "err" in res:
        raise TessError(res["err"])
    for r, fr in (zip(res["frames"], frame) if frames else [(res, frame)]):
        for k, row in r.get("obj", {}).items():
            f = fr["obj"].get(k, {})
            row["in"] = f.get("in"); row["blur"] = f.get("blur") if page == "three" else None   # the mosaic has no lens blur
        r["cam"] = fr.get("cam")
    return res


def frame_list(spec, every, lines):
    """The frames a film or a framing sweep covers: A-B (or the keys' span), every Nth, always ending on B."""
    if spec:
        a, _, b = spec.partition("-")
        try: a, b = int(a), int(b or a)
        except ValueError: raise TessError(f"--frames is A-B, e.g. 1-120 (got {spec})")
    else:
        from tess import anim
        sp = anim.span([l.json() for l in lines if l.kind == "key"])
        if not sp: raise TessError("nothing is keyed: add a key line, or give --frames A-B")
        a, b = sp
    if b < a: raise TessError(f"--frames {a}-{b} runs backwards")
    try: every = int(every or 1)
    except ValueError: raise TessError(f"--every is a whole number (got {every})")
    if every < 1: raise TessError("--every is 1 or more")
    fs = list(range(a, b + 1, every))
    return fs + [b] if fs[-1] != b else fs


def rng(vals, d=2, unit=""):
    vals = [v for v in vals if v is not None]
    if not vals: return "-"
    lo, hi = min(vals), max(vals)
    f = (lambda x: n(x, d)) if isinstance(lo, float) else str
    return f(lo) + unit if abs(hi - lo) < 10 ** -d else f"{f(lo)}–{f(hi)}{unit}"


def summary(rows, fs, rendered):
    """One line per object: the range of each number over the frames; then what goes wrong, and when."""
    out, warn = [], []
    def when(test):
        hit = [f for f, r in zip(fs, rows) if test(r)]
        if not hit: return None
        runs, start, prev = [], hit[0], hit[0]
        for f in hit[1:]:
            if fs.index(f) != fs.index(prev) + 1: runs.append((start, prev)); start = f
            prev = f
        runs.append((start, prev))
        return ", ".join(f"f{a}" + (f"-{b}" if b != a else "") for a, b in runs)
    cams = [r.get("cam") or {} for r in rows]
    if any(cams):
        out.append(f"cam lens {rng([c.get('lens') for c in cams], 1, 'mm')} f{rng([c.get('f') for c in cams], 1)} "
                   f"focus {rng([c.get('focus') for c in cams], 2, 'm')} hfov {rng([c.get('hfov') for c in cams], 1, '°')}")
    if rendered:
        E = [r["exp"] for r in rows]
        out.append(f"exposure p5 {rng([e['p5'] for e in E], 3)} p50 {rng([e['p50'] for e in E], 3)} p95 {rng([e['p95'] for e in E], 3)} "
                   f"clip {rng([e['clip'] for e in E], 2, '%')} crush {rng([e['crush'] for e in E], 1, '%')}")
        out.append("obj cov% luma blur(px) in%")
    else:
        out.append("obj in% dist(m) blur(px) box(union x0 y0 x1 y1)")
    names = list(rows[0].get("obj", {}))
    for k in names:
        R = [r["obj"].get(k, {}) for r in rows]
        if rendered:
            out.append(f"{k} {rng([x.get('cov') for x in R], 2)} {rng([x.get('luma') for x in R], 3)} {rng([x.get('blur') for x in R], 1)} {rng([x.get('in') for x in R], 0)}")
        else:
            bx = [x["box"] for x in R if x.get("box")]
            u = " ".join(n(v) for v in (min(b[0] for b in bx), min(b[1] for b in bx), max(b[2] for b in bx), max(b[3] for b in bx))) if bx else "- - - -"
            out.append(f"{k} {rng([x.get('in') for x in R], 0)} {rng([x.get('dist') for x in R], 2)} {rng([x.get('blur') for x in R], 1)} {u}")
        gone = when(lambda r: (r["obj"].get(k, {}).get("cov", 1) == 0) if rendered else r["obj"].get(k, {}).get("in") == 0)
        if gone: warn.append(f"{k} unseen {gone}")
        if rendered:
            pop = when(lambda r, i=[None]: _jump(rows, fs, r, k))
            if pop: warn.append(f"{k} brightness jumps at {pop}")
    if rendered:
        c = when(lambda r: r["exp"]["clip"] > 1)
        if c: warn.append(f">1% of pixels clipped {c}")
    if warn: out += ["warn: " + w for w in warn]
    return "\n".join(out)


def _jump(rows, fs, r, k):
    """A sudden change in an object's brightness from the frame before (a flicker or a pop), beyond 25%."""
    i = rows.index(r)
    if i == 0: return False
    p, q = rows[i - 1]["obj"].get(k, {}), r["obj"].get(k, {})
    if min(p.get("cov", 0), q.get("cov", 0)) < 0.5: return False      # too small (or leaving the frame) to judge
    a, b = p.get("luma"), q.get("luma")
    return a is not None and b is not None and max(a, b) > 0.02 and abs(a - b) / max(a, b) > 0.25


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


def film(path, lines, o):
    """Every frame of the shot, drawn and measured; then an mp4 and the range of each number over the shot."""
    engine, baked = engine_of(o)
    fs = frame_list(o["--frames"], o["--every"], lines)
    every = int(o["--every"] or 1)
    r = next((l for l in lines if l.kind == "render"), None)
    fps = r.v["fps"] if r else 24
    stem = os.path.splitext(os.path.basename(path))[0] + (f"-{o['--pass']}" if o["--pass"] else "") + ("-draft" if o["--draft"] else "") \
        + engine_stem(engine, baked)
    d = os.path.abspath(o["--out"] or os.path.join(os.path.dirname(os.path.abspath(path)), "out", stem + ".film"))
    os.makedirs(d, exist_ok=True)
    for f in glob.glob(os.path.join(d, "f*.png")): os.remove(f)
    if engine != "cycles":
        base = os.path.join(os.path.dirname(os.path.abspath(path)), "out", os.path.splitext(os.path.basename(path))[0] + ("-baked" if baked else ""))
        ex = export(lines, base, baked)
        sweep = run_blender(lines, "frame", frames=[fs[0], fs[-1], every])["frames"]
        res = three(base, d, o["--pass"], sweep, frames=fs, page=engine)
        how = engine_how(engine, baked, res)
        for l in ex.get("log", []): print("  " + l)
    else:
        res = run_blender(lines, "film", out=d, frames=[fs[0], fs[-1], every], frames_list=fs,
                          **{"pass": o["--pass"], "measure": not o["--no-measure"]})
        how = f"{res['spp']}spp"
    json.dump(res, open(d + ".json", "w"))
    mp4 = d[:-5] + ".mp4" if d.endswith(".film") else d + ".mp4"
    ff = shutil.which("ffmpeg"); note = ""
    if ff:
        p = subprocess.run([ff, "-y", "-loglevel", "error", "-framerate", f"{fps}/{every}", "-pattern_type", "glob", "-i", os.path.join(d, "f*.png"),
                            "-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", mp4],
                           capture_output=True, text=True)
        note = f" -> {os.path.relpath(mp4)}" if p.returncode == 0 else f" (no mp4: {p.stderr.strip().splitlines()[-1] if p.stderr.strip() else 'ffmpeg failed'})"
        pick = sorted({fs[round(i * (len(fs) - 1) / 4)] for i in range(5)})          # five frames across the shot, side by side
        sheet = (mp4[:-4] if mp4.endswith(".mp4") else d) + ".sheet.png"
        ins = [x for f in pick for x in ("-i", os.path.join(d, f"f{f:04d}.png"))]
        hs = f"hstack=inputs={len(pick)}," if len(pick) > 1 else ""
        p = subprocess.run([ff, "-y", "-loglevel", "error", *ins, "-filter_complex", f"{hs}scale='min(2000,iw)':-2", "-frames:v", "1", sheet],
                           capture_output=True, text=True)
        if p.returncode == 0: note += f"; sheet {os.path.relpath(sheet)} (frames {', '.join(map(str, pick))})"
    else:
        note = " (no mp4: ffmpeg is not on the PATH)"
    if o["--json"]:
        print(json.dumps(res)); return 0
    W, H = res["frames"][0]["res"]
    secs = (fs[-1] - fs[0] + 1) / fps
    print(f"ok {len(fs)} frames {fs[0]}-{fs[-1]}" + (f" every {every}" if every > 1 else "") + f" ({secs:.1f}s at {fps}fps) {int(W)}x{int(H)} {how} "
          f"{res['s']}s in {os.path.relpath(d)}{note}")
    if not o["--no-measure"]:
        print(summary(res["frames"], fs, rendered=True))
    return 0


def main(argv):
    if not argv or argv[0] in ("-h", "--help", "help"):
        print(__doc__.strip()); return 0
    cmd, args = argv[0], argv[1:]
    if cmd == "info":
        print(lang.info(args[0] if args else None)); return 0
    cmds = ["check", "info", "set", "frame", "render", "film", "export"]
    if cmd not in cmds:
        raise TessError(f"unknown command '{cmd}'{lang.near(cmd, cmds)}")
    pos, o = opts(args, ["--draft", "--full", "--json", "--no-measure", "--bake", "--baked"],
                  ["--pass", "--out", "--engine", "--frame", "--frames", "--every"], ["--with"])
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
    at = None
    if o["--frame"] is not None:
        try: at = int(o["--frame"])
        except ValueError: raise TessError(f"--frame is a whole number (got {o['--frame']})")
    if (o["--frames"] or o["--every"]) and cmd not in ("frame", "film"):
        raise TessError("--frames and --every are for tess frame and tess film; a still takes --frame N")
    if cmd == "frame" and (o["--frames"] or o["--every"]):
        fs = frame_list(o["--frames"], o["--every"], lines)
        res = run_blender(lines, "frame", frames=[fs[0], fs[-1], int(o["--every"] or 1)], frame=at)
        if o["--json"]: print(json.dumps(res)); return 0
        print(f"frames {fs[0]}-{fs[-1]}" + (f" every {o['--every']}" if o["--every"] else "") + f" ({len(fs)} framings)")
        print(summary(res["frames"], fs, rendered=False)); return 0
    if cmd == "frame":
        res = run_blender(lines, "frame", frame=at)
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
    if cmd == "film":
        return film(path, lines, o)
    engine, baked = engine_of(o)
    stem = os.path.splitext(os.path.basename(path))[0] + (f"-{o['--pass']}" if o["--pass"] else "") + ("-draft" if o["--draft"] else "") \
        + engine_stem(engine, baked)
    out = os.path.abspath(o["--out"] or os.path.join(os.path.dirname(os.path.abspath(path)), "out", stem + ".png"))
    last = out + ".json"
    prev = json.load(open(last)) if os.path.exists(last) else None
    if engine != "cycles":
        base = os.path.join(os.path.dirname(os.path.abspath(path)), "out", os.path.splitext(os.path.basename(path))[0] + ("-baked" if baked else ""))
        ex = export(lines, base, baked)
        fr = ex["frame"] if at is None else run_blender(lines, "frame", frame=at)   # the framing at that frame
        res = three(base, out, o["--pass"], fr, at=at, page=engine)
    else:
        res = run_blender(lines, "render", out=out, frame=at, **{"pass": o["--pass"], "measure": not o["--no-measure"]})
    json.dump(res, open(last, "w"))
    if o["--json"]:
        print(json.dumps(res)); return 0
    rel = os.path.relpath(out)
    how = engine_how(engine, baked, res)
    print(f"ok {rel} {int(res['res'][0])}x{int(res['res'][1])} {how} {res['s']}s")
    print(table(res, prev, o["--full"]))
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:]))
    except TessError as e:
        print(str(e), file=sys.stderr); sys.exit(1)
