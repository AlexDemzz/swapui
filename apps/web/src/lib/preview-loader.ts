// The placeholder drawn while a preview is generated: a dot matrix lit by slow drifting blobs,
// with a wave of light crossing it. While the submission waits for a slot, the field only drifts.

const COLS = 64;
const ROWS = 40;
const DOTS = COLS * ROWS;

// When the wave reaches each dot: it runs from the top left corner, with a ragged front.
const FRONT_JITTER = 0.07;
const order = new Float32Array(DOTS);
// How much the frame's edge dims each dot.
const edge = new Float32Array(DOTS);
const EDGE_REACH = 3;
const EDGE_FLOOR = 0.35;
for (let y = 0; y < ROWS; y += 1) {
  for (let x = 0; x < COLS; x += 1) {
    const index = y * COLS + x;
    const noise =
      Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43_758.5453) % 1;
    order[index] = (x / COLS) * 0.65 + (y / ROWS) * 0.35 + noise * FRONT_JITTER;
    const distance = Math.min(x, COLS - 1 - x, y, ROWS - 1 - y);
    edge[index] =
      EDGE_FLOOR + (1 - EDGE_FLOOR) * Math.min(1, distance / EDGE_REACH);
  }
}

const WAVE_PERIOD = 2.8;
const WAVE_WIDTH = 0.22;
const WAITING_PACE = 0.45;
const ALPHA_STEPS = 24;
const MIN_ALPHA = 0.02;
const MAX_FRAME_GAP = 50;
const MAX_PIXEL_RATIO = 2;
const COLOR_REFRESH_FRAMES = 30;
const TAU = Math.PI * 2;

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const easeInOut = (value: number) =>
  value < 0.5 ? 4 * value ** 3 : 1 - (-2 * value + 2) ** 3 / 2;

// Two warped sine sheets: slow blobs of light that drift across the field.
const drift = (x: number, y: number, seconds: number) => {
  const a = Math.sin(
    x * 0.21 + seconds * 0.7 + 1.7 * Math.sin(y * 0.17 - seconds * 0.45)
  );
  const b = Math.sin(
    y * 0.29 - seconds * 0.55 + 1.3 * Math.sin(x * 0.13 + seconds * 0.35)
  );
  return (a + b) * 0.25 + 0.5;
};

// Where the wave's leading edge is, from before the first dot to past the last one.
const waveFront = (seconds: number) => {
  const progress = (seconds % WAVE_PERIOD) / WAVE_PERIOD;
  return easeInOut(progress) * (1 + FRONT_JITTER + WAVE_WIDTH);
};

const draw = (
  context: CanvasRenderingContext2D,
  seconds: number,
  waiting: boolean
) => {
  const { width, height } = context.canvas;
  const stepX = width / COLS;
  const stepY = height / ROWS;
  const unit = Math.min(stepX, stepY);
  const pace = waiting ? seconds * WAITING_PACE : seconds;
  const front = waveFront(seconds);
  const paths = Array.from({ length: ALPHA_STEPS }, () => new Path2D());

  for (let y = 0; y < ROWS; y += 1) {
    for (let x = 0; x < COLS; x += 1) {
      const index = y * COLS + x;
      const glow = drift(x, y, pace);
      const wave = waiting
        ? 0
        : Math.sin(
            Math.PI * clamp01((front - (order[index] ?? 0)) / WAVE_WIDTH)
          );
      const alpha =
        clamp01(0.05 + 0.34 * glow ** 3 + wave * (0.25 + 0.45 * glow)) *
        (edge[index] ?? 1);
      const path =
        paths[Math.min(ALPHA_STEPS - 1, Math.floor(alpha * ALPHA_STEPS))];
      if (path && alpha >= MIN_ALPHA) {
        const centerX = (x + 0.5) * stepX;
        const centerY = (y + 0.5) * stepY;
        const radius = (0.13 + 0.14 * glow ** 2 + 0.1 * wave) * unit;
        path.moveTo(centerX + radius, centerY);
        path.arc(centerX, centerY, radius, 0, TAU);
      }
    }
  }

  context.clearRect(0, 0, width, height);
  for (const [step, path] of paths.entries()) {
    context.globalAlpha = (step + 0.5) / ALPHA_STEPS;
    context.fill(path);
  }
};

// Starts the animation on a canvas and returns the function that stops it, or nothing when the
// canvas can't be drawn on. The dots take the canvas's text color. It pauses off screen and in a
// hidden tab, and holds one frame when the reader asks for reduced motion.
export const startPreviewLoader = (
  canvas: HTMLCanvasElement,
  { waiting }: { waiting: boolean }
): (() => void) | undefined => {
  const context = canvas.getContext("2d");
  if (!context) {
    return;
  }

  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let seconds = 0;
  let frame = 0;
  let frames = 0;
  let last: number | null = null;
  let onScreen = true;

  const paint = () => {
    if (frames % COLOR_REFRESH_FRAMES === 0) {
      context.fillStyle = getComputedStyle(canvas).color;
    }
    frames += 1;
    draw(context, seconds, waiting);
  };

  const tick = (now: number) => {
    seconds += Math.min(now - (last ?? now), MAX_FRAME_GAP) / 1000;
    last = now;
    paint();
    frame = requestAnimationFrame(tick);
  };

  const sync = () => {
    const shouldRun = !still && onScreen && !document.hidden;
    if (shouldRun && frame === 0) {
      last = null;
      frame = requestAnimationFrame(tick);
    } else if (!shouldRun && frame !== 0) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  };

  const resize = new ResizeObserver(() => {
    const ratio = Math.min(devicePixelRatio, MAX_PIXEL_RATIO);
    canvas.width = Math.round(canvas.clientWidth * ratio);
    canvas.height = Math.round(canvas.clientHeight * ratio);
    // Resizing clears the canvas and resets its fill style.
    frames = 0;
    paint();
  });
  const visibility = new IntersectionObserver(([entry]) => {
    onScreen = entry?.isIntersecting ?? true;
    sync();
  });

  resize.observe(canvas);
  visibility.observe(canvas);
  document.addEventListener("visibilitychange", sync);
  sync();

  return () => {
    cancelAnimationFrame(frame);
    resize.disconnect();
    visibility.disconnect();
    document.removeEventListener("visibilitychange", sync);
  };
};
