import { useEffect, useRef } from 'react';
import { cn } from '@/lib/cn';

/**
 * Fundo do hero: poeira dourada/verde flutuando em profundidade, com parallax do
 * ponteiro. Canvas 2D puro (antes era three.js, 183 KB gzip só para isto): mesma
 * projeção em perspectiva, mesmas camadas e cores. Pausa quando o hero sai da tela.
 */

// Paleta da marca (dourado com mais peso).
const PALETA = ['#C7A36B', '#C7A36B', '#F0E6D2', '#2F5E46'];
// Câmera: distância e campo de visão vertical (igual ao da versão 3D).
const CAM_Z = 16;
const FOV = (55 * Math.PI) / 180;

interface Ponto {
  x: number;
  y: number;
  z: number;
  vel: number;
  cor: number;
}

interface Camada {
  pontos: Ponto[];
  tamanho: number;
  opacidade: number;
}

/** Sprite circular suave (gradiente radial), um por cor, desenhado uma vez. */
function criarSprites(): HTMLCanvasElement[] | null {
  const sprites: HTMLCanvasElement[] = [];
  for (const cor of PALETA) {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, cor);
    g.addColorStop(0.4, `${cor}8C`); // ~55% de opacidade
    g.addColorStop(1, `${cor}00`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    sprites.push(c);
  }
  return sprites;
}

function criarCamada(qtd: number, tamanho: number, opacidade: number): Camada {
  const pontos: Ponto[] = [];
  for (let i = 0; i < qtd; i++) {
    pontos.push({
      x: (Math.random() - 0.5) * 28,
      y: (Math.random() - 0.5) * 16,
      z: (Math.random() - 0.5) * 12,
      vel: 0.004 + Math.random() * 0.012,
      cor: Math.floor(Math.random() * PALETA.length),
    });
  }
  return { pontos, tamanho, opacidade };
}

export function HeroParticles({ className }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    const sprites = criarSprites();
    // Fundo decorativo: sem canvas, fica o fundo CSS do hero (contêiner em opacity-0).
    if (!canvas || !ctx || !sprites) return;

    const pequeno = window.matchMedia('(max-width: 767px)').matches;
    // Duas camadas: poeira fina + orbes maiores desfocados.
    const camadas = [criarCamada(pequeno ? 320 : 900, 0.14, 0.55), criarCamada(pequeno ? 50 : 140, 0.45, 0.22)];

    let w = 1;
    let h = 1;
    let dpr = 1;
    const ajustar = () => {
      w = canvas.clientWidth || 1;
      h = canvas.clientHeight || 1;
      dpr = Math.min(window.devicePixelRatio, 1.5);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    ajustar();

    // Parallax do ponteiro (suavizado no quadro).
    let alvoRX = 0;
    let alvoRY = 0;
    let rx = 0;
    let ry = 0;
    const onPointer = (e: PointerEvent) => {
      alvoRY = ((e.clientX / window.innerWidth) * 2 - 1) * 0.12;
      alvoRX = ((e.clientY / window.innerHeight) * 2 - 1) * 0.08;
    };
    window.addEventListener('pointermove', onPointer, { passive: true });

    let ultimo = performance.now();
    let decorrido = 0;
    let raf = 0;
    const quadro = () => {
      raf = requestAnimationFrame(quadro);
      const agora = performance.now();
      const dt = Math.min((agora - ultimo) / 1000, 0.05);
      ultimo = agora;
      decorrido += dt;

      ry += (alvoRY - ry) * 0.04;
      rx += (alvoRX - rx) * 0.04;
      const subida = Math.sin(decorrido * 0.25) * 0.4;
      const [cy, sy, cx, sx] = [Math.cos(ry), Math.sin(ry), Math.cos(rx), Math.sin(rx)];
      // Pixels por unidade a 1 de distância (projeção) e escala do tamanho do ponto.
      const foco = h / 2 / Math.tan(FOV / 2);
      const escalaPonto = h / 2;

      ctx.clearRect(0, 0, w, h);
      for (const { pontos, tamanho, opacidade } of camadas) {
        ctx.globalAlpha = opacidade;
        for (const p of pontos) {
          p.y += p.vel * dt * 60;
          if (p.y > 8) p.y = -8;
          // Gira o grupo (Y depois X), sobe e projeta.
          const x1 = p.x * cy + p.z * sy;
          const z1 = -p.x * sy + p.z * cy;
          const y2 = p.y * cx - z1 * sx;
          const z2 = p.y * sx + z1 * cx;
          const dist = CAM_Z - z2;
          if (dist <= 0.1) continue;
          const px = w / 2 + (x1 * foco) / dist;
          const py = h / 2 - ((y2 + subida) * foco) / dist;
          const tam = (tamanho * escalaPonto) / dist;
          if (px < -tam || px > w + tam || py < -tam || py > h + tam) continue;
          ctx.drawImage(sprites[p.cor], px - tam / 2, py - tam / 2, tam, tam);
        }
      }
    };

    // Roda só com o hero visível (usa o registro mais recente).
    const io = new IntersectionObserver((entries) => {
      const entry = entries[entries.length - 1];
      if (entry.isIntersecting) {
        if (!raf) {
          ultimo = performance.now();
          quadro();
        }
      } else if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    });
    io.observe(canvas);
    const ro = new ResizeObserver(ajustar);
    ro.observe(canvas);

    requestAnimationFrame(() => {
      canvas.style.opacity = '1';
    });

    return () => {
      io.disconnect();
      ro.disconnect();
      window.removeEventListener('pointermove', onPointer);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      className={cn('pointer-events-none h-full w-full opacity-0 transition-opacity duration-1000', className)}
    />
  );
}
