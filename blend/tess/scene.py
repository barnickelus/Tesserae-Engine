"""The Blender side: build a checked scene, render it, and measure the picture so the answer is numbers, not an image.
Runs inside Blender (bpy). The command line (tess.py) starts it and reads back one line of JSON."""
import bpy, math, os, sys, json, time, glob, traceback
from mathutils import Vector, Euler, Quaternion
from bpy_extras.object_utils import world_to_camera_view
from . import mats as M, color as C
from .kits import KITS
from .spec import BOX_ANCHORS

LOOKS = {"agx-mhc": ("AgX", "AgX - Medium High Contrast"), "agx": ("AgX", "None"), "agx-hc": ("AgX", "AgX - High Contrast"),
         "agx-mlc": ("AgX", "AgX - Medium Low Contrast"), "agx-lc": ("AgX", "AgX - Low Contrast"),
         "filmic": ("Filmic", "None"), "standard": ("Standard", "None"), "neutral": ("Khronos PBR Neutral", "None")}


def lin(c):
    return list(c) if isinstance(c, (list, tuple)) else C.srgb(c)


class Where(Exception):
    """An error raised while building one line, so the message can say which."""


# ---------------------------------------------------------------- render settings

def setup(r):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"; cy = sc.cycles
    cy.device = "CPU"; cy.samples = r["samples"]
    cy.use_adaptive_sampling = True; cy.adaptive_threshold = r["noise"]
    cy.use_denoising = r["denoise"]; cy.denoiser = "OPENIMAGEDENOISE"; cy.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    cy.seed = r["seed"]
    cy.max_bounces = r["bounces"]; cy.diffuse_bounces = 3; cy.glossy_bounces = 3; cy.transmission_bounces = 4
    cy.caustics_reflective = False; cy.caustics_refractive = False
    cy.sample_clamp_indirect = r["clamp"]
    sc.render.use_persistent_data = True; sc.render.threads_mode = "AUTO"
    sc.render.resolution_x, sc.render.resolution_y = int(r["res"][0]), int(r["res"][1])
    sc.render.resolution_percentage = 100
    st = sc.render.image_settings
    st.file_format = "PNG"; st.color_mode = "RGB"; st.compression = 30; st.color_depth = r["depth"]
    sc.render.film_transparent = False
    sc.view_settings.view_transform, sc.view_settings.look = LOOKS[r["look"]]
    sc.view_settings.exposure = r["exposure"]
    sc.frame_set(r["frame"])
    return sc


# ---------------------------------------------------------------- materials

class Mats:
    def __init__(self, scene_mats):
        self.specs = {}                                       # the scene's own `mat` lines, by name
        for name, v in scene_mats.items():
            self.specs[name] = M.derive(v.get("from"), {k: val for k, val in v.items() if k != "from"})
        self.cache = {}

    def get(self, x, label=None, **over):
        spec = dict(self.specs.get(x) or M.LIB[x]) if isinstance(x, str) else dict(x)
        label = label or (x if isinstance(x, str) else spec.get("fn") or "mat")
        spec.update({k: v for k, v in over.items() if v is not None})
        spec.pop("doc", None)
        spec = M.resolve(spec)
        key = json.dumps(spec, sort_keys=True)
        if key not in self.cache:
            self.cache[key] = M.build(bpy, label, spec, lin)
        return self.cache[key]


# ---------------------------------------------------------------- building a kit

class Builder:
    """The verbs a kit builds with. Everything it makes is parented to the kit's root, tagged with the
    kit's pass index (for measuring) and light group (for passes)."""

    def __init__(self, sc, name, v, root, index, mats):
        self.sc, self.name, self.v, self.root, self.index, self.mats = sc, name, v, root, index, mats
        self.parts, self.lights = [], []

    def _own(self, o):
        if o in self.parts or o in self.lights:
            return o
        o.parent = self.root
        o["tess"] = self.name
        if self.v.get("group"): o["tess_group"] = self.v["group"]
        if o.type == "LIGHT":
            self.lights.append(o)
        else:
            o.pass_index = self.index; self.parts.append(o)
            if self.v.get("hide"): o.hide_render = True
        return o

    def add(self, o, m=None, smooth=False):
        if m: o.data.materials.append(m)
        if smooth:
            for p in o.data.polygons: p.use_smooth = True
        return self._own(o)

    def box(self, name, size, loc, m, bevel=0.0, rot=(0, 0, 0)):
        bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
        o = bpy.context.object; o.name = name; o.scale = size
        bpy.ops.object.transform_apply(scale=True)
        if bevel:
            bv = o.modifiers.new("bevel", "BEVEL"); bv.width = bevel; bv.segments = 4
            for p in o.data.polygons: p.use_smooth = True
        return self.add(o, m)

    def cyl(self, name, r, h, loc, m, verts=48, bevel=0.0, r2=None, rot=(0, 0, 0)):
        if r2 is None: bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=h, vertices=verts, location=loc, rotation=rot)
        else: bpy.ops.mesh.primitive_cone_add(radius1=r, radius2=r2, depth=h, vertices=verts, location=loc, rotation=rot)
        o = bpy.context.object; o.name = name
        for p in o.data.polygons: p.use_smooth = True
        if bevel:
            bv = o.modifiers.new("bevel", "BEVEL"); bv.width = bevel; bv.segments = 3; bv.limit_method = "ANGLE"
        return self.add(o, m)

    def grid(self, name, xs, ys):
        bpy.ops.mesh.primitive_grid_add(x_subdivisions=xs, y_subdivisions=ys, size=1)
        o = bpy.context.object; o.name = name
        return o

    def uvsphere(self, name, r, seg, rings, loc):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=r, segments=seg, ring_count=rings, location=loc)
        o = bpy.context.object; o.name = name
        return o

    def torus(self, name, R, r, loc, rot):
        bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, location=loc, rotation=rot)
        o = bpy.context.object; o.name = name
        return o

    def light(self, name, kind, loc, watts, color, soft=0.05):
        l = bpy.data.lights.new(name, kind); l.energy = watts; l.color = tuple(color)[:3]
        if kind in ("POINT", "SPOT"): l.shadow_soft_size = soft
        o = bpy.data.objects.new(name, l); self.sc.collection.objects.link(o); o.location = loc
        return self._own(o)

    def mat(self, x, label=None):
        return self.mats.get(x, label)

    def main_mat(self, default):
        v = self.v
        return self.mats.get(v.get("mat") or default, None, base=v.get("color"), rough=v.get("rough"))


# ---------------------------------------------------------------- the scene

def point(state, x):
    """A vector, or another object's anchor, in world space."""
    if isinstance(x, dict):
        return Vector(state["anchors"][x["ref"]][x["anchor"]])
    return Vector(list(x) + [0.0] * (3 - len(x)))


def track(o, pos, target, roll=0.0):
    o.location = pos
    q = (Vector(target) - Vector(pos)).to_track_quat("-Z", "Y")
    if roll: q = q @ Quaternion((0, 0, 1), math.radians(roll))
    o.rotation_euler = q.to_euler()


def bbox(objs):
    pts = [o.matrix_world @ Vector(c) for o in objs if o.type == "MESH" for c in o.bound_box]
    if not pts: return None
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return lo, hi


def build(lines, pass_name=None, at_frame=None):
    by = {l["name"]: l for l in lines}
    r = dict(next((l["v"] for l in lines if l["kind"] == "render"), None) or {})
    if not r:
        from .lang import value
        from .spec import CORE
        r = {k: value(p.type, p.default) for k, p in CORE["render"].params.items() if p.default is not None}
    if at_frame is not None: r["frame"] = at_frame
    pas = by[pass_name]["v"] if pass_name else {}
    if pass_name and by.get(pass_name, {}).get("kind") != "pass":
        raise Where(f"no pass '{pass_name}'")
    for k in ("look", "exposure", "depth", "samples", "res"):
        if pas.get(k) is not None: r[k] = pas[k]
    sc = setup(r)
    state = {"render": r, "inst": {}, "anchors": {}, "lights": [], "cam": None, "world_group": None,
             "keys": [l for l in lines if l["kind"] == "key"], "base": {}, "live": None}
    mats = Mats({l["name"]: l["v"] for l in lines if l["kind"] == "mat"})

    wv = next((l["v"] for l in lines if l["kind"] == "world"), {"color": C.srgb("#0E1116"), "strength": 0.02})
    world = bpy.data.worlds.new("world"); sc.world = world; world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = tuple(wv["color"]) + (1.0,); bg.inputs[1].default_value = wv["strength"]
    state["world_group"] = wv.get("group")
    state["base"]["world"] = ("world", dict(wv), bg)

    index = 0
    for l in lines:                                            # kits, in file order (references point upward)
        if l["kind"] not in KITS: continue
        try:
            index += 1
            v = l["v"]
            root = bpy.data.objects.new(l["name"], None); sc.collection.objects.link(root)
            at = point(state, v["at"])
            if v.get("on"):
                top = point(state, dict(v["on"], anchor="top"))
                if "at" not in l["set"]: at = top
                else: at.z = top.z
            root.location = at
            root.rotation_euler = Euler([math.radians(a) for a in v["rot"]])
            root.scale = (v["scale"],) * 3
            root["tess_root"] = l["name"]
            b = Builder(sc, l["name"], v, root, index, mats)
            local = KITS[l["kind"]].build(b, v) or {}
            bpy.context.view_layer.update()
            box = bbox(b.parts)
            an = {}
            if box:
                lo, hi = box; c = (lo + hi) / 2
                an = {"center": tuple(c), "top": (c.x, c.y, hi.z), "bottom": (c.x, c.y, lo.z)}
            for k, p in local.items():
                an[k] = tuple(root.matrix_world @ Vector(p))
            state["anchors"][l["name"]] = an
            state["inst"][l["name"]] = {"index": index, "parts": b.parts, "lights": b.lights, "group": v.get("group"), "kind": l["kind"]}
            state["lights"] += b.lights
            state["base"][l["name"]] = ("kit", dict(v, at=list(at)), root)
        except Exception as e:
            raise Where(f"line {l['line']} ({l['name']}): {type(e).__name__}: {e}")

    for l in lines:
        v = l["v"]
        try:
            if l["kind"] == "light":
                kind = v["kind"].upper()
                d = bpy.data.lights.new(l["name"], kind); d.energy = v["watts"]; d.color = tuple(v["color"])
                if kind == "AREA":
                    s = v["size"]
                    if len(s) == 1: d.shape = "SQUARE"; d.size = s[0]
                    else: d.shape = "RECTANGLE"; d.size, d.size_y = s[0], s[1]
                    if v.get("spread"): d.spread = math.radians(v["spread"])
                if kind in ("POINT", "SPOT"): d.shadow_soft_size = v["soft"]
                if kind == "SPOT": d.spot_size = math.radians(v["cone"])
                o = bpy.data.objects.new(l["name"], d); sc.collection.objects.link(o)
                pos = point(state, v["at"])
                if v.get("look") is not None: track(o, pos, point(state, v["look"]))
                else: o.location = pos
                if v.get("group"): o["tess_group"] = v["group"]
                state["lights"].append(o)
                state["base"][l["name"]] = ("light", dict(v), o)
            elif l["kind"] == "cam":
                c = bpy.data.cameras.new(l["name"]); c.sensor_width = 36
                o = bpy.data.objects.new(l["name"], c); sc.collection.objects.link(o); sc.camera = o
                place_cam(state, o, v)
                state["cam"] = o
                state["base"][l["name"]] = ("cam", dict(v), o)
        except Exception as e:
            raise Where(f"line {l['line']} ({l['name']}): {type(e).__name__}: {e}")
    if state["cam"] is None:
        raise Where("no camera")
    if pas.get("only") or pas.get("without"):
        gate(state, pas.get("only"), pas.get("without"))
    if state["keys"]:
        animate(state, r["frame"])
    bpy.context.view_layer.update()
    return sc, state


def place_cam(state, o, v):
    c = o.data; c.lens = v["lens"]
    pos, tgt = point(state, v["at"]), point(state, v["look"])
    track(o, pos, tgt, v["roll"])
    fd = v.get("focus")
    dist = fd if isinstance(fd, (int, float)) else ((point(state, fd) if fd else tgt) - pos).length
    c.dof.use_dof = v["f"] > 0; c.dof.aperture_fstop = v["f"] or 2.8; c.dof.focus_distance = dist


def animate(state, f):
    """Set every keyed setting to its value at frame f. Anchors stay where the scene put them."""
    from . import anim
    over = {}
    for k in state["keys"]:
        kv = k["v"]
        track_ = [(fr, list(point(state, val)) if isinstance(val, dict) else val) for fr, val in kv["keys"]]
        over.setdefault(kv["target"], {})[kv["param"]] = anim.sample(track_, f, kv["ease"])
    live = state["live"] or (lambda g: True)
    for name, ch in over.items():
        role, base, o = state["base"][name]
        v = dict(base, **ch)
        if role == "cam":
            place_cam(state, o, v)
        elif role == "light":
            pos = point(state, v["at"])
            if v.get("look") is not None: track(o, pos, point(state, v["look"]))
            else: o.location = pos
            o.data.energy = v["watts"] if live(v.get("group")) else 0.0
            o.data.color = tuple(v["color"])
        elif role == "world":
            o.inputs[0].default_value = tuple(v["color"]) + (1.0,)
            o.inputs[1].default_value = v["strength"] if live(v.get("group")) else 0.0
        elif role == "kit":
            at = list(v["at"])
            if len(at) == 2: at.append(base["at"][2])
            o.location = at
            o.rotation_euler = Euler([math.radians(a) for a in v["rot"]])
            o.scale = (v["scale"],) * 3
            inst = state["inst"][name]
            for pn, setter in KITS[inst["kind"]].live.items():
                if pn in ch:
                    setter(inst, ch[pn])
                    if not live(inst["group"]):
                        for lo in inst["lights"]: lo.data.energy = 0.0
    bpy.context.view_layer.update()


def gate(state, only, without):
    """A light-group pass: lights, sky and glowing surfaces outside it go dark; a surface that is only glow goes."""
    live = (lambda g: g == only) if only else (lambda g: g != without)
    state["live"] = live
    sc = bpy.context.scene
    for o in state["lights"]:
        if not live(o.get("tess_group")): o.data.energy = 0.0
    if not live(state["world_group"]):
        sc.world.node_tree.nodes["Background"].inputs[1].default_value = 0.0
    for inst in state["inst"].values():
        for o in inst["parts"]:
            if live(o.get("tess_group")) or o.type != "MESH": continue
            for slot in o.material_slots:
                m = slot.material
                if not m: continue
                if m.get("tess_emit_only"):
                    o.hide_render = True
                else:
                    b = m.node_tree.nodes.get("Principled BSDF")
                    if b and b.inputs["Emission Strength"].default_value > 0:
                        m2 = m.copy(); m2.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 0.0
                        slot.material = m2


# ---------------------------------------------------------------- what the camera sees, without rendering

def blur_px(state, p):
    c = state["cam"].data
    if not c.dof.use_dof: return 0.0
    f = c.lens / 1000; N = c.dof.aperture_fstop; s = c.dof.focus_distance
    d = (state["cam"].matrix_world.inverted() @ Vector(p)).z * -1
    if d <= f or s <= f: return 0.0
    coc = (f * f / (N * (s - f))) * abs(d - s) / d                # metres on the sensor
    return coc / (c.sensor_width / 1000) * state["render"]["res"][0]


def frame(state):
    sc = bpy.context.scene; cam = state["cam"]; dg = bpy.context.evaluated_depsgraph_get()
    rows = {}
    for name, inst in state["inst"].items():
        xs, ys = [], []
        for o in inst["parts"]:
            if o.type != "MESH" or o.hide_render: continue
            mw = o.matrix_world
            for vtx in o.data.vertices:
                q = world_to_camera_view(sc, cam, mw @ vtx.co)
                if q.z > 0: xs.append(q.x); ys.append(1 - q.y)
        if not xs:
            rows[name] = {"in": 0}; continue
        x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
        cx0, cx1, cy0, cy1 = max(0, x0), min(1, x1), max(0, y0), min(1, y1)
        area = max(1e-9, (x1 - x0) * (y1 - y0))
        vis = max(0, cx1 - cx0) * max(0, cy1 - cy0) / area
        c = state["anchors"][name].get("center")
        rows[name] = {"in": round(vis * 100), "box": [round(x, 2) for x in (x0, y0, x1, y1)],
                      "dist": round((Vector(c) - cam.location).length, 2) if c else None,
                      "blur": round(blur_px(state, c), 1) if c else None}
    c = cam.data
    hfov = math.degrees(2 * math.atan(c.sensor_width / 2 / c.lens))
    return {"cam": {"lens": c.lens, "f": c.dof.aperture_fstop if c.dof.use_dof else 0, "focus": round(c.dof.focus_distance, 3), "hfov": round(hfov, 1)},
            "obj": rows}


# ---------------------------------------------------------------- render and measure

def render(state, out, measure=True):
    import numpy as np
    sc = bpy.context.scene
    out = os.path.abspath(out); os.makedirs(os.path.dirname(out), exist_ok=True)
    side = out + ".idx"
    if measure:
        sc.view_layers[0].use_pass_object_index = True
        sc.use_nodes = True; nt = sc.node_tree
        for nd in list(nt.nodes): nt.nodes.remove(nd)
        rl = nt.nodes.new("CompositorNodeRLayers"); comp = nt.nodes.new("CompositorNodeComposite")
        nt.links.new(rl.outputs["Image"], comp.inputs["Image"])
        fo = nt.nodes.new("CompositorNodeOutputFile"); fo.base_path = side
        fo.format.file_format = "OPEN_EXR"; fo.format.color_depth = "32"; fo.format.color_mode = "RGB"
        fo.file_slots[0].path = "idx"
        nt.links.new(rl.outputs["IndexOB"], fo.inputs[0])
    sc.render.filepath = out
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    res = {"img": out, "s": round(time.time() - t0, 1), "res": list(state["render"]["res"]), "spp": state["render"]["samples"]}
    if not measure:
        return res

    def pixels(path):
        im = bpy.data.images.load(path); im.colorspace_settings.name = "Non-Color"
        w, h = im.size; a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a)
        return a.reshape(h, w, 4)[::-1]
    img = pixels(out)
    idxf = sorted(glob.glob(os.path.join(side, "idx*.exr")))
    idx = np.rint(pixels(idxf[-1])[..., 0]).astype(np.int32) if idxf else None
    for f in idxf: os.remove(f)
    try: os.rmdir(side)
    except OSError: pass
    Y = img[..., 0] * 0.2126 + img[..., 1] * 0.7152 + img[..., 2] * 0.0722
    hi = img[..., :3].max(-1)
    p5, p50, p95 = (float(x) for x in np.percentile(Y, [5, 50, 95]))
    res["exp"] = {"p5": round(p5, 3), "p50": round(p50, 3), "p95": round(p95, 3),
                  "clip": round(float((hi >= 0.99).mean()) * 100, 2), "crush": round(float((Y <= 0.015).mean()) * 100, 1)}
    rows = {}
    H, W = Y.shape
    if idx is not None:
        n = int(idx.max()) + 1
        cnt = np.bincount(idx.ravel(), minlength=n); lum = np.bincount(idx.ravel(), weights=Y.ravel(), minlength=n)
        for name, inst in state["inst"].items():
            k = inst["index"]
            c = state["anchors"][name].get("center")
            row = {"cov": round(float(cnt[k]) / Y.size * 100, 2) if k < n else 0.0}
            if k < n and cnt[k]:
                ys, xs = np.nonzero(idx == k)
                row["box"] = [round(xs.min() / W, 2), round(ys.min() / H, 2), round((xs.max() + 1) / W, 2), round((ys.max() + 1) / H, 2)]
                row["luma"] = round(float(lum[k] / cnt[k]), 3)
            row["blur"] = round(blur_px(state, c), 1) if c else None
            rows[name] = row
        res["bg"] = round(float(cnt[0]) / Y.size * 100, 1) if n else 100.0
    res["obj"] = rows
    return res


# ---------------------------------------------------------------- entry

def frames(job):
    a, b, every = job["frames"]
    fs = list(range(a, b + 1, every))
    return fs + [b] if fs[-1] != b else fs


def shot(state, out, measure):
    res = render(state, out, measure=measure)
    fr = frame(state)
    for k, row in res.get("obj", {}).items():
        row["in"] = fr["obj"].get(k, {}).get("in")
    res["cam"] = fr["cam"]
    return res


def main(job):
    try:
        sc, state = build(job["lines"], job.get("pass"), job.get("frame"))
        cmd = job["cmd"]
        if cmd == "frame" and job.get("frames"):
            rows = []
            for f in frames(job):
                animate(state, f); rows.append(dict(frame(state), f=f))
            out = {"frames": rows}
        elif cmd == "frame":
            out = frame(state)
        elif cmd == "export":
            from .export import export
            fr = frame(state)
            out = export(state, job["lines"], job)
            out["frame"] = fr
        elif cmd == "film":
            rows, t0 = [], time.time()
            for f in frames(job):
                animate(state, f)
                rows.append(dict(shot(state, os.path.join(job["out"], f"f{f:04d}.png"), job.get("measure", True)), f=f))
                print(f"@@FRAME {f}", flush=True)
            out = {"frames": rows, "dir": job["out"], "s": round(time.time() - t0, 1),
                   "res": rows[0]["res"], "spp": rows[0]["spp"]}
        else:
            out = shot(state, job["out"], job.get("measure", True))
    except Where as e:
        out = {"err": str(e)}
    except Exception as e:
        tb = traceback.extract_tb(e.__traceback__)[-1]
        out = {"err": f"{type(e).__name__}: {e} (at {os.path.basename(tb.filename)}:{tb.lineno})"}
    sys.stdout.write("\n@@TESS " + json.dumps(out) + "\n"); sys.stdout.flush()
