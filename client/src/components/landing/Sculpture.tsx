import { useRef, useEffect } from "react";
import { useReducedMotion } from "framer-motion";

export function Sculpture() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();
  useEffect(() => {
    const el = canvas.current!,
      ctx = el.getContext("2d");
    if (!ctx) return;
    let frame = 0,
      last = -100,
      visible = false,
      x = 0,
      y = 0,
      tx = 0,
      ty = 0;
    function move(e: PointerEvent) {
      const r = el.getBoundingClientRect();
      tx = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1));
      ty = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1));
    }
    function draw(now: number) {
      if (!visible) return;
      if (!reduced) frame = requestAnimationFrame(draw);
      if (now - last < 32 && !reduced) return;
      last = now;
      const n = Math.max(1, Math.round(el.clientWidth * Math.min(2, devicePixelRatio)));
      if (el.width !== n) {
        el.width = n;
        el.height = n;
      }
      x += (tx - x) * 0.045;
      y += (ty - y) * 0.045;
      ctx!.setTransform(n / 640, 0, 0, n / 640, n / 2, n / 2);
      ctx!.clearRect(-320, -320, 640, 640);
      render(ctx!, reduced ? 0 : now / 1000, x, y);
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      cancelAnimationFrame(frame);
      if (visible) draw(performance.now());
    });
    observer.observe(el);
    const resize = new ResizeObserver(() => {
      if (reduced) draw(0);
    });
    resize.observe(el);
    if (!reduced) window.addEventListener("pointermove", move);
    return () => {
      window.removeEventListener("pointermove", move);
      observer.disconnect();
      resize.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [reduced]);
  return (
    <canvas
      ref={canvas}
      width="640"
      height="640"
      className="block w-full aspect-square"
      aria-hidden="true"
    />
  );
}
const tau = Math.PI * 2,
  { cos, sin } = Math;
function render(c: CanvasRenderingContext2D, t: number, x: number, y: number) {
  // Fibonacci sphere with an animated surface field, depth-sorted nodes and orbital planes.
  const spin = t * 0.16 + x * 0.6,
    tilt = -0.35 + y * 0.55;
  function project(a: number, b: number, z: number) {
    const u = a * cos(spin) + z * sin(spin),
      v = z * cos(spin) - a * sin(spin);
    const h = b * cos(tilt) - v * sin(tilt),
      depth = b * sin(tilt) + v * cos(tilt);
    const p = 850 / (850 - depth);
    return { u: u * p, h: h * p, z: depth, p };
  }
  const points = [];
  for (let i = 0; i < 1170; i++) {
    const b = 1 - (2 * i) / 1170,
      r = Math.sqrt(1 - b * b),
      lon = 2.399963 * i;
    const radius = 185 + 12 * sin(4 * lon + b * 6 + t * 0.9) * r + 7 * cos(b * 13 + t);
    points.push({ ...project(r * cos(lon) * radius, b * radius, r * sin(lon) * radius), i });
  }
  const glow = c.createRadialGradient(0, 0, 0, 0, 0, 275);
  glow.addColorStop(0, "#011937");
  glow.addColorStop(0.66, "#1163c74a");
  glow.addColorStop(1, "#0866d000");
  c.fillStyle = glow;
  c.fillRect(-310, -310, 620, 620);
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    for (const step of [21, 34, 55]) {
      const b = points[i + step];
      if (!b || Math.hypot(a.u - b.u, a.h - b.h, a.z - b.z) > 61) continue;
      c.strokeStyle = `rgba(95,200,255,${0.18 + (0.12 * a.z) / 185})`;
      c.lineWidth = 0.9 * a.p;
      c.beginPath();
      c.moveTo(a.u, a.h);
      c.lineTo(b.u, b.h);
      c.stroke();
    }
  }
  points
    .sort((a, b) => a.z - b.z)
    .forEach(({ u, h, z, p, i }) => {
      const big = i % 97 === 0;
      c.fillStyle = z < 0 ? "#308bcb99" : i % 7 ? "#91f4ff" : "#deeaff";
      c.beginPath();
      c.arc(u, h, p * (big ? 3.7 : 1.15), 0, tau);
      c.fill();
    });
  for (let k = 0; k < 3; k++) {
    const angle = -0.54 + 1.03 * k + 0.11 * sin(t * 0.5 + k) + 0.1 * x;
    c.save();
    c.rotate(angle);
    const radius = 275 - k * 11,
      minor = 85 + 23 * cos(t * 0.37 + k) + y * 16;
    c.beginPath();
    c.ellipse(0, 0, radius, minor, 0, 0, tau);
    const l = c.createLinearGradient(0, -minor, 0, minor);
    l.addColorStop(0, "#8bceff26");
    l.addColorStop(1, k === 1 ? "#b9aaff" : "#69e6ff");
    c.strokeStyle = l;
    c.lineWidth = 1.35;
    c.stroke();
    for (let n = 0; n < 2; n++) {
      const a = t * (0.31 + k * 0.11) + Math.PI * n + k * 2;
      c.save();
      c.translate(radius * cos(a), minor * sin(a));
      const rad = 10 + sin(a) * 4;
      const g = c.createRadialGradient(-rad * 0.34, -rad * 0.4, 1, 0, 0, rad);
      g.addColorStop(0, "#fff");
      g.addColorStop(0.23, "#d0f8ff");
      g.addColorStop(0.6, k === 1 ? "#9580ff" : "#33beff");
      g.addColorStop(1, "#0f3c83");
      c.shadowColor = "#4cc6ff";
      c.shadowBlur = 22;
      c.fillStyle = g;
      c.beginPath();
      c.arc(0, 0, rad, 0, tau);
      c.fill();
      c.restore();
    }
    c.restore();
  }
}
