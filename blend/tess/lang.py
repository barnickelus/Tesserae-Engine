"""The .tess scene language: parse it, check it, patch it. No Blender needed.

    # a comment                       (a '#' at the start of a word; '#rrggbb' after '=' is a colour)
    <kind> [<name>] key=value ...     one object, lamp, camera or setting per line

Values carry no spaces: 0.5   1,2,3   0.21x0.31   #e9dfc8   2700K   on   inkwell.mouth
"""
import re
import difflib
from . import color as C
from .spec import CORE, COMMON, BOX_ANCHORS
from .kits import KITS
from .mats import LIB

KINDS = dict(CORE, **KITS)
NAME = re.compile(r"^[A-Za-z_][A-Za-z0-9_-]*$")


class TessError(Exception):
    def __init__(self, msg, line=None):
        super().__init__(msg)
        self.msg, self.line = msg, line

    def __str__(self):
        return f"line {self.line}: {self.msg}" if self.line else self.msg


def typos(a, b):
    """Edits between two words, a swap of neighbours counting as one (optimal string alignment)."""
    d = [[i + j if i * j == 0 else 0 for j in range(len(b) + 1)] for i in range(len(a) + 1)]
    for i in range(1, len(a) + 1):
        for j in range(1, len(b) + 1):
            d[i][j] = min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] != b[j - 1]))
            if i > 1 and j > 1 and a[i - 1] == b[j - 2] and a[i - 2] == b[j - 1]:
                d[i][j] = min(d[i][j], d[i - 2][j - 2] + 1)
    return d[-1][-1]


def near(word, options):
    """' (did you mean X?)' for the closest option, or ''."""
    options = list(options)
    if not options:
        return ""
    best = min(options, key=lambda o: (typos(word, o), -difflib.SequenceMatcher(None, word, o).ratio()))
    ok = typos(word, best) <= max(1, len(word) // 3) or difflib.SequenceMatcher(None, word, best).ratio() >= 0.75
    return f" (did you mean {best}?)" if ok else ""


def params_of(kind):
    k = KINDS[kind]
    return dict(COMMON, **k.params) if k.role == "kit" else k.params


# ---------------------------------------------------------------- values

def _nums(s, n=None):
    xs = [float(x) for x in s.split(",")]
    if n and len(xs) not in n:
        raise ValueError
    return xs


def _ref(s):
    if not NAME.match(s.split(".")[0]):
        raise ValueError
    name, _, anchor = s.partition(".")
    return {"ref": name, "anchor": anchor or "center"}


class Bad(ValueError):
    pass


def value(t, s):
    """Parse one value of type t; raise ValueError with a short reason."""
    try:
        if t == "num": return float(s)
        if t == "int": return int(s)
        if t == "bool":
            if s in ("on", "yes", "true", "1"): return True
            if s in ("off", "no", "false", "0"): return False
            raise ValueError
        if t == "size": return [float(x) for x in s.split("x")]
        if t == "color": return C.parse(s)
        if t == "angle":
            xs = _nums(s, (1, 3))
            return [0.0, 0.0, xs[0]] if len(xs) == 1 else xs
        if t in ("str", "mat"):
            if not NAME.match(s): raise ValueError
            return s
        if t == "ref": return _ref(s)
        if t in ("at", "point", "focus"):
            if re.match(r"^[-+.\d]", s):
                xs = _nums(s, (1,) if t == "focus" else (2, 3) if t == "at" else (3,))
                return xs[0] if t == "focus" else xs
            return _ref(s)
        if t.startswith("enum:"):
            opts = t[5:].split("|")
            if s not in opts: raise Bad("one of " + "|".join(opts) + near(s, opts))
            return s
    except Bad:
        raise
    except ValueError:
        raise Bad(EXPECT.get(t.split(":")[0], t))
    raise ValueError("unknown type " + t)


EXPECT = {"num": "a number", "int": "a whole number", "bool": "on or off", "size": "WxH or WxDxH",
          "color": "#rrggbb or a temperature like 2700K", "angle": "degrees: z, or x,y,z",
          "str": "a word", "mat": "a material name", "ref": "a name or name.anchor",
          "at": "x,y or x,y,z or name.anchor", "point": "x,y,z or name.anchor", "focus": "metres or name.anchor"}


# ---------------------------------------------------------------- lines

class Line:
    def __init__(self, no, kind, name, raw, text):
        self.no, self.kind, self.name, self.raw, self.text = no, kind, name, raw, text
        self.v = {}

    def json(self):
        return {"line": self.no, "kind": self.kind, "name": self.name, "v": self.v}


def split_comment(s):
    m = re.search(r"(^|\s)#", s)
    return (s[:m.start()], s[m.start():]) if m else (s, "")


def parse(text):
    """Text -> (lines, errors). Every error is one short string; nothing stops at the first."""
    lines, errs, names, counts = [], [], {}, {}
    for no, full in enumerate(text.splitlines(), 1):
        body, _ = split_comment(full)
        toks = body.split()
        if not toks:
            continue
        kind = toks[0]
        if kind not in KINDS:
            errs.append(f"line {no}: unknown kind '{kind}'{near(kind, KINDS)}"); continue
        K = KINDS[kind]
        if len(toks) > 1 and "=" not in toks[1]:
            name, rest = toks[1], toks[2:]
            if not NAME.match(name):
                errs.append(f"line {no}: '{name}' is not a name (letters, digits, _ and -)"); continue
        else:
            counts[kind] = counts.get(kind, 0) + 1
            name, rest = (kind if counts[kind] == 1 or K.singleton else f"{kind}{counts[kind]}"), toks[1:]
        if name in names:
            errs.append(f"line {no}: '{name}' is already line {names[name]}; give this one its own name"); continue
        names[name] = no
        ln = Line(no, kind, name, {}, full)
        ps = params_of(kind)
        for tok in rest:
            k, eq, s = tok.partition("=")
            if not eq or not s:
                errs.append(f"line {no}: '{tok}' should be key=value"); continue
            if k not in ps:
                errs.append(f"line {no}: {kind} has no '{k}'" + (near(k, ps) or f"; it takes {', '.join(K.params)}"
                                                                   + (" and the common ones" if K.role == "kit" else ""))); continue
            try:
                ln.v[k] = value(ps[k].type, s); ln.raw[k] = s
            except ValueError as e:
                errs.append(f"line {no}: {k}={s}: expected {e}")
        lines.append(ln)
    for kind, K in KINDS.items():
        if K.singleton and sum(1 for l in lines if l.kind == kind) > 1:
            errs.append(f"only one '{kind}' line, please")
    return lines, errs


def defaults(lines):
    """Fill every line's missing parameters with their defaults."""
    for ln in lines:
        for k, p in params_of(ln.kind).items():
            if k not in ln.v:
                ln.v[k] = value(p.type, p.default) if p.default is not None else None


def anchors_of(ln):
    K = KINDS[ln.kind]
    return set(BOX_ANCHORS) | set(K.anchors) if K.role == "kit" else {"center"}


def check(lines):
    """Cross-line checks: names referred to exist and come first, anchors exist, materials exist."""
    errs, by = [], {l.name: l for l in lines}
    mats = set(LIB) | {l.name for l in lines if l.kind == "mat"}
    order = {l.name: i for i, l in enumerate(lines)}
    for ln in lines:
        ps = params_of(ln.kind)
        for k, val in ln.v.items():
            t = ps[k].type
            if isinstance(val, dict) and "ref" in val:
                r = val["ref"]
                if r not in by:
                    errs.append(f"line {ln.no}: {k}={ln.raw.get(k, r)}: no object '{r}'{near(r, by)}"); continue
                tgt = by[r]
                if KINDS[tgt.kind].role not in ("kit",):
                    errs.append(f"line {ln.no}: {k}: '{r}' is a {tgt.kind}, not an object"); continue
                if val["anchor"] not in anchors_of(tgt):
                    a = val["anchor"]; errs.append(f"line {ln.no}: {k}: {tgt.kind} '{r}' has no anchor '{a}'{near(a, anchors_of(tgt))}; it has {', '.join(sorted(anchors_of(tgt)))}")
                if ln.kind in KITS and k in ("at", "on") and order[r] > order[ln.name]:
                    errs.append(f"line {ln.no}: {k}={r}: put '{r}' above this line")
            if t == "mat" and val not in mats:
                errs.append(f"line {ln.no}: {k}={val}: no material '{val}'{near(val, mats)}")
        if ln.kind == "pass" and ("only" in ln.v) == ("without" in ln.v) and ("only" in ln.v):
            errs.append(f"line {ln.no}: a pass takes only= or without=, not both")
    if lines and not any(l.kind == "cam" for l in lines):
        errs.append("no camera: add a line such as  cam at=0,-1,0.4 look=0,0,0.1 lens=50")
    return errs


def load(text):
    """Parse, check and fill defaults. Raises TessError listing every problem, one per line."""
    lines, errs = parse(text)
    errs += check(lines)
    if errs:
        raise TessError("\n".join(errs))
    defaults(lines)
    return lines


# ---------------------------------------------------------------- patches:  name.key=value  name.key+=value  name.key-=value

PATCH = re.compile(r"^([A-Za-z_][A-Za-z0-9_-]*)\.([a-z_0-9]+)(\+=|-=|=)(\S+)$")


def fmt(x):
    s = f"{x:.4f}".rstrip("0").rstrip(".")
    return "0" if s in ("-0", "") else s


def _shift(t, old, d, sign):
    """old + sign*d for numbers, vectors and sizes, written back in the same form."""
    if t in ("num", "int", "focus"):
        r = float(old) + sign * float(d)
        return str(int(r)) if t == "int" else fmt(r)
    sep = "x" if t == "size" else ","
    a, b = old.split(sep), d.split(sep)
    if t == "angle" and len(a) == 1 and len(b) == 1:
        return fmt(float(a[0]) + sign * float(b[0]))
    if len(a) != len(b):
        raise ValueError(f"can't add {d} to {old}")
    return sep.join(fmt(float(p) + sign * float(q)) for p, q in zip(a, b))


def patch(text, edits):
    """Apply edits like 'cam.lens=50', 'stick.watts+=2', 'page.rot-=3'. Returns (new text, notes).
    `name.key=-` removes a key (back to its default). Raises TessError with every bad edit."""
    lines, errs = parse(text)
    if errs:
        raise TessError("the scene has errors; fix them first:\n" + "\n".join(errs))
    by = {l.name: l for l in lines}
    rows = text.split("\n")
    notes, bad = [], []
    for e in edits:
        m = PATCH.match(e)
        if not m:
            bad.append(f"'{e}': write name.key=value (or += / -=)"); continue
        name, k, op, s = m.groups()
        if name not in by:
            bad.append(f"'{e}': no object '{name}'{near(name, by)}"); continue
        ln = by[name]; ps = params_of(ln.kind)
        if k not in ps:
            bad.append(f"'{e}': {ln.kind} has no '{k}'{near(k, ps)}"); continue
        t = ps[k].type
        old = ln.raw.get(k, ps[k].default)
        try:
            if s == "-" and op == "=":
                new = None
            elif op == "=":
                new = s
            else:
                if old is None:
                    raise ValueError(f"{k} has no value to add to")
                new = _shift(t.split(":")[0], old, s, 1 if op == "+=" else -1)
            if new is not None:
                value(t, new)
        except ValueError as ex:
            bad.append(f"'{e}': expected {ex}"); continue
        body, comment = split_comment(rows[ln.no - 1])
        toks = body.split()
        keyed = [i for i, tk in enumerate(toks) if tk.startswith(k + "=")]
        if new is None:
            toks = [tk for i, tk in enumerate(toks) if i not in keyed]
            ln.raw.pop(k, None)
        elif keyed:
            toks[keyed[0]] = f"{k}={new}"; ln.raw[k] = new
        else:
            toks.append(f"{k}={new}"); ln.raw[k] = new
        rows[ln.no - 1] = " ".join(toks) + (("  " + comment.strip()) if comment.strip() else "")
        notes.append(f"{name}.{k} {old if old is not None else '-'} -> {new if new is not None else 'default'}")
    if bad:
        raise TessError("\n".join(bad))
    out = "\n".join(rows)
    load(out)                                   # the patched scene must still check
    return out, notes


# ---------------------------------------------------------------- info

def info(what=None):
    if what in (None, "kits", "all"):
        out = ["kits (every kit also takes: " + " ".join(COMMON) + "):"]
        for k in KITS.values():
            out.append(f"  {k.name} " + " ".join(f"{n}={p.default}" if p.default is not None else n for n, p in k.params.items())
                       + (f"  anchors: {','.join(k.anchors)}" if k.anchors else "") + f"  | {k.doc}")
        out.append("lines: " + "; ".join(f"{k.name} " + " ".join(f"{n}={p.default}" if p.default is not None else n for n, p in k.params.items()) for k in CORE.values()))
        out.append("mats: " + " ".join(LIB))
        out.append("anchors every object has: " + ",".join(BOX_ANCHORS))
        return "\n".join(out)
    if what == "mats":
        return "\n".join(f"{n} " + " ".join(f"{k}={v}" for k, v in m.items() if k not in ("doc", "fn")) + (f"  | {m['doc']}" if "doc" in m else "") for n, m in LIB.items())
    if what in KINDS:
        K = KINDS[what]
        ps = params_of(what)
        out = [f"{what}: {K.doc}"] + [f"  {n}={p.default if p.default is not None else ''}  ({p.type}) {p.doc}".rstrip() for n, p in ps.items()]
        if K.role == "kit":
            out.append("  anchors: " + ",".join(sorted(set(K.anchors) | set(BOX_ANCHORS))))
        return "\n".join(out)
    raise TessError(f"nothing called '{what}'{near(what, list(KINDS) + ['mats', 'kits'])}")
