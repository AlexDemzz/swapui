"""The swapUI mark: an isometric box drawn in line, with its right face filled.

Drawn on a 16 grid so the three vertical edges land on half pixels: a 1px wall stays sharp at 16, 32 and 48px.
Built with skia-pathops and flattened into one fill path, so it needs no stroke, clip or mask to render.
"""
import math

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from pathops import LineCap, LineJoin, Path, PathOp, op

GRID = 16
WALL = 1
FILLET = 1        # centerline corner radius: outside corners read 1.5, inside corners 0.5
SOFTEN = 0.5      # rounds the inside corners where the inner edges meet, to match the 0.5 above
SQRT3 = math.sqrt(3)
ARC_MID = 2 / SQRT3 - 1  # a 120° corner's fillet midpoint sits this many radii inside the vertex


def _unit(a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    n = math.hypot(dx, dy)
    return dx / n, dy / n


def _toward(a, b, d):
    ux, uy = _unit(a, b)
    return a[0] + ux * d, a[1] + uy * d


def _copy(path):
    out = Path()
    path.draw(out.getPen())
    return out


def _ring(path, width):
    ring = _copy(path)
    ring.stroke(width, LineCap.ROUND_CAP, LineJoin.ROUND_JOIN, 4)
    ring.convertConicsToQuads()
    return ring


def _close_inside_corners(ink, r):
    grown = op(ink, _ring(ink, 2 * r), PathOp.UNION)
    return op(grown, _ring(grown, 2 * r), PathOp.DIFFERENCE)


def _rounded_hexagon(points, r):
    # Every corner of an isometric box's outline turns 60°, so one tangent length and handle fit all six.
    tangent = r / SQRT3
    handle = 4 / 3 * math.tan(math.radians(15)) * r
    n = len(points)
    corners = []
    for i, v in enumerate(points):
        a = _toward(v, points[i - 1], tangent)
        b = _toward(v, points[(i + 1) % n], tangent)
        corners.append((a, _toward(a, v, handle), _toward(b, v, handle), b))
    path = Path()
    path.moveTo(*corners[0][3])
    for a, c1, c2, b in corners[1:] + corners[:1]:
        path.lineTo(*a)
        path.cubicTo(*c1, *c2, *b)
    path.close()
    return path


def box_mark(left_width, right_width, height):
    """Mark ink on the 16 grid, centered.

    `left_width` and `right_width` are the horizontal spans of the two side faces and `height` the
    vertical edge. Whole spans whose sum is odd put all three vertical edges on half pixels.
    """
    left_rise, right_rise = left_width / SQRT3, right_width / SQRT3
    fit = GRID - WALL + 2 * ARC_MID * FILLET
    top = (GRID - fit) / 2 + (fit - (left_rise + right_rise + height)) / 2
    left = (GRID - left_width - right_width) / 2
    cx = left + left_width
    right = cx + right_width
    t = (left + right_width, top)
    ur, ul = (right, top + left_rise), (left, top + right_rise)
    front = (cx, top + left_rise + right_rise)
    lr, ll = (right, ur[1] + height), (left, ul[1] + height)
    b = (cx, front[1] + height)

    outline = _rounded_hexagon([t, ur, lr, b, ll, ul], FILLET)
    ink = _ring(outline, WALL)

    # Inner edges are the corner bisectors, so they meet each rounded corner at its midpoint.
    inner = Path()
    for v in (ul, ur, b):
        inner.moveTo(*front)
        inner.lineTo(*_toward(v, front, ARC_MID * FILLET))
    inner.stroke(WALL, LineCap.ROUND_CAP, LineJoin.ROUND_JOIN, 4)
    inner.convertConicsToQuads()
    ink = op(ink, inner, PathOp.UNION)

    face = Path()
    face.moveTo(*ur)
    for p in (lr, b, front):
        face.lineTo(*p)
    face.close()
    ink = op(ink, op(face, outline, PathOp.INTERSECTION), PathOp.UNION)

    return _close_inside_corners(ink, SOFTEN)


def to_svg_d(ink, scale=1):
    pen = SVGPathPen(None, ntos=lambda v: f"{round(v, 3):g}")
    ink.draw(TransformPen(pen, (scale, 0, 0, scale, 0, 0)))
    return pen.getCommands()


def ink_x_bounds(ink):
    x0, _, x1, _ = ink.bounds
    return x0, x1
