import React, { useEffect, useMemo, useRef, useState } from "react";

// Parametric Bitmap Face Designer — minimalist, TE-inspired
// Single-file React + Tailwind. No external UI libs. Default export renders the full app.
// Controls: eye style (circle/square), eye spacing, eye Y, mouth Y, eye width, eye height, eye corner radius (square only), mouth size.
// Animations: add animations, save keyframes as 1-bit bitmaps (boolean arrays) for export later.

export default function FaceDesigner() {
  // Canvas logical resolution (bitmap space)
  const W = 128;
  const H = 64;

  // Params
  const [eyeStyle, setEyeStyle] = useState<"circle" | "square">("square");
  const [eyeSpacing, setEyeSpacing] = useState<number>(48); // distance between eye centers
  const [eyeY, setEyeY] = useState<number>(24);
  const [mouthY, setMouthY] = useState<number>(46);
  const [eyeWidth, setEyeWidth] = useState<number>(16); // full width in px
  const [eyeHeight, setEyeHeight] = useState<number>(16); // full height in px
  const [eyeRadius, setEyeRadius] = useState<number>(1); // corner radius for square eyes
  const [mouthSize, setMouthSize] = useState<number>(56); // mouth width in px (height is derived)

  type Animation = {
    id: string;
    name: string;
    frames: boolean[][]; // each frame is W*H flattened boolean array
  };
  const initialAnim = useMemo<Animation>(() => ({ id: `${Date.now()}` , name: "Anim 1", frames: [] }), []);
  const [animations, setAnimations] = useState<Animation[]>([initialAnim]);
  const [selectedAnimationId, setSelectedAnimationId] = useState<string>(initialAnim.id);

  // Derived positions
  const cx = W / 2;
  const leftEyeX = useMemo(() => Math.max(eyeWidth / 2, cx - eyeSpacing / 2), [cx, eyeSpacing, eyeWidth]);
  const rightEyeX = useMemo(() => Math.min(W - eyeWidth / 2, cx + eyeSpacing / 2), [cx, eyeSpacing, eyeWidth, W]);

  // Keep values within safe ranges
  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

  const safeEyeWidth = clamp(eyeWidth, 4, 32);
  const safeEyeHeight = clamp(eyeHeight, 4, 32);
  const safeEyeRadius = clamp(eyeRadius, 0, Math.floor(Math.min(safeEyeWidth, safeEyeHeight) / 2));
  const safeEyeY = clamp(eyeY, safeEyeHeight / 2, H / 2);
  const safeMouthY = clamp(mouthY, Math.ceil(H / 2), H - 4);
  const safeMouthW = clamp(mouthSize, 8, W - 8);
  const mouthH = Math.max(2, Math.round(safeMouthW / 12)); // derived thickness for a clean look

  const reset = () => {
    setEyeStyle("circle");
    setEyeSpacing(48);
    setEyeY(24);
    setMouthY(46);
    setEyeWidth(16);
    setEyeHeight(16);
    setEyeRadius(1);
    setMouthSize(56);
  };

  const randomize = () => {
    const randInt = (min: number, max: number) =>
      Math.floor(Math.random() * (max - min + 1)) + min;

    const style: "circle" | "square" = Math.random() < 0.5 ? "circle" : "square";
    const randEyeW = randInt(4, 32);
    const randEyeH = randInt(4, 32);
    const randSpacing = randInt(16, 96);
    const randEyeY = randInt(Math.ceil(randEyeH / 2), Math.floor(H / 2));
    const randMouthY = randInt(Math.ceil(H / 2), H - 4);
    const randMouthW = randInt(8, W - 8);

    setEyeStyle(style);
    setEyeWidth(randEyeW);
    setEyeHeight(randEyeH);
    if (style === "square") {
      setEyeRadius(randInt(0, Math.floor(Math.min(randEyeW, randEyeH) / 2)));
    }
    setEyeSpacing(randSpacing);
    setEyeY(randEyeY);
    setMouthY(randMouthY);
    setMouthSize(randMouthW);
  };

  function pointInEllipse(px: number, py: number, cx: number, cy: number, rx: number, ry: number): boolean {
    if (rx <= 0 || ry <= 0) return false;
    const nx = (px - cx) / rx;
    const ny = (py - cy) / ry;
    return nx * nx + ny * ny <= 1;
  }

  function pointInRoundedRect(px: number, py: number, cx: number, cy: number, w: number, h: number, r: number): boolean {
    const x0 = cx - w / 2;
    const y0 = cy - h / 2;
    const x1 = cx + w / 2;
    const y1 = cy + h / 2;
    const rr = Math.max(0, Math.min(r, Math.min(w, h) / 2));

    // Inside the central rectangles minus corners
    if (px >= x0 + rr && px <= x1 - rr && py >= y0 && py <= y1) return true;
    if (px >= x0 && px <= x1 && py >= y0 + rr && py <= y1 - rr) return true;

    if (rr === 0) {
      return px >= x0 && px <= x1 && py >= y0 && py <= y1;
    }

    // Corner circles
    const corners: Array<[number, number]> = [
      [x0 + rr, y0 + rr],
      [x1 - rr, y0 + rr],
      [x0 + rr, y1 - rr],
      [x1 - rr, y1 - rr],
    ];
    for (const [cxr, cyr] of corners) {
      const dx = px - cxr;
      const dy = py - cyr;
      if (dx * dx + dy * dy <= rr * rr) return true;
    }
    return false;
  }

  function computeBitmapFrame(): boolean[] {
    const frame: boolean[] = new Array(W * H).fill(false);
    const leftCx = leftEyeX;
    const rightCx = rightEyeX;
    const ry = safeEyeHeight / 2;
    const rx = safeEyeWidth / 2;

    const mouthW = safeMouthW;
    const mouthHeight = mouthH;
    const mouthX0 = cx - mouthW / 2;
    const mouthY0 = safeMouthY - mouthHeight / 2;
    const mouthX1 = cx + mouthW / 2;
    const mouthY1 = safeMouthY + mouthHeight / 2;

    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        let on = false;
        if (eyeStyle === "circle") {
          on =
            pointInEllipse(x + 0.5, y + 0.5, leftCx, safeEyeY, rx, ry) ||
            pointInEllipse(x + 0.5, y + 0.5, rightCx, safeEyeY, rx, ry);
        } else {
          on =
            pointInRoundedRect(x + 0.5, y + 0.5, leftCx, safeEyeY, safeEyeWidth, safeEyeHeight, safeEyeRadius) ||
            pointInRoundedRect(x + 0.5, y + 0.5, rightCx, safeEyeY, safeEyeWidth, safeEyeHeight, safeEyeRadius);
        }

        // Mouth (simple rect)
        if (!on) {
          on = x + 0.5 >= mouthX0 && x + 0.5 <= mouthX1 && y + 0.5 >= mouthY0 && y + 0.5 <= mouthY1;
        }

        if (on) frame[y * W + x] = true;
      }
    }
    return frame;
  }

  function addAnimation() {
    const id = `${Date.now()}`;
    const name = `Anim ${animations.length + 1}`;
    const newAnim: Animation = { id, name, frames: [] };
    setAnimations((prev) => [...prev, newAnim]);
    setSelectedAnimationId(id);
  }

  function saveKeyframe() {
    if (!selectedAnimationId) return;
    const frame = computeBitmapFrame();
    setAnimations((prev) =>
      prev.map((a) => (a.id === selectedAnimationId ? { ...a, frames: [...a.frames, frame] } : a))
    );
  }

  return (
    <div className="min-h-screen w-full bg-neutral-950 text-neutral-200 antialiased selection:bg-white/10 flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-10 border-b border-white/10 bg-neutral-950/80 backdrop-blur-sm">
        <div className="flex w-full items-center justify-between px-2 py-4 md:px-4">
          <div className="flex items-center gap-3">
            <div className="h-3 w-3 rounded-full bg-white/80 shadow-[0_0_12px_2px_rgba(255,255,255,0.3)]" />
            <h1 className="font-mono text-sm tracking-[0.25em] uppercase text-white/80">Bitmap Face Designer</h1>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={reset}
              className="cursor-pointer rounded-xl border border-white/10 px-3 py-1.5 font-mono text-[11px] uppercase tracking-widest text-white/80 transition hover:bg-white/5"
              aria-label="Reset parameters"
            >
              Reset
            </button>
          </div>
        </div>
      </header>

      <main
        className="relative z-0 grid w-full max-w-none flex-1 min-h-0 items-stretch grid-cols-1 gap-6 px-2 py-4 md:grid-cols-[1.2fr_1fr_1fr] md:px-4"
      >
        <div className="pointer-events-none absolute inset-0 -z-10">
          <svg className="h-full w-full" aria-hidden="true">
            <rect width="100%" height="100%" fill="#0a0a0a" />
            <defs>
              <pattern id="grid32" width="32" height="32" patternUnits="userSpaceOnUse">
                <path d="M32 0 H0 V32" stroke="rgba(255,255,255,0.06)" strokeWidth="0.5" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#grid32)" />
          </svg>
        </div>
        {/* Preview Panel */}
        <section className="rounded-3xl border border-white/10 bg-neutral-900 p-4 md:p-6 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.04)] h-full overflow-auto">
          <div className="mb-3 flex items-center justify-between">
            <span className="font-mono text-[10px] uppercase tracking-[0.3em] text-white/50">Preview</span>
            <span className="font-mono text-[10px] uppercase tracking-[0.3em] text-white/30">{W}×{H}</span>
          </div>

          <div className="relative w-full overflow-hidden rounded-2xl border border-white/10 bg-black shadow-2xl">
            {/* Scaled canvas frame */}
            <div className="aspect-[2/1] w-full bg-black">
              <svg
                viewBox={`0 0 ${W} ${H}`}
                className="h-full w-full"
                shapeRendering="crispEdges"
                aria-label="Bitmap face canvas"
              >
                {/* OLED black background */}
                <rect x={0} y={0} width={W} height={H} fill="#000000" />

                {/* Eyes */}
                {eyeStyle === "circle" ? (
                  <>
                    <ellipse cx={leftEyeX} cy={safeEyeY} rx={safeEyeWidth / 2} ry={safeEyeHeight / 2} fill="#eaeaea" />
                    <ellipse cx={rightEyeX} cy={safeEyeY} rx={safeEyeWidth / 2} ry={safeEyeHeight / 2} fill="#eaeaea" />
                  </>
                ) : (
                  <>
                    <rect
                      x={leftEyeX - safeEyeWidth / 2}
                      y={safeEyeY - safeEyeHeight / 2}
                      width={safeEyeWidth}
                      height={safeEyeHeight}
                      rx={safeEyeRadius}
                      fill="#eaeaea"
                    />
                    <rect
                      x={rightEyeX - safeEyeWidth / 2}
                      y={safeEyeY - safeEyeHeight / 2}
                      width={safeEyeWidth}
                      height={safeEyeHeight}
                      rx={safeEyeRadius}
                      fill="#eaeaea"
                    />
                  </>
                )}

                {/* Mouth */}
                {(() => {
                  const mw = safeMouthW;
                  const mh = mouthH;
                  const mx = cx - mw / 2;
                  const my = safeMouthY - mh / 2;
                  return <rect x={mx} y={my} width={mw} height={mh} rx={Math.min(2, mh / 2)} fill="#eaeaea" />;
                })()}

                {/* Subtle bezel */}
                <rect x={0.5} y={0.5} width={W - 1} height={H - 1} fill="none" stroke="rgba(255,255,255,0.08)" />
              </svg>
            </div>
          </div>

          {/* Live readout removed */}
        </section>

        {/* Controls */}
        <aside className="rounded-3xl border border-white/10 bg-neutral-900 p-4 md:p-6 h-full overflow-auto">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-mono text-xs uppercase tracking-[0.3em] text-white/60">Controls</h2>
            <button
              onClick={randomize}
              className="cursor-pointer rounded-xl border border-white/10 px-3 py-1.5 font-mono text-[11px] uppercase tracking-widest text-white/80 transition hover:bg-white/5"
              aria-label="Randomize parameters"
            >
              Randomize
            </button>
          </div>

          <div className="grid gap-6">
            {/* Eyes group */}
            <div className="grid gap-3">
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                <div className="h-px bg-white/10" aria-hidden="true" />
                <h3 className="font-mono text-[10px] uppercase tracking-[0.3em] text-white/50 text-center">Eyes</h3>
                <div className="h-px bg-white/10" aria-hidden="true" />
              </div>
              <div className="grid gap-4">
                <div className="grid gap-2">
                  <label htmlFor="eyeStyle" className="flex items-center justify-between font-mono text-[11px] uppercase tracking-widest text-white/60">
                    <span>Eye Style</span>
                    <span className="text-white/40">{eyeStyle}</span>
                  </label>
                  <div
                    id="eyeStyle"
                    role="group"
                    aria-label="Eye Style"
                    className="flex items-center gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => setEyeStyle("circle")}
                      aria-pressed={eyeStyle === "circle"}
                      className={`cursor-pointer rounded-xl border px-3 py-2 font-mono text-[12px] uppercase tracking-widest transition focus:outline-none ${
                        eyeStyle === "circle"
                          ? "border-white/20 bg-white/10 text-white/90"
                          : "border-white/10 bg-neutral-950 text-white/70 hover:bg-white/5"
                      }`}
                    >
                      circle
                    </button>
                    <button
                      type="button"
                      onClick={() => setEyeStyle("square")}
                      aria-pressed={eyeStyle === "square"}
                      className={`cursor-pointer rounded-xl border px-3 py-2 font-mono text-[12px] uppercase tracking-widest transition focus:outline-none ${
                        eyeStyle === "square"
                          ? "border-white/20 bg-white/10 text-white/90"
                          : "border-white/10 bg-neutral-950 text-white/70 hover:bg-white/5"
                      }`}
                    >
                      square
                    </button>
                  </div>
                </div>

                <LabeledSlider
                  id="eyeSpacing"
                  label="Eye Spacing"
                  min={16}
                  max={96}
                  step={1}
                  value={eyeSpacing}
                  onChange={setEyeSpacing}
                />
                <LabeledSlider id="eyeY" label="Eye Y" min={8} max={H - 8} step={1} value={eyeY} onChange={setEyeY} />
                <LabeledSlider id="eyeWidth" label="Eye Width" min={4} max={32} step={1} value={eyeWidth} onChange={setEyeWidth} />
                <LabeledSlider id="eyeHeight" label="Eye Height" min={4} max={32} step={1} value={eyeHeight} onChange={setEyeHeight} />
                {eyeStyle === "square" && (
                  <LabeledSlider
                    id="eyeRadius"
                    label="Eye Radius"
                    min={0}
                    max={Math.floor(Math.min(safeEyeWidth, safeEyeHeight) / 2)}
                    step={1}
                    value={eyeRadius}
                    onChange={setEyeRadius}
                  />
                )}
              </div>
            </div>

            {/* Mouth group */}
            <div className="grid gap-3">
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                <div className="h-px bg-white/10" aria-hidden="true" />
                <h3 className="font-mono text-[10px] uppercase tracking-[0.3em] text-white/50 text-center">Mouth</h3>
                <div className="h-px bg-white/10" aria-hidden="true" />
              </div>
              <div className="grid gap-4">
                <LabeledSlider id="mouthY" label="Mouth Y" min={Math.ceil(H / 2)} max={H - 4} step={1} value={mouthY} onChange={setMouthY} />
                <LabeledSlider id="mouthSize" label="Mouth Size" min={8} max={W - 8} step={1} value={mouthSize} onChange={setMouthSize} />
              </div>
            </div>
          </div>

          

          {/* Animations panel moved to third column */}
        </aside>

        {/* Animations Column */}
        <aside className="rounded-3xl border border-white/10 bg-neutral-900 p-4 md:p-6 h-full overflow-auto">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-mono text-xs uppercase tracking-[0.3em] text-white/60">Animations</h2>
            <button
              onClick={addAnimation}
              className="cursor-pointer inline-flex items-center gap-1 rounded-xl border border-white/10 px-3 py-1.5 font-mono text-[11px] uppercase tracking-widest text-white/80 transition hover:bg-white/5"
              aria-label="Add animation"
            >
              <svg width="10" height="10" viewBox="0 0 12 12" aria-hidden="true" className="opacity-80">
                <path d="M6 1v10M1 6h10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
              Add Animation
            </button>
          </div>
          <div className="mb-3">
            <span className="font-mono text-[10px] uppercase tracking-widest text-white/40">
              {animations.find((a) => a.id === selectedAnimationId)?.frames.length ?? 0} frames
            </span>
          </div>
          <div className="grid gap-3">
            {animations.map((a) => {
              const expanded = selectedAnimationId === a.id;
              return (
                <div key={a.id} className="rounded-xl border border-white/10 bg-neutral-950/40">
                  <button
                    onClick={() => setSelectedAnimationId(a.id)}
                    className="cursor-pointer flex w-full items-center justify-between px-3 py-2"
                    aria-expanded={expanded}
                  >
                    <span className="font-mono text-[11px] uppercase tracking-widest text-white/80">{a.name}</span>
                    <span className="font-mono text-[10px] uppercase tracking-widest text-white/50">{a.frames.length} frames</span>
                  </button>
                  {expanded && (
                    <div className="border-t border-white/10 p-3">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="font-mono text-[10px] uppercase tracking-widest text-white/50">{a.frames.length} frames</span>
                        <button
                          onClick={saveKeyframe}
                          className="cursor-pointer rounded-xl border border-white/10 px-3 py-1.5 font-mono text-[11px] uppercase tracking-widest text-white/80 transition hover:bg-white/5"
                          aria-label={`Save keyframe to ${a.name}`}
                        >
                          Save Keyframe
                        </button>
                      </div>
                      {a.frames.length === 0 ? (
                        <div className="font-mono text-[10px] uppercase tracking-widest text-white/40">No keyframes yet</div>
                      ) : (
                        <div className="grid grid-cols-[repeat(auto-fill,minmax(96px,1fr))] gap-2">
                          {a.frames.map((f, idx) => (
                            <FrameThumb key={idx} frame={f} width={W} height={H} scale={2} />
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </aside>
      </main>

      <footer className="w-full px-2 pb-8 pt-2 md:px-4">
        <div className="flex items-center justify-between text-white/30">
          <span className="font-mono text-[10px] uppercase tracking-[0.3em]">v0.1</span>
          <span className="font-mono text-[10px] uppercase tracking-[0.3em]">TE‑style • Mono • Minimal</span>
        </div>
      </footer>
    </div>
  );
}

function LabeledSlider({
  id,
  label,
  min,
  max,
  step = 1,
  value,
  onChange,
}: {
  id: string;
  label: string;
  min: number;
  max: number;
  step?: number;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="grid gap-2">
      <div className="flex items-center gap-3">
        <label htmlFor={id} className="font-mono text-[11px] uppercase tracking-widest text-white/60 whitespace-nowrap">
          {label}
        </label>
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="h-2 flex-1 cursor-ew-resize appearance-none rounded-full bg-white/10 accent-white/80 hover:accent-white transition"
        />
        <span className="font-mono text-[11px] tracking-widest text-white/40 w-[3.5ch] text-right">{value}</span>
      </div>
    </div>
  );
}

function FrameThumb({ frame, width, height, scale = 2 }: { frame: boolean[]; width: number; height: number; scale?: number }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#eaeaea";
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (frame[y * width + x]) {
          ctx.fillRect(x * scale, y * scale, scale, scale);
        }
      }
    }
  }, [frame, width, height, scale]);
  return <canvas ref={canvasRef} className="w-full h-auto rounded border border-white/10 bg-black" />;
}
