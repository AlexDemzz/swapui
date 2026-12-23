// Finds what a listing changed in a scene (a pixel diff against stock, counted in cells so
// anti-aliasing noise doesn't count) and frames it as a 16:10 cover.
import { writeFileSync } from "node:fs";

import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";

export const RATIO = 16 / 10;
export const WIDTH = 1280;
export const HEIGHT = 800;
// Captured at 2x so a small change still makes a sharp cover once cropped.
export const SCALE = 2;
export const CELL = 16 * SCALE;
export const MIN_CROP_WIDTH = 480 * SCALE;
// A demo script's focus is framed closer: it says what to look at.
const FOCUS_CROP_WIDTH = 320 * SCALE;
const CELL_SHARE = 0.08;
const PAD = 24 * SCALE;
// A change across most of the page keeps the whole frame rather than a near-full crop.
const FULL_FRAME_SHARE = 0.85;
// A tall, narrow change (a restyled sidebar) grown to 16:10 would be the whole page and read as a
// theme, so its crop stops at this share of the page height and shows the change's top.
const TALL_CROP_SHARE = 0.6;

// A change across most of the page's width (sidebar and main column) is framed whole. Decided on
// the change itself: a crop grown to 16:10 around a tall change can reach full width too.
const spansPage = (box, image) =>
  box.right - box.left >= image.width * FULL_FRAME_SHARE;

const SAMPLE_STEP = 7;

// The colour most of the page is painted in: the background a theme recolours, which a pixel
// diff can miss when it moves from one dark tone to another.
export const dominantColor = (image) => {
  const counts = new Map();
  for (let at = 0; at < image.data.length; at += 4 * SAMPLE_STEP) {
    const rgb = image.data.readUIntBE(at, 3);
    counts.set(rgb, (counts.get(rgb) ?? 0) + 1);
  }
  let best = 0;
  let color = 0;
  for (const [rgb, count] of counts) {
    if (count > best) {
      best = count;
      color = rgb;
    }
  }
  return color;
};

const toPixels = (rect, image) => ({
  left: Math.max(0, Math.floor(rect.left * SCALE)),
  top: Math.max(0, Math.floor(rect.top * SCALE)),
  right: Math.min(image.width, Math.ceil(rect.right * SCALE)),
  bottom: Math.min(image.height, Math.ceil(rect.bottom * SCALE)),
});

export const intersects = (a, b) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

const cellIgnored = (x, y, ignore) =>
  ignore.some((rect) =>
    intersects(rect, { left: x, top: y, right: x + CELL, bottom: y + CELL })
  );

// `ignore` holds pixel rects whose cells never count as changed.
export const changeBox = (before, after, ignore = []) => {
  const { width, height } = after;
  const diff = new PNG({ width, height });
  pixelmatch(before.data, after.data, diff.data, width, height, {
    threshold: 0.1,
    diffMask: true,
  });
  let box = null;
  let cells = 0;
  for (let y = 0; y < height; y += CELL) {
    for (let x = 0; x < width; x += CELL) {
      if (cellIgnored(x, y, ignore)) {
        continue;
      }
      let changed = 0;
      let total = 0;
      for (let yy = y; yy < Math.min(y + CELL, height); yy += 1) {
        for (let xx = x; xx < Math.min(x + CELL, width); xx += 1) {
          total += 1;
          if (diff.data[(yy * width + xx) * 4 + 3] > 0) {
            changed += 1;
          }
        }
      }
      if (changed / total >= CELL_SHARE) {
        cells += 1;
        box ??= { left: x, top: y, right: x + CELL, bottom: y + CELL };
        box.left = Math.min(box.left, x);
        box.top = Math.min(box.top, y);
        box.right = Math.max(box.right, x + CELL);
        box.bottom = Math.max(box.bottom, y + CELL);
      }
    }
  }
  return {
    box,
    share: cells / (Math.ceil(width / CELL) * Math.ceil(height / CELL)),
  };
};

export const union = (first, rects) => {
  const merged = { ...first };
  for (const rect of rects) {
    merged.left = Math.min(merged.left, rect.left);
    merged.top = Math.min(merged.top, rect.top);
    merged.right = Math.max(merged.right, rect.right);
    merged.bottom = Math.max(merged.bottom, rect.bottom);
  }
  return merged;
};

// Below this share of differing pixels, two popover crops show the same popover.
const SAME_POPOVER_SHARE = 0.03;

const pixelsOf = (image, rect) => {
  const width = rect.right - rect.left;
  const height = rect.bottom - rect.top;
  const out = new PNG({ width, height });
  PNG.bitblt(image, out, rect.left, rect.top, width, height, 0, 0);
  return out;
};

// A popover anchored to something the listing moved opens elsewhere with the same content. Its
// old and new places then differ by a whole popover, which would make that scene the cover
// instead of the change that moved it, so both places are left out of the diff.
export const movedPopovers = (before, beforeLayout, after, afterLayout) => {
  const [stockRect] = beforeLayout.overlays;
  const [listingRect] = afterLayout.overlays;
  if (!(stockRect && listingRect)) {
    return [];
  }
  const from = toPixels(stockRect, before);
  const to = toPixels(listingRect, after);
  const width = from.right - from.left;
  const height = from.bottom - from.top;
  const samePlace = from.left === to.left && from.top === to.top;
  const sameSize =
    width === to.right - to.left && height === to.bottom - to.top;
  if (samePlace || !sameSize || width === 0 || height === 0) {
    return [];
  }
  const differing = pixelmatch(
    pixelsOf(before, from).data,
    pixelsOf(after, to).data,
    null,
    width,
    height,
    { threshold: 0.1 }
  );
  return differing / (width * height) < SAME_POPOVER_SHARE ? [from, to] : [];
};

// The diff works in cells, so a change inside a panel can spill one cell past its edge.
const covers = (outer, inner) =>
  inner.left >= outer.left - CELL &&
  inner.top >= outer.top - CELL &&
  inner.right <= outer.right + CELL &&
  inner.bottom <= outer.bottom + CELL;

export const crop = (image, box, outPath, minWidth = MIN_CROP_WIDTH) => {
  const { width, height } = image;
  let left = Math.max(0, box.left - PAD);
  let top = Math.max(0, box.top - PAD);
  let w = Math.max(minWidth, Math.min(width, box.right + PAD) - left);
  let h = Math.min(height, box.bottom + PAD) - top;
  const maxTallHeight = Math.round(height * TALL_CROP_SHARE);
  const tall =
    w / h < RATIO && h > maxTallHeight && box.right - box.left < width / 2;
  if (tall) {
    h = maxTallHeight;
    w = Math.round(h * RATIO);
  } else if (w / h < RATIO) {
    w = Math.min(width, Math.round(h * RATIO));
    h = Math.min(height, Math.round(w / RATIO));
  } else {
    h = Math.min(height, Math.round(w / RATIO));
    w = Math.min(width, Math.round(h * RATIO));
  }
  const fullFrame = w >= width * FULL_FRAME_SHARE;
  if (fullFrame) {
    w = width;
    h = height;
  }
  left = Math.min(
    Math.max(0, Math.round((box.left + box.right - w) / 2)),
    width - w
  );
  const centredTop = Math.round((box.top + box.bottom - h) / 2);
  top = Math.min(Math.max(0, tall ? box.top - PAD : centredTop), height - h);
  const out = new PNG({ width: w, height: h });
  PNG.bitblt(image, out, left, top, w, h, 0, 0);
  writeFileSync(outPath, PNG.sync.write(out));
  return { left, top, width: w, height: h, fullFrame };
};

// The colour most often found just outside a rectangle: the page behind a floating panel.
const backgroundAround = (image, rect) => {
  const counts = new Map();
  const add = (x, y) => {
    if (x < 0 || y < 0 || x >= image.width || y >= image.height) {
      return;
    }
    const key = image.data.readUInt32BE((y * image.width + x) * 4);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  };
  const gap = PAD / 2;
  for (let x = rect.left - gap; x < rect.right + gap; x += 1) {
    add(x, rect.top - gap);
    add(x, rect.bottom + gap);
  }
  for (let y = rect.top - gap; y < rect.bottom + gap; y += 1) {
    add(rect.left - gap, y);
    add(rect.right + gap, y);
  }
  const [key = 0x00_00_00_ff] =
    [...counts].toSorted((a, b) => b[1] - a[1])[0] ?? [];
  return key;
};

// A floating panel or popover, whole and centred in a 16:10 frame of the page's background.
export const isolate = (image, subject, outPath) => {
  const sw = subject.right - subject.left;
  const sh = subject.bottom - subject.top;
  let w = Math.max(MIN_CROP_WIDTH, sw + 2 * PAD);
  let h = sh + 2 * PAD;
  if (w / h < RATIO) {
    w = Math.round(h * RATIO);
  } else {
    h = Math.round(w / RATIO);
  }
  const out = new PNG({ width: w, height: h });
  const background = backgroundAround(image, subject);
  for (let at = 0; at < out.data.length; at += 4) {
    out.data.writeUInt32BE(background, at);
  }
  PNG.bitblt(
    image,
    out,
    subject.left,
    subject.top,
    sw,
    sh,
    Math.round((w - sw) / 2),
    Math.round((h - sh) / 2)
  );
  writeFileSync(outPath, PNG.sync.write(out));
  return {
    left: subject.left,
    top: subject.top,
    width: w,
    height: h,
    fullFrame: false,
  };
};

// What the demo script asks to frame, only where the listing changed something.
export const focusIn = (change, { focus }) => {
  const rect = focus && toPixels(focus, change.after);
  return rect && change.box && intersects(rect, change.box) ? rect : null;
};

// The scene that changed most, framed around the demo script's focus when it has one. Otherwise a
// change inside an open popover or a floating panel shows that whole element, and anything else is
// cropped around the change and the element holding it.
export const frameCover = (best, layout, outPath) => {
  const { overlays, container, surface } = layout;
  const focus = focusIn(best, layout);
  if (focus) {
    return crop(best.after, focus, outPath, FOCUS_CROP_WIDTH);
  }
  // A change as wide as the page is framed whole, even in a scene with a popover open.
  if (spansPage(best.box, best.after)) {
    return crop(best.after, best.box, outPath);
  }
  const popovers = overlays
    .map((rect) => toPixels(rect, best.after))
    .filter((rect) => intersects(rect, best.box));
  let panels = [];
  if (popovers.length > 0) {
    panels = popovers;
  } else if (surface) {
    panels = [toPixels(surface, best.after)];
  }
  if (panels.length > 0) {
    const subject = union(panels[0], panels);
    return isolate(
      best.after,
      covers(subject, best.box) ? subject : union(subject, [best.box]),
      outPath
    );
  }
  const around = container
    ? [toPixels(container, best.after)].filter((rect) =>
        intersects(rect, best.box)
      )
    : [];
  return crop(best.after, union(best.box, around), outPath);
};
