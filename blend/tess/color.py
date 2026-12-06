"""Colours as the scene writes them (#rrggbb, or a temperature such as 2700K) to linear Rec.709 RGB."""


def srgb(hexs):
    h = hexs.lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]


def kelvin(t):
    """A black body's colour at t kelvin (1667..25000), as linear RGB with its largest channel 1.
    The Planckian locus in CIE xy by Kim et al.'s cubic splines, then XYZ to linear Rec.709."""
    t = max(1667.0, min(25000.0, float(t)))
    if t <= 4000:
        x = -0.2661239e9 / t ** 3 - 0.2343589e6 / t ** 2 + 0.8776956e3 / t + 0.179910
    else:
        x = -3.0258469e9 / t ** 3 + 2.1070379e6 / t ** 2 + 0.2226347e3 / t + 0.240390
    if t <= 2222:
        y = -1.1063814 * x ** 3 - 1.34811020 * x ** 2 + 2.18555832 * x - 0.20219683
    elif t <= 4000:
        y = -0.9549476 * x ** 3 - 1.37418593 * x ** 2 + 2.09137015 * x - 0.16748867
    else:
        y = 3.0817580 * x ** 3 - 5.87338670 * x ** 2 + 3.75112997 * x - 0.37001483
    X, Y, Z = x / y, 1.0, (1 - x - y) / y
    rgb = [3.2404542 * X - 1.5371385 * Y - 0.4985314 * Z,
           -0.9692660 * X + 1.8760108 * Y + 0.0415560 * Z,
           0.0556434 * X - 0.2040259 * Y + 1.0572252 * Z]
    rgb = [max(0.0, v) for v in rgb]
    m = max(rgb)
    return [v / m for v in rgb]


def parse(s):
    """'#e9dfc8' or '1850K' -> linear RGB; raises ValueError."""
    if s.startswith("#") and len(s) in (4, 7):
        int(s[1:], 16)
        return srgb(s)
    if s[-1:] in "kK" and s[:-1].replace(".", "", 1).isdigit():
        return kelvin(float(s[:-1]))
    raise ValueError(s)
