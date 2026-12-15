"""Outline the swapUI lockup from Cal Sans, with harfbuzz kerning plus our pair tweaks.

Usage: python gen.py <cal-sans.ttf> <outdir>   (needs fonttools, brotli, uharfbuzz, skia-pathops)
Cal Sans comes from the @fontsource/cal-sans package (OFL); convert its woff2 to ttf with fontTools.
Pixel-sharp heights: lockups at multiples of 21px, marks at 16/24/32px.
"""
import math
import os
import sys

import uharfbuzz as hb
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

from mark import SQRT3, box_mark, ink_x_bounds, to_svg_d

FONT, OUT = sys.argv[1], sys.argv[2]
WORD = "swapUI"
CAP = 700
TRACK = -20                      # font units between every pair
PAIRS = {"sw": 40, "wa": 15, "ap": 5, "pU": 15, "UI": -5}  # clear diagonals, equal straight pairs
GAP = 165                        # visible gap between mark and first glyph ink

# The cube is drawn once on the 16 grid; the 64-grid master is the same ink scaled up.
CUBE = box_mark(6.5, 6.5, 13 / SQRT3)
MARK = to_svg_d(CUBE, 4)
MARK_SM = to_svg_d(CUBE)
MARK_LEFT, MARK_RIGHT = ink_x_bounds(CUBE)

font_file = FONT
f = TTFont(font_file)
gs = f.getGlyphSet()
order = f.getGlyphOrder()
face = hb.Face(open(font_file, "rb").read())
buf = hb.Buffer()
buf.add_str(WORD)
buf.guess_segment_properties()
hb.shape(hb.Font(face), buf, {"kern": True})

first_lsb = None
x = 0
paths = []
glyphs = list(zip(buf.glyph_infos, buf.glyph_positions))
for idx, (info, pos) in enumerate(glyphs):
    name = order[info.codepoint]
    bp = BoundsPen(gs)
    gs[name].draw(bp)
    if first_lsb is None:
        first_lsb = bp.bounds[0]
    ink_right = x + bp.bounds[2]
    pen = SVGPathPen(gs)
    gs[name].draw(TransformPen(pen, (1, 0, 0, -1, x, 0)))
    paths.append(pen.getCommands())
    x += pos.x_advance
    if idx < len(glyphs) - 1:
        pair = WORD[idx] + WORD[idx + 1]
        x += TRACK + PAIRS.get(pair, 0)

top, bottom = -CAP, 200  # cap height to p descender
# Snap the box to whole pixels at a 16px cap (and any multiple), so <img> sizing keeps the mark on the pixel grid.
unit = CAP / 16
# The cube's ink starts one grid unit in; shift it to the lockup's edge by that whole unit so it stays on the grid.
mark_x = -MARK_LEFT * unit
word_x = (MARK_RIGHT - MARK_LEFT) * unit + GAP - first_lsb
width = math.ceil((word_x + ink_right) / unit) * unit
height = math.ceil((bottom - top) / unit) * unit

word_d = " ".join(paths)
def lockup_svg(mark, grid):
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 {top} {width:g} {height}" fill="currentColor" role="img" aria-label="swapUI">'
        f'<path transform="translate({mark_x:g} {top}) scale({CAP / grid:g})" fill-rule="evenodd" d="{mark}"/>'
        f'<path transform="translate({word_x:g} 0)" d="{word_d}"/></svg>\n'
    )

# Above a 32px cap height use the 64-grid lockup; at or below, the 16-grid one (render cap at 16px multiples).
lockup = lockup_svg(MARK, 64)
lockup_sm = lockup_svg(MARK_SM, 16)
mark_svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="currentColor"><path fill-rule="evenodd" d="{MARK}"/></svg>\n'
mark_sm_svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor"><path fill-rule="evenodd" d="{MARK_SM}"/></svg>\n'
favicon = (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">'
    "<style>path{fill:#0a0a0a}@media (prefers-color-scheme:dark){path{fill:#fafafa}}</style>"
    f'<path fill-rule="evenodd" d="{MARK_SM}"/></svg>\n'
)

os.makedirs(OUT, exist_ok=True)
for name, body in {
    "swapui-lockup.svg": lockup,
    "swapui-lockup-sm.svg": lockup_sm,
    "swapui-mark.svg": mark_svg,
    "swapui-mark-sm.svg": mark_sm_svg,
    "favicon.svg": favicon,
}.items():
    open(os.path.join(OUT, name), "w").write(body)
print(f"lockup viewBox 0 {top} {width:g} {height}; ratio {width / height:.3f}; word_x {word_x}")
