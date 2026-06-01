import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Eraser } from 'lucide-react';

export interface SignaturePadHandle {
  /** Retorna o dataURL (PNG) ou null se estiver em branco. */
  toDataURL: () => string | null;
  clear: () => void;
  isEmpty: () => boolean;
}

const COLOR_PRIMARY = '#2F5E46';

/** Campo de assinatura com canvas (mouse/touch via pointer events). Sem libs externas. */
export const SignaturePad = forwardRef<SignaturePadHandle, { height?: number }>(
  function SignaturePad({ height = 180 }, ref) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const drawing = useRef(false);
    const dirty = useRef(false);
    const [empty, setEmpty] = useState(true);

    // Ajusta a resolução do canvas ao tamanho real (evita traço borrado).
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      canvas.width = rect.width * ratio;
      canvas.height = rect.height * ratio;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.scale(ratio, ratio);
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = '#1a1a1a';
      }
    }, []);

    const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };

    const start = (e: React.PointerEvent<HTMLCanvasElement>) => {
      const ctx = canvasRef.current?.getContext('2d');
      if (!ctx) return;
      drawing.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      const { x, y } = pos(e);
      ctx.beginPath();
      ctx.moveTo(x, y);
    };
    const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (!drawing.current) return;
      const ctx = canvasRef.current?.getContext('2d');
      if (!ctx) return;
      const { x, y } = pos(e);
      ctx.lineTo(x, y);
      ctx.stroke();
      if (!dirty.current) { dirty.current = true; setEmpty(false); }
    };
    const end = () => { drawing.current = false; };

    const clear = () => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
      dirty.current = false;
      setEmpty(true);
    };

    useImperativeHandle(ref, () => ({
      toDataURL: () => (dirty.current ? canvasRef.current?.toDataURL('image/png') ?? null : null),
      clear,
      isEmpty: () => !dirty.current,
    }));

    return (
      <div>
        <div
          className="relative overflow-hidden rounded-lg border-2 border-dashed bg-white"
          style={{ borderColor: `${COLOR_PRIMARY}55`, height }}
        >
          <canvas
            ref={canvasRef}
            className="h-full w-full touch-none"
            onPointerDown={start}
            onPointerMove={move}
            onPointerUp={end}
            onPointerLeave={end}
          />
          {empty && (
            <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-ink-muted">
              Assine aqui
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={clear}
          className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-accent hover:underline"
        >
          <Eraser className="h-4 w-4" /> Limpar
        </button>
      </div>
    );
  }
);
