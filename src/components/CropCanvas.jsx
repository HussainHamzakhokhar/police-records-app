import { useEffect, useRef, useState } from 'react';

// The photo with four draggable corner dots.
export default function CropCanvas({ source, quad, onChange }) {
  const ref = useRef(null);
  const active = useRef(null);
  const [size, setSize] = useState({ w: 300, h: 400, k: 0 });
  useEffect(() => {
    const k = Math.min(Math.min(window.innerWidth - 40, 640) / source.width, 460 / source.height);
    setSize({ w: Math.round(source.width * k), h: Math.round(source.height * k), k });
  }, [source]);
  useEffect(() => {
    if (!size.k) return;
    const c = ref.current; const x = c.getContext('2d');
    x.clearRect(0, 0, c.width, c.height);
    x.drawImage(source, 0, 0, c.width, c.height);
    const p = quad.map(([a, b]) => [a * size.k, b * size.k]);
    x.fillStyle = 'rgba(11,31,58,0.45)';
    x.beginPath(); x.rect(0, 0, c.width, c.height);
    x.moveTo(...p[0]); [3, 2, 1, 0].forEach((i) => x.lineTo(...p[i]));
    x.closePath(); x.fill('evenodd');
    x.strokeStyle = '#38bdf8'; x.lineWidth = 3;
    x.beginPath(); p.forEach((q, i) => (i ? x.lineTo(...q) : x.moveTo(...q))); x.closePath(); x.stroke();
    for (const [a, b] of p) {
      x.fillStyle = '#fff'; x.beginPath(); x.arc(a, b, 14, 0, 7); x.fill();
      x.fillStyle = '#0ea5e9'; x.beginPath(); x.arc(a, b, 9, 0, 7); x.fill();
    }
  }, [source, quad, size]);

  const at = (e) => {
    const r = ref.current.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * source.width, ((e.clientY - r.top) / r.height) * source.height];
  };
  const down = (e) => {
    const [x, y] = at(e);
    const d = quad.map(([a, b]) => Math.hypot(a - x, b - y));
    const i = d.indexOf(Math.min(...d));
    if (d[i] <= 64 / size.k) { active.current = i; ref.current.setPointerCapture(e.pointerId); }
  };
  const move = (e) => {
    if (active.current === null) return;
    const [x, y] = at(e);
    const q = [Math.max(0, Math.min(source.width, x)), Math.max(0, Math.min(source.height, y))];
    onChange(quad.map((p, i) => (i === active.current ? q : p)));
  };
  const up = () => { active.current = null; };
  return (
    <canvas ref={ref} width={size.w} height={size.h} style={{ width: size.w, height: size.h }} data-testid="crop-canvas"
      className="mx-auto block touch-none rounded-xl border-2 border-slate-300 bg-slate-200"
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
  );
}
