"""Export a built scene for three.js (runs inside Blender).

    <stem>.glb            the meshes and their materials (glTF 2.0), Y up
    <stem>.three.json     the camera, lights, sky, look, light groups and which parts make up each object
    <stem>.lightmaps/     with bake: Cycles' diffuse light (direct and bounced) per part, half-float EXR

Procedural materials (the oak's grain, a feather's barbs) don't survive glTF, so they are baked into an
albedo and a normal map first. A material that is only glow (a flame) becomes a black emissive one.
"""
import bpy, os, json, math, time, glob, shutil
from mathutils import Vector
from . import color as C


def yup(v):
    """Blender's Z-up to glTF's Y-up."""
    return [round(v[0], 6), round(v[2], 6), round(-v[1], 6)]


def select_only(o):
    for x in bpy.context.view_layer.objects:
        x.select_set(False)
    o.select_set(True)
    bpy.context.view_layer.objects.active = o


def realize(o):
    """Apply the modifiers, so the mesh that is unwrapped and baked is the one that is drawn."""
    if not o.modifiers:
        return
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    mats = [s.material for s in o.material_slots]
    o.modifiers.clear()
    o.data = me
    me.materials.clear()
    for m in mats:
        me.materials.append(m)


def unwrap(o):
    """One unique UV layout per part (no overlaps), for baked textures and light maps alike."""
    me = o.data
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    me.uv_layers.new(name="UVMap")
    select_only(o)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.01, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode="OBJECT")


def area(o):
    """The part's surface area in the world, in square metres."""
    s = o.matrix_world.to_scale()
    return sum(p.area for p in o.data.polygons) * abs(s.x * s.y * s.z) ** (2 / 3)


def size_for(o, density, lo=32, hi=2048):
    """Texture size for a part: its surface area at `density` pixels a metre, packing at about half."""
    side = math.sqrt(max(area(o), 1e-8) / 0.5) * density
    s = lo
    while s < side and s < hi:
        s *= 2
    return s


def bake(o, kind, img, samples, passes=None):
    """Bake one part into img through a temporary image node in each of its materials."""
    sc = bpy.context.scene
    nodes = []
    for slot in o.material_slots:
        m = slot.material
        if not m or not m.use_nodes: continue
        n = m.node_tree.nodes.get("tess_bake") or m.node_tree.nodes.new("ShaderNodeTexImage")
        n.name = "tess_bake"; n.image = img
        for x in m.node_tree.nodes: x.select = False
        n.select = True; m.node_tree.nodes.active = n
        nodes.append((m, n))
    select_only(o)
    sc.cycles.samples = samples
    b = sc.render.bake
    b.use_selected_to_active = False; b.target = "IMAGE_TEXTURES"; b.margin = 6; b.margin_type = "EXTEND"; b.use_clear = True
    if kind == "NORMAL":
        bpy.ops.object.bake(type="NORMAL", normal_space="TANGENT")
    else:
        bpy.ops.object.bake(type="DIFFUSE", pass_filter=passes)
    for m, n in nodes:
        m.node_tree.nodes.remove(n)


def own_material(o, m):
    """A copy of m for this part alone (its baked images are its own)."""
    m2 = m.copy(); m2.name = f"{m.name}~{o.name}"
    for s in o.material_slots:
        if s.material == m: s.material = m2
    return m2


def bake_procedural(o, m, tex_dir, density, log):
    """Replace a procedural material on o with its albedo and normal, baked to images."""
    s = size_for(o, density)
    alb = bpy.data.images.new(f"{o.name}_albedo", s, s, alpha=False)
    nrm = bpy.data.images.new(f"{o.name}_normal", s, s, alpha=False); nrm.colorspace_settings.name = "Non-Color"
    m = own_material(o, m)
    bake(o, "DIFFUSE", alb, 4, {"COLOR"})
    bake(o, "NORMAL", nrm, 4)
    nt = m.node_tree; b = nt.nodes["Principled BSDF"]
    keep = {b, nt.nodes["Material Output"]}
    for n in list(nt.nodes):
        if n not in keep: nt.nodes.remove(n)
    for img, name in ((alb, "albedo"), (nrm, "normal")):
        img.filepath_raw = os.path.join(tex_dir, f"{o.name}_{name}.png"); img.file_format = "PNG"; img.save()
    ta = nt.nodes.new("ShaderNodeTexImage"); ta.image = alb
    tn = nt.nodes.new("ShaderNodeTexImage"); tn.image = nrm
    nm = nt.nodes.new("ShaderNodeNormalMap")
    nt.links.new(ta.outputs["Color"], b.inputs["Base Color"])
    nt.links.new(tn.outputs["Color"], nm.inputs["Color"]); nt.links.new(nm.outputs["Normal"], b.inputs["Normal"])
    log.append(f"{o.name}: baked {m.get('tess_fn')} to {s}px")


def glow_to_principled(m):
    """A glow-only material (Emission + Blackbody) as a black Principled one that glows: glTF can carry that."""
    nt = m.node_tree
    for n in list(nt.nodes):
        if n.type != "OUTPUT_MATERIAL": nt.nodes.remove(n)
    b = nt.nodes.new("ShaderNodeBsdfPrincipled")
    b.inputs["Base Color"].default_value = (0, 0, 0, 1); b.inputs["Roughness"].default_value = 1.0
    b.inputs["Emission Color"].default_value = tuple(C.kelvin(m.get("tess_kelvin", 2100))) + (1.0,)
    b.inputs["Emission Strength"].default_value = m.get("tess_emit_k", 1.0)
    nt.links.new(b.outputs[0], nt.nodes["Material Output"].inputs["Surface"])


def denoise(paths, log):
    """OIDN through Blender's compositor on each light map (no scene render: there is no Render Layers node)."""
    sc = bpy.context.scene
    keep = (sc.use_nodes, sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage)
    sc.use_nodes = True; nt = sc.node_tree
    for p in paths:
        for n in list(nt.nodes): nt.nodes.remove(n)
        img = bpy.data.images.load(p)
        w, h = img.size
        sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = w, h, 100
        src = nt.nodes.new("CompositorNodeImage"); src.image = img
        dn = nt.nodes.new("CompositorNodeDenoise"); dn.use_hdr = True; dn.prefilter = "NONE"
        comp = nt.nodes.new("CompositorNodeComposite")
        out = nt.nodes.new("CompositorNodeOutputFile"); out.base_path = os.path.dirname(p) + "/dn"
        out.format.file_format = "OPEN_EXR"; out.format.color_depth = "16"; out.format.exr_codec = "ZIP"; out.format.color_mode = "RGB"
        out.file_slots[0].path = os.path.splitext(os.path.basename(p))[0] + "_"
        nt.links.new(src.outputs[0], dn.inputs["Image"]); nt.links.new(dn.outputs[0], comp.inputs["Image"]); nt.links.new(dn.outputs[0], out.inputs[0])
        bpy.ops.render.render(write_still=False)
        got = sorted(glob.glob(os.path.join(os.path.dirname(p), "dn", os.path.splitext(os.path.basename(p))[0] + "_*.exr")))
        if got:
            shutil.move(got[-1], p)
        else:
            log.append(f"denoise: nothing written for {os.path.basename(p)}")
        bpy.data.images.remove(img)
    shutil.rmtree(os.path.join(os.path.dirname(paths[0]), "dn"), ignore_errors=True) if paths else None
    for n in list(nt.nodes): nt.nodes.remove(n)
    sc.use_nodes, sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = keep


def save_exr(img, path):
    """A float image to a half-float EXR, linear as it is (no view transform)."""
    sc = bpy.context.scene; st = sc.render.image_settings
    keep = (st.file_format, st.color_depth, st.exr_codec, st.color_mode)
    st.file_format = "OPEN_EXR"; st.color_depth = "16"; st.exr_codec = "ZIP"; st.color_mode = "RGB"
    img.save_render(path, scene=sc)
    st.file_format, st.color_depth, st.exr_codec, st.color_mode = keep


LUT_N, LUT_LO, LUT_HI = 40, -13.0, 7.0      # the colour table: 40 steps a channel, -13 to +7 stops about 0.18


def look_table(look, path):
    """Blender's own view transform and look, sampled as a 3D table (linear Rec.709 in, display sRGB out).

    Input is shaped per channel as s = (log2(x / 0.18) - LO) / (HI - LO), so the steps are half a stop apart.
    Written as little-endian uint16 RGB, red fastest, then green, then blue.
    """
    import numpy as np
    from .scene import LOOKS
    sc = bpy.context.scene; vs = sc.view_settings; st = sc.render.image_settings
    keep = (vs.view_transform, vs.look, vs.exposure, vs.gamma, st.file_format, st.color_depth, st.color_mode, sc.render.dither_intensity)
    N = LUT_N
    s = np.linspace(0, 1, N, dtype=np.float32)
    x = 0.18 * np.exp2(LUT_LO + s * (LUT_HI - LUT_LO))
    x[0] = 0.0
    b, g, r = np.meshgrid(x, x, x, indexing="ij")              # rows are blue, columns run red fastest, then green
    rgba = np.stack([r, g, b, np.ones_like(r)], -1).reshape(N, N * N, 4)
    img = bpy.data.images.new("tess_lut", N * N, N, alpha=False, float_buffer=True)
    img.pixels.foreach_set(rgba.ravel())
    vs.view_transform, vs.look = LOOKS[look]; vs.exposure = 0.0; vs.gamma = 1.0
    st.file_format = "PNG"; st.color_depth = "16"; st.color_mode = "RGB"; sc.render.dither_intensity = 0.0
    tmp = path + ".png"
    img.save_render(tmp, scene=sc)
    bpy.data.images.remove(img)
    im = bpy.data.images.load(tmp); im.colorspace_settings.name = "Non-Color"
    a = np.empty(N * N * N * 4, np.float32); im.pixels.foreach_get(a)
    bpy.data.images.remove(im); os.remove(tmp)
    out = np.rint(np.clip(a.reshape(-1, 4)[:, :3], 0, 1) * 65535).astype("<u2")
    out.tofile(path)
    vs.view_transform, vs.look, vs.exposure, vs.gamma, st.file_format, st.color_depth, st.color_mode, sc.render.dither_intensity = keep


def look_tables(meta, base):
    """One table for each look the scene and its passes use (Standard needs none), shared by every scene."""
    d = os.path.join(os.path.dirname(base), "looks"); os.makedirs(d, exist_ok=True)
    looks = {meta["look"]} | {p.get("look") for p in meta["passes"].values() if p.get("look")}
    tables = {}
    for lk in sorted(looks - {"standard"}):
        p = os.path.join(d, f"{lk}-{LUT_N}.bin")
        if not os.path.exists(p): look_table(lk, p)
        tables[lk] = os.path.relpath(p, os.path.dirname(base))
    return {"n": LUT_N, "lo": LUT_LO, "hi": LUT_HI, "tables": tables}


def glow_shade(state, light, n=64, seed=7):
    """How much of a soft point or spot light its own glow hides (a candle's flame around its light), 0..1.

    Cycles shades a soft point light as a disc at its centre facing the surface it lights, and a glow-only
    mesh in that disc blocks it like any other (the candle's flame hides a third of its light). three.js
    lights have no size, so the share is measured here: rays from points on that disc to each part the light
    reaches, weighted by how much of the light the part takes (its area over the distance squared).
    """
    import random
    d = light.data; r = d.shadow_soft_size
    if d.type not in ("POINT", "SPOT") or r <= 0:
        return 0.0
    parts = [o for inst in state["inst"].values() for o in inst["parts"] if o.type == "MESH" and not o.hide_render]
    glow = {o.name for o in parts if any(s.material and s.material.get("tess_emit_only") for s in o.material_slots)}
    c = light.matrix_world.translation
    if not any((Vector(o.matrix_world @ (sum((Vector(b) for b in o.bound_box), Vector()) / 8)) - c).length < 4 * r + max(o.dimensions)
               for o in parts if o.name in glow):
        return 0.0
    sc = bpy.context.scene; dg = bpy.context.evaluated_depsgraph_get(); rnd = random.Random(seed)
    num = den = 0.0
    for o in parts:
        if o.name in glow: continue
        T = o.matrix_world @ (sum((Vector(b) for b in o.bound_box), Vector()) / 8)
        dist = (T - c).length
        if dist < 1e-4: continue
        w = area(o) / dist ** 2
        f = (T - c).normalized(); t = f.orthogonal().normalized(); b = f.cross(t); hit = 0
        for i in range(n):
            u, a = math.sqrt(rnd.random()) * r, rnd.uniform(0, 2 * math.pi)
            p = c + t * (u * math.cos(a)) + b * (u * math.sin(a))
            v = T - p; L = v.length; v.normalize()
            ok, loc, nor, idx, ob, m = sc.ray_cast(dg, p + v * 1e-6, v, distance=L - 1e-3)
            if ok and ob.name in glow: hit += 1
        num += w * hit / n; den += w
    return round(num / den, 3) if den else 0.0


def describe(state, lines):
    """The camera, lights, sky, look and objects, in three.js terms (Y up, metres, Cycles' light units)."""
    sc = bpy.context.scene; r = state["render"]
    cam = state["cam"]; mw = cam.matrix_world
    fwd = mw.to_3x3() @ Vector((0, 0, -1)); up = mw.to_3x3() @ Vector((0, 1, 0))
    c = cam.data
    out = {
        "res": [int(r["res"][0]), int(r["res"][1])], "look": r["look"], "exposure": r["exposure"],
        "camera": {"pos": yup(mw.translation), "target": yup(mw.translation + fwd), "up": yup(up), "lens": c.lens, "sensor": c.sensor_width,
                   "f": c.dof.aperture_fstop if c.dof.use_dof else 0, "focus": c.dof.focus_distance},
        "world": {"color": list(sc.world.node_tree.nodes["Background"].inputs[0].default_value)[:3],
                  "strength": sc.world.node_tree.nodes["Background"].inputs[1].default_value, "group": state["world_group"]},
        "lights": [], "objects": {}, "passes": {},
    }
    for o in state["lights"]:
        d = o.data; m = o.matrix_world
        L = {"name": o.name, "type": d.type.lower(), "pos": yup(m.translation), "dir": yup(m.to_3x3() @ Vector((0, 0, -1))),
             "up": yup(m.to_3x3() @ Vector((0, 1, 0))), "watts": d.energy, "color": list(d.color), "group": o.get("tess_group")}
        if d.type == "AREA":
            L["size"] = [d.size, d.size_y if d.shape in ("RECTANGLE", "ELLIPSE") else d.size]
        if d.type in ("POINT", "SPOT"):
            L["soft"] = d.shadow_soft_size
            L["glow_shade"] = glow_shade(state, o)
        if d.type == "SPOT":
            L["cone"] = d.spot_size; L["blend"] = d.spot_blend
        out["lights"].append(L)
    for name, inst in state["inst"].items():
        out["objects"][name] = {"index": inst["index"], "kind": inst["kind"], "group": inst["group"],
                                "parts": [o.name for o in inst["parts"]]}
    for l in lines:
        if l["kind"] == "pass":
            out["passes"][l["name"]] = {k: v for k, v in l["v"].items() if v is not None}
    return out


def motion(state):
    """Per frame, what the keys move, in three.js terms: the camera, the lights, the keyed objects' roots and the sky.
    Series that never change are left out. Ends with the scene back at its still frame."""
    from .scene import animate
    from . import anim
    sp = anim.span(state["keys"])
    if not sp: return None
    keyed = {k["v"]["target"] for k in state["keys"]}
    roots = {n: state["base"][n][2] for n in keyed if state["base"].get(n, ("",))[0] == "kit"}
    sc = bpy.context.scene; bg = sc.world.node_tree.nodes["Background"]
    cols = {}
    def put(k, v): cols.setdefault(k, []).append([round(x, 5) for x in v] if isinstance(v, (list, tuple)) else round(v, 5))
    for f in range(sp[0], sp[1] + 1):
        animate(state, f)
        cam = state["cam"]; mw = cam.matrix_world; c = cam.data
        put("camera.pos", yup(mw.translation)); put("camera.target", yup(mw.translation + mw.to_3x3() @ Vector((0, 0, -1))))
        put("camera.up", yup(mw.to_3x3() @ Vector((0, 1, 0)))); put("camera.lens", c.lens)
        put("camera.f", c.dof.aperture_fstop if c.dof.use_dof else 0); put("camera.focus", c.dof.focus_distance)
        for o in state["lights"]:
            m = o.matrix_world
            put(f"light.{o.name}.pos", yup(m.translation)); put(f"light.{o.name}.dir", yup(m.to_3x3() @ Vector((0, 0, -1))))
            put(f"light.{o.name}.up", yup(m.to_3x3() @ Vector((0, 1, 0))))
            put(f"light.{o.name}.watts", o.data.energy); put(f"light.{o.name}.color", list(o.data.color))
        for n, o in roots.items():
            q = o.matrix_world.to_quaternion(); s_ = o.matrix_world.to_scale(); t = o.matrix_world.translation
            put(f"root.{n}.pos", yup(t)); put(f"root.{n}.quat", [q.x, q.z, -q.y, q.w]); put(f"root.{n}.scale", [s_.x, s_.z, s_.y])
        put("world.color", list(bg.inputs[0].default_value)[:3]); put("world.strength", bg.inputs[1].default_value)
    animate(state, state["render"]["frame"])
    tracks = {k: v for k, v in cols.items() if any(x != v[0] for x in v)}
    return {"start": sp[0], "end": sp[1], "fps": state["render"].get("fps", 24), "tracks": tracks}


def export(state, lines, job):
    """Write the GLB (unless only the description is wanted), the light maps (with bake) and the description."""
    t0 = time.time()
    base = os.path.abspath(job["out"])
    os.makedirs(os.path.dirname(base), exist_ok=True)
    meta = describe(state, lines)
    meta["looks"] = look_tables(meta, base)
    log = []
    if job.get("glb", True):
        tex = base + ".textures"; lm = base + ".lightmaps"
        for d in (tex, lm): shutil.rmtree(d, ignore_errors=True)
        os.makedirs(tex)
        sc = bpy.context.scene
        parts = [o for inst in state["inst"].values() for o in inst["parts"] if o.type == "MESH" and not o.hide_render]
        glow = {o for o in parts if any(s.material and s.material.get("tess_emit_only") for s in o.material_slots)}
        proc = {o for o in parts if any(s.material and s.material.get("tess_fn") in ("oak", "feather") for s in o.material_slots)}
        bake_light = job.get("bake")
        for o in parts:
            o["tess_part"] = o.name                         # survives glTF's renaming (three.js drops the dots)
        for o in parts:
            if o in proc or (bake_light and o not in glow):
                realize(o); unwrap(o)
        for o in sorted(proc, key=lambda x: x.name):
            for s in list(o.material_slots):
                if s.material and s.material.get("tess_fn") in ("oak", "feather"):
                    bake_procedural(o, s.material, tex, job.get("tex_density", 512), log)
        maps = {}
        if bake_light:
            os.makedirs(lm)
            tb = time.time()
            for o in parts:
                if o in glow: continue
                s = size_for(o, job.get("lm_density", 192), lo=128, hi=1024)
                img = bpy.data.images.new(f"{o.name}_light", s, s, alpha=False, float_buffer=True)
                bake(o, "DIFFUSE", img, job.get("lm_samples", 128), {"DIRECT", "INDIRECT"})
                p = os.path.join(lm, f"{o.name}.exr"); save_exr(img, p)
                maps[o.name] = os.path.relpath(p, os.path.dirname(base))
            log.append(f"light maps: {len(maps)} parts in {time.time() - tb:.0f}s")
            if job.get("denoise", True) and maps:
                td = time.time(); denoise([os.path.join(os.path.dirname(base), p) for p in maps.values()], log)
                log.append(f"denoised in {time.time() - td:.0f}s")
        for o in glow:
            for s in o.material_slots:
                if s.material and s.material.get("tess_emit_only"): glow_to_principled(s.material)
        bpy.ops.export_scene.gltf(filepath=base + ".glb", export_format="GLB", export_apply=True, export_extras=True,
                                  export_cameras=False, export_lights=False, export_yup=True, export_tangents=True,
                                  export_texcoords=True, export_normals=True, export_materials="EXPORT", export_image_format="JPEG", export_image_quality=90)
        shutil.rmtree(tex, ignore_errors=True)
        meta["glb"] = os.path.basename(base) + ".glb"
        meta["lightmaps"] = maps
        meta["hash"] = job.get("hash")
    else:
        old = json.load(open(base + ".three.json"))
        for k in ("glb", "lightmaps", "hash"): meta[k] = old.get(k)
    meta["anim"] = motion(state)
    if meta["anim"] and meta.get("lightmaps"):
        moved = sorted({k.split(".")[1] for k in meta["anim"]["tracks"] if k.startswith(("root.", "light."))})
        if moved: log.append(f"note: {', '.join(moved)} move or change over the shot, but the light maps hold frame {state['render']['frame']}'s light")
    json.dump(meta, open(base + ".three.json", "w"), indent=1)
    return {"glb": base + ".glb", "json": base + ".three.json", "lightmaps": len(meta.get("lightmaps") or {}),
            "s": round(time.time() - t0, 1), "log": log}
