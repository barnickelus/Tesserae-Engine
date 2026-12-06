"""Kits: parametric objects a scene line can name. Each builds itself around its own origin (its `at`),
from the builder's few verbs (box, cyl, grid, light...), and returns its anchors in that same local space.
The parameter lists here are what `tess info` prints and what `tess check` checks, without Blender."""
import math
from .spec import P, Kind

KITS = {}


def kit(name, doc, anchors=(), **params):
    def reg(fn):
        KITS[name] = Kind(name, doc, params, anchors, build=fn)
        return fn
    return reg


# ---------------------------------------------------------------- general shapes

@kit("box", "a box standing on its base; bevel rounds its edges",
     size=P("size", "0.1x0.1x0.1", "W x D x H"), bevel=P("num", "0"))
def box(b, v):
    w, d, h = v["size"]
    b.box("box", (w, d, h), (0, 0, h / 2), b.main_mat("white"), bevel=v["bevel"])
    return {}


@kit("cyl", "a cylinder (or a cone, with r2) standing on its base",
     r=P("num", "0.05"), h=P("num", "0.1"), r2=P("num", None, "top radius, for a cone"), bevel=P("num", "0"), verts=P("int", "48"))
def cyl(b, v):
    b.cyl("cyl", v["r"], v["h"], (0, 0, v["h"] / 2), b.main_mat("white"), verts=v["verts"], bevel=v["bevel"], r2=v["r2"])
    return {}


@kit("sphere", "a ball resting on the surface", r=P("num", "0.05"))
def sphere(b, v):
    o = b.uvsphere("sphere", v["r"], 96, 48, (0, 0, v["r"]))
    b.add(o, b.main_mat("white"), smooth=True)
    return {}


# ---------------------------------------------------------------- a room

@kit("window", "a small leaded window: glass glowing with the sky, lead bars, a sill. `at` is the glass's centre",
     anchors=("sill",),
     size=P("size", "0.44x0.62", "the glass, W x H"), bars=P("size", "3x4", "panes across x down"),
     glow=P("color", "#5FA8D3", "the sky in the glass"), glow_k=P("num", "0.55", "how bright the sky is"),
     glass=P("color", "#0a0f18"), sill=P("mat", "darkwood"))
def window(b, v):
    w, h = v["size"][:2]; nx, ny = int(v["bars"][0]), int(v["bars"][1])
    glass = b.mat({"base": v["glass"], "emit": v["glow"], "emit_k": v["glow_k"], "rough": 0.6}, "dusk")
    lead = b.main_mat("lead")
    b.box("pane", (w, 0.01, h), (0, 0, 0), glass)
    for k in range(nx + 1):
        b.box("mullionV", (0.012, 0.02, h + 0.02), (-w / 2 + w * k / nx, -0.01, 0), lead)
    for k in range(ny + 1):
        b.box("mullionH", (w + 0.02, 0.02, 0.012), (0, -0.01, -h / 2 + h * k / ny), lead)
    b.box("sill", (w + 0.12, 0.1, 0.03), (0, -0.04, -h / 2 - 0.025), b.mat(v["sill"]))
    return {"sill": (0, -0.04, -h / 2 - 0.01)}


# ---------------------------------------------------------------- a writing desk

@kit("page", "one blank sheet of laid paper lying flat, its corner lifted",
     size=P("size", "0.21x0.31"), curl=P("num", "0.045", "how far the corner lifts"),
     ripple=P("num", "0.0012", "the paper's waviness"), lift=P("num", "0.0016", "air under it"))
def page(b, v):
    W, H = v["size"][:2]
    o = b.grid("page", 24, 32)
    for p in o.data.vertices:
        x, y = p.co.x * 2, p.co.y * 2
        p.co.x *= W; p.co.y *= H
        p.co.z = v["curl"] * max(0, x - 0.5) ** 2 * max(0, y + 0.2) + v["ripple"] * math.sin(x * 2.1 + 0.4) * math.cos(y * 1.7)
    o.location = (0, 0, v["lift"])
    b.add(o, b.main_mat("paper"), smooth=True)
    return {"top": (0, 0, v["lift"])}


@kit("inkwell", "a dark glass inkwell with a pewter collar, ink inside", anchors=("mouth",),
     r=P("num", "0.034"), h=P("num", "0.045"), collar=P("mat", "pewter"))
def inkwell(b, v):
    r, h = v["r"], v["h"]; k = r / 0.034
    b.cyl("inkwell", r, h, (0, 0, h / 2), b.main_mat("inkglass"), bevel=0.004)
    b.cyl("collar", 0.022 * k, 0.012, (0, 0, h + 0.005), b.mat(v["collar"]), bevel=0.002)
    b.cyl("ink", 0.017 * k, 0.002, (0, 0, h + 0.011), b.mat("ink"))
    return {"mouth": (0, 0, h + 0.005), "top": (0, 0, h + 0.011)}


@kit("quill", "a quill pen: a tapered shaft and a long vane whose barbs have parted in places. "
     "Its origin is where it rests (put it at an inkwell's mouth); `rot` leans it",
     anchors=("base", "neck", "tip"),
     len=P("num", "0.30"), vane=P("mat", "feather"))
def quill(b, v):
    L = v["len"]; k = L / 0.30
    b.cyl("quillShaft", 0.0022, L, (0, 0, L / 2), b.main_mat("quill"), verts=12, r2=0.0009)
    o = b.grid("quillVane", 10, 160)
    splits = ((0.31, 1), (0.52, -1), (0.66, 1), (0.83, -1))     # (how far along, which side): where the barbs have parted
    for p in o.data.vertices:
        u, t = p.co.x * 2, p.co.y + 0.5                       # u -1..1 across, t 0..1 along
        wdt = 0.022 * max(0.0, math.sin(math.pi * min(1, t * 1.04))) ** 0.55 * (1.0 if u > 0 else 0.55)
        for st, side in splits:
            if u * side > 0:
                wdt *= 1 - 0.55 * max(0.0, 1 - abs(t - st - 0.02 * abs(u)) / 0.012) * abs(u)
        p.co.x = u * wdt; p.co.z = (t - 0.5) * 0.23 * k + 0.35 * abs(u) * wdt; p.co.y = 0.006 * (abs(u) ** 1.6) - 0.004 * math.sin(t * 3.0)
    o.location = (0, 0, 0.195 * k)
    b.add(o, b.mat(v["vane"]), smooth=True)
    o.modifiers.new("solid", "SOLIDIFY").thickness = 0.0006
    return {"base": (0, 0, 0), "neck": (0, 0, 0.07 * k), "tip": (0, 0, L)}


@kit("chamberstick", "a candle in a brass chamberstick, lit: a flame and its light (put it in a light group)",
     anchors=("flame",),
     candle=P("num", "0.15", "the candle's height"), watts=P("num", "7", "the flame's light"),
     light=P("color", None, "the light's colour (default a warm 1, .56, .22)"),
     flame=P("num", "2100", "the flame's colour temperature, K"), wax=P("mat", "wax"))
def chamberstick(b, v):
    CH = v["candle"]
    brass = b.main_mat("brass")
    b.cyl("dish", 0.075, 0.008, (0, 0, 0.004), brass, bevel=0.003)
    b.cyl("dishRim", 0.078, 0.012, (0, 0, 0.012), brass, bevel=0.003).modifiers.new("s", "SOLIDIFY").thickness = 0.002
    b.cyl("socket", 0.016, 0.03, (0, 0, 0.023), brass, bevel=0.002)
    b.add(b.torus("handle", 0.018, 0.0035, (0.088, 0, 0.016), (math.radians(90), 0, 0)), brass, smooth=True)
    b.cyl("candle", 0.0115, CH, (0, 0, 0.035 + CH / 2), b.mat(v["wax"]), bevel=0.002)
    b.cyl("wick", 0.0008, 0.012, (0, 0, 0.035 + CH + 0.005), b.mat("wick"), verts=8)
    f = b.uvsphere("flame", 0.0065, 24, 16, (0, 0, 0.035 + CH + 0.02))
    for p in f.data.vertices:
        t = max(0.0, min(1.0, (p.co.z / 0.0065 + 1) / 2)); s = 1 - 0.75 * t ** 1.5
        p.co.x *= s; p.co.y *= s; p.co.z = (t ** 0.9) * 0.034 - 0.006
    b.add(f, b.mat({"fn": "flame", "kelvin": v["flame"], "emit_k": 60}, "flame"), smooth=True)
    b.light("candleLight", "POINT", (0, 0, 0.035 + CH + 0.03), v["watts"], v["light"] or (1.0, 0.56, 0.22), soft=0.012)
    return {"flame": (0, 0, 0.035 + CH + 0.03), "top": (0, 0, 0.035 + CH)}


def _candle_watts(inst, w):
    for o in inst["lights"]:
        o.data.energy = w


KITS["chamberstick"].live = {"watts": _candle_watts}                     # a flicker: `key stick.watts 1=7 9=6.2 ...`


@kit("book", "a closed book lying flat, no title: a cover and its block of pages",
     size=P("size", "0.17x0.24x0.045", "W x D x H"), pages=P("mat", "pageblock"))
def book(b, v):
    w, d, h = v["size"]
    b.box("cover", (w, d, h), (0, 0, h / 2), b.main_mat("calf"), bevel=0.003)
    b.box("block", (w - 0.008, d - 0.012, h - 0.012), (0.006, 0, h / 2), b.mat(v["pages"]))
    return {"top": (0, 0, h)}
