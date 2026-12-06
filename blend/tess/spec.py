"""What a scene line may say: the kinds of line and their parameters. No Blender needed."""


class P:
    """One parameter: its type, its default (written in scene syntax, so `info` can print it as is) and a short note."""
    __slots__ = ("type", "default", "doc")

    def __init__(self, type, default=None, doc=""):
        self.type, self.default, self.doc = type, default, doc


class Kind:
    """A kind of line: `render`, `light`, a kit such as `page`. `anchors` are the named points other lines may refer to.
    `live` names a kit's own parameters that can be keyed without rebuilding it (param -> setter, in Blender)."""

    def __init__(self, name, doc, params, anchors=(), build=None, role="kit", singleton=False, live=None):
        self.name, self.doc, self.params, self.anchors = name, doc, params, tuple(anchors)
        self.build, self.role, self.singleton, self.live = build, role, singleton, live or {}


# Every kit takes these as well as its own.
COMMON = {
    "at": P("at", "0,0,0", "where it stands: x,y (z=0 is the tabletop), x,y,z, or another object's anchor"),
    "on": P("ref", None, "stand on another object: z becomes that object's top"),
    "rot": P("angle", "0", "degrees: one number turns it about z; x,y,z for a full turn"),
    "scale": P("num", "1"),
    "mat": P("mat", None, "its main material, from the library or a `mat` line"),
    "color": P("color", None, "recolour the main material: #rrggbb"),
    "rough": P("num", None, "roughness of the main material, 0..1"),
    "group": P("str", None, "light group: `pass only=`/`without=` switch its lights and glow"),
    "hide": P("bool", "off"),
}

# The universal anchors every object has, from its bounding box.
BOX_ANCHORS = ("center", "top", "bottom")

CORE = {
    "render": Kind("render", "the picture: size, quality and look (the defaults are the film settings)", {
        "res": P("size", "1280x720", "width x height in pixels"),
        "samples": P("int", "48", "Cycles samples per pixel (adaptive; OIDN denoises)"),
        "noise": P("num", "0.02", "adaptive sampling threshold"),
        "denoise": P("bool", "on"),
        "seed": P("int", "7"),
        "look": P("enum:agx-mhc|agx|agx-hc|agx-mlc|agx-lc|filmic|standard|neutral", "agx-mhc", "view transform and look"),
        "exposure": P("num", "0", "stops"),
        "bounces": P("int", "6"),
        "clamp": P("num", "6", "indirect sample clamp; 0 = none"),
        "depth": P("enum:8|16", "8", "PNG bit depth"),
        "frame": P("int", "1", "the frame a still is taken at, when the scene has keys"),
        "fps": P("int", "24", "frames a second, for a film"),
    }, role="render", singleton=True),
    "world": Kind("world", "the light from everywhere else", {
        "color": P("color", "#0E1116"),
        "strength": P("num", "0.02"),
        "group": P("str", None),
    }, role="world", singleton=True),
    "pass": Kind("pass", "a named variant of the render: some light groups only, or other render settings", {
        "only": P("str", None, "keep only this light group's lights and glow"),
        "without": P("str", None, "switch this light group's lights and glow off"),
        "look": P("enum:agx-mhc|agx|agx-hc|agx-mlc|agx-lc|filmic|standard|neutral", None),
        "exposure": P("num", None),
        "depth": P("enum:8|16", None),
        "samples": P("int", None),
        "res": P("size", None),
    }, role="pass"),
    "mat": Kind("mat", "a material of the scene's own, usually a library one changed", {
        "from": P("mat", None, "start from this library material"),
        "base": P("color", None, "base colour"),
        "rough": P("num", None), "metal": P("num", None), "spec": P("num", None),
        "sss": P("num", None, "subsurface weight"), "coat": P("num", None),
        "trans": P("num", None, "transmission"), "ior": P("num", None),
        "emit": P("color", None), "emit_k": P("num", None, "emission strength"),
        "space": P("enum:object|world", None, "where a procedural texture (grain, barbs) is laid: on the object (default) or fixed to the world"),
    }, role="mat"),
    "light": Kind("light", "a lamp", {
        "kind": P("enum:point|area|spot|sun", "area"),
        "at": P("at", "0,0,1"),
        "look": P("point", None, "what it points at (area, spot, sun)"),
        "watts": P("num", "10", "power; for a sun, W/m2"),
        "color": P("color", "#ffffff", "#rrggbb or a temperature such as 2700K"),
        "size": P("size", "0.25", "area: one number for a square, WxH for a rectangle"),
        "soft": P("num", "0.05", "point and spot: radius of the bulb, for soft shadows"),
        "spread": P("num", None, "area: degrees"),
        "cone": P("num", "45", "spot: degrees"),
        "group": P("str", None),
    }, role="light"),
    "key": Kind("key", "animation: one setting over time.  key NAME.PARAM FRAME=VALUE FRAME=VALUE ... [ease=inout]"
                       "  e.g. key cam.at 1=0,-1,0.4 120=0,-0.8,0.35 ease=inout", {
        "ease": P("enum:inout|linear|in|out|smooth|step", "inout",
                  "between keys: inout eases both ends of each step; smooth runs one curve through them all; step holds"),
    }, role="key"),
    "cam": Kind("cam", "the camera", {
        "at": P("at", "0,-1,0.4"),
        "look": P("point", "0,0,0"),
        "lens": P("num", "50", "focal length, mm (36 mm sensor)"),
        "f": P("num", "0", "f-stop for depth of field; 0 = everything sharp"),
        "focus": P("focus", None, "an anchor or a distance in metres; default the look point"),
        "roll": P("num", "0", "degrees"),
    }, role="cam"),
}


# What a `key` line may change: these move or relight without rebuilding anything (a kit's `live` adds its own).
KEYABLE = {
    "cam": ("at", "look", "lens", "f", "focus", "roll"),
    "light": ("at", "look", "watts", "color"),
    "world": ("strength", "color"),
    "kit": ("at", "rot", "scale"),
}
