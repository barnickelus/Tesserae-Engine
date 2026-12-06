"""The material library. Each entry is a Principled BSDF in a few numbers; a few have a node recipe (`fn`).
Colours are written as #rrggbb (sRGB) and turned linear when the material is built."""
import math

LIB = {
    # wood, stone, plaster
    "oak": dict(base="#5a351b", rough=0.42, fn="oak", doc="dark oak, its grain running along x, a light coat"),
    "darkwood": dict(base="#20130a", rough=0.6),
    "plaster": dict(base="#2a2622", rough=0.9),
    "clay": dict(base="#b5a99a", rough=0.6),
    # paper, leather, cloth
    "paper": dict(base="#e9dfc8", rough=0.85, sss=0.05, doc="laid paper"),
    "pageblock": dict(base="#d8cba9", rough=0.9, doc="the edges of a book's pages"),
    "calf": dict(base="#4a1f16", rough=0.55, doc="calfskin binding"),
    "vellum": dict(base="#b9a67c", rough=0.6),
    "linen": dict(base="#d9d2c3", rough=0.8, sss=0.05),
    # metal
    "brass": dict(base="#b08a3a", rough=0.28, metal=1.0),
    "pewter": dict(base="#8d8f92", rough=0.35, metal=1.0),
    "lead": dict(base="#0b0b0c", rough=0.6),
    "gold": dict(base="#e8b04a", rough=0.2, metal=1.0),
    "chrome": dict(base="#e6e6e6", rough=0.05, metal=1.0),
    "steel": dict(base="#9a9da1", rough=0.3, metal=1.0),
    # glass, liquids, wax
    "inkglass": dict(base="#0c1016", rough=0.12, coat=0.6, doc="dark bottle glass"),
    "glass": dict(base="#ffffff", rough=0.0, trans=1.0, ior=1.45),
    "ink": dict(base="#050608", rough=0.05),
    "wax": dict(base="#efe2c2", rough=0.55, sss=0.6),
    "wick": dict(base="#15100c", rough=0.9),
    # feather and flame
    "quill": dict(base="#d9c9a3", rough=0.35, doc="a quill's shaft"),
    "feather": dict(base="#efe6d2", rough=0.7, sss=0.2, fn="feather", doc="a vane, its barbs in a fine wave bump"),
    "flame": dict(fn="flame", kelvin=2100, emit_k=60, doc="a candle flame: black-body glow only, no surface"),
    # plain
    "white": dict(base="#F7F5F0", rough=0.55),
    "black": dict(base="#0E1116", rough=0.95),
    "amber": dict(base="#F5B841", rough=0.42),
    "plastic": dict(base="#5FA8D3", rough=0.4),
}

DEFAULTS = dict(rough=0.5, metal=0.0, spec=0.5, sss=0.0, coat=0.0, trans=0.0, ior=1.5, emit=None, emit_k=0.0, space="object")


def derive(name, over, lib=LIB):
    """A `mat` line's material: the library one it names in from= (if any), with the line's own values on top.
    Values the line leaves unset (None) keep the library's."""
    s = dict(lib.get(name) or {})
    s.update({k: v for k, v in over.items() if v is not None})
    return s


def resolve(spec):
    """Fill a material spec with the Principled defaults."""
    out = dict(DEFAULTS)
    out.update({k: v for k, v in spec.items() if v is not None})
    return out


# ---------------------------------------------------------------- node recipes (run inside Blender)

def build(bpy, name, spec, lin):
    """Make a Blender material from a resolved spec. `lin` turns '#rrggbb' into linear RGB."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    if spec.get("fn") == "flame":
        nt.nodes.remove(nt.nodes["Principled BSDF"])
        em = nt.nodes.new("ShaderNodeEmission"); bb = nt.nodes.new("ShaderNodeBlackbody")
        bb.inputs[0].default_value = spec.get("kelvin", 2100); em.inputs["Strength"].default_value = spec["emit_k"]
        nt.links.new(bb.outputs[0], em.inputs["Color"]); nt.links.new(em.outputs[0], nt.nodes["Material Output"].inputs["Surface"])
        m["tess_emit_only"] = True; m["tess_kelvin"] = float(spec.get("kelvin", 2100)); m["tess_emit_k"] = float(spec["emit_k"])
        return m
    b = nt.nodes["Principled BSDF"]
    rgba = lambda c: tuple(lin(c)) + (1.0,)
    b.inputs["Base Color"].default_value = rgba(spec["base"])
    b.inputs["Roughness"].default_value = spec["rough"]
    b.inputs["Metallic"].default_value = spec["metal"]
    b.inputs["Specular IOR Level"].default_value = spec["spec"]
    if spec["emit"]:
        b.inputs["Emission Color"].default_value = rgba(spec["emit"]); b.inputs["Emission Strength"].default_value = spec["emit_k"]
    if spec["sss"]:
        b.inputs["Subsurface Weight"].default_value = spec["sss"]; b.inputs["Subsurface Radius"].default_value = (0.02, 0.012, 0.006)
    if spec["coat"]:
        b.inputs["Coat Weight"].default_value = spec["coat"]; b.inputs["Coat Roughness"].default_value = 0.2
    if spec["trans"]:
        b.inputs["Transmission Weight"].default_value = spec["trans"]; b.inputs["IOR"].default_value = spec["ior"]
    fn = spec.get("fn")
    if fn: m["tess_fn"] = fn                                 # procedural: an export bakes it to images

    def texspace(tc):
        """Lay the texture in world space: the Object output of a coordinate node pointed at an empty at the origin."""
        if spec["space"] == "world":
            w = bpy.data.objects.get("tess_world")
            if w is None:
                w = bpy.data.objects.new("tess_world", None); bpy.context.scene.collection.objects.link(w)
            tc.object = w
    if fn == "oak":
        tc = nt.nodes.new("ShaderNodeTexCoord"); texspace(tc); mp = nt.nodes.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (1.2, 14, 14)
        wv = nt.nodes.new("ShaderNodeTexNoise"); wv.inputs["Scale"].default_value = 3.0; wv.inputs["Detail"].default_value = 8; wv.inputs["Roughness"].default_value = 0.62
        rp = nt.nodes.new("ShaderNodeValToRGB"); e = rp.color_ramp.elements
        e[0].position = 0.3; e[0].color = rgba(spec.get("dark", "#1c0f08")); e[1].position = 0.72; e[1].color = rgba(spec["base"])
        bp = nt.nodes.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = 0.12
        nt.links.new(tc.outputs["Object"], mp.inputs["Vector"]); nt.links.new(mp.outputs["Vector"], wv.inputs["Vector"]); nt.links.new(wv.outputs["Fac"], rp.inputs["Fac"])
        nt.links.new(rp.outputs["Color"], b.inputs["Base Color"]); nt.links.new(wv.outputs["Fac"], bp.inputs["Height"]); nt.links.new(bp.outputs["Normal"], b.inputs["Normal"])
        b.inputs["Coat Weight"].default_value = 0.25; b.inputs["Coat Roughness"].default_value = 0.3
    elif fn == "feather":
        tc = nt.nodes.new("ShaderNodeTexCoord"); texspace(tc); mp = nt.nodes.new("ShaderNodeMapping"); mp.inputs["Rotation"].default_value = (0, math.radians(38), 0)
        wv = nt.nodes.new("ShaderNodeTexWave"); wv.inputs["Scale"].default_value = 260; wv.inputs["Distortion"].default_value = 1.2; wv.inputs["Detail"].default_value = 1.5
        bp = nt.nodes.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = 0.35; bp.inputs["Distance"].default_value = 0.0006
        nt.links.new(tc.outputs["Object"], mp.inputs["Vector"]); nt.links.new(mp.outputs["Vector"], wv.inputs["Vector"])
        nt.links.new(wv.outputs["Fac"], bp.inputs["Height"]); nt.links.new(bp.outputs["Normal"], b.inputs["Normal"])
    return m
