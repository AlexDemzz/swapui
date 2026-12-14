"""Outline the swapUI lockup from Cal Sans, with harfbuzz kerning plus our pair tweaks.

Usage: python gen.py <cal-sans.ttf> <outdir>   (needs fonttools, brotli, uharfbuzz)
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

FONT, OUT = sys.argv[1], sys.argv[2]
WORD = "swapUI"
CAP = 700
TRACK = -20                      # font units between every pair
PAIRS = {"sw": 40, "wa": 15, "ap": 5, "pU": 15, "UI": -5}  # clear diagonals, equal straight pairs
GAP = 165                        # visible gap between mark and first glyph ink

# Mark master on a 64 grid: wall 8, outer r 12, inner r 4 (concentric), split at 33.
def mark_path(s, w, r, ri, split):
    return (
        f"M{r} 0H{s - r}A{r} {r} 0 0 1 {s} {r}V{s - r}A{r} {r} 0 0 1 {s - r} {s}"
        f"H{r}A{r} {r} 0 0 1 0 {s - r}V{r}A{r} {r} 0 0 1 {r} 0Z"
        f"M{ri + w} {w}H{split}V{s - w}H{ri + w}A{ri} {ri} 0 0 1 {w} {s - w - ri}"
        f"V{w + ri}A{ri} {ri} 0 0 1 {ri + w} {w}Z"
    )

MARK = mark_path(64, 8, 12, 4, 33)
MARK_SM = mark_path(16, 2, 3, 1, 8)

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

word_x = CAP + GAP - first_lsb
top, bottom = -CAP, 200  # cap height to p descender
# Snap the box to whole pixels at a 16px cap (and any multiple), so <img> sizing keeps the mark on the pixel grid.
unit = CAP / 16
width = math.ceil((word_x + ink_right) / unit) * unit
height = math.ceil((bottom - top) / unit) * unit

word_d = " ".join(paths)
def lockup_svg(mark, grid):
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 {top} {width:g} {height}" fill="currentColor" role="img" aria-label="swapUI">'
        f'<path transform="translate(0 {top}) scale({CAP / grid:g})" fill-rule="evenodd" d="{mark}"/>'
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
