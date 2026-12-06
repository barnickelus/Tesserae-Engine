"""Keys over time: the in-between values, the same for Cycles and three.js. No Blender needed.

A track is [(frame, value), ...] sorted by frame; a value is a number or a list of numbers.
Before the first key and after the last, the value holds.
"""


def _ease(t, kind):
    if kind == "linear": return t
    if kind == "in": return t * t * t
    if kind == "out": return 1 - (1 - t) ** 3
    if kind == "step": return 0.0
    return t * t * (3 - 2 * t) if kind == "inout" else t     # inout: eases off one key and onto the next


def _mix(a, b, t):
    if isinstance(a, (list, tuple)):
        return [x + (y - x) * t for x, y in zip(a, b)]
    return a + (b - a) * t


def _cr(p0, p1, p2, p3, t):
    """Catmull-Rom between p1 and p2."""
    if isinstance(p1, (list, tuple)):
        return [_cr(a, b, c, d, t) for a, b, c, d in zip(p0, p1, p2, p3)]
    t2, t3 = t * t, t * t * t
    return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (3 * p1 - p0 - 3 * p2 + p3) * t3)


def sample(track, f, ease="inout"):
    """The value at frame f (frames may be fractional)."""
    if f <= track[0][0]: return track[0][1]
    if f >= track[-1][0]: return track[-1][1]
    i = max(j for j in range(len(track) - 1) if track[j][0] <= f)
    (f0, a), (f1, b) = track[i], track[i + 1]
    t = (f - f0) / (f1 - f0)
    if ease == "smooth":
        p0 = track[i - 1][1] if i > 0 else a
        p3 = track[i + 2][1] if i + 2 < len(track) else b
        return _cr(p0, a, b, p3, t)
    return _mix(a, b, _ease(t, ease))


def span(keys):
    """(first, last) frame over every key line, or None when nothing is keyed."""
    fs = [f for k in keys for f, _ in k["v"]["keys"]]
    return (min(fs), max(fs)) if fs else None
