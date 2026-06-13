import { useEffect, useRef } from 'react';
import { cn } from '@/lib/cn';

/**
 * Fundo 3D do hero (three.js carregado sob demanda): poeira dourada/verde
 * flutuando, com parallax do ponteiro. Pausa quando o hero sai da viewport.
 */
export function ThreeHeroBackground({ className }: { className?: string }) {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let cancelled = false;
    let cleanup: (() => void) | undefined;

    void import('three').then((THREE) => {
      if (cancelled || !mount.isConnected) return;

      const width = mount.clientWidth || 1;
      const height = mount.clientHeight || 1;

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(55, width / height, 0.1, 80);
      camera.position.z = 16;

      // Sprite circular suave (gradiente radial) para os pontos — criado ANTES
      // do renderer: é o único passo falível e, sem nada de WebGL/DOM criado
      // ainda, o return abaixo não vaza recursos.
      const sprite = document.createElement('canvas');
      sprite.width = 64;
      sprite.height = 64;
      const sctx = sprite.getContext('2d');
      if (!sctx) return;
      const grad = sctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(0.4, 'rgba(255,255,255,0.55)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      sctx.fillStyle = grad;
      sctx.fillRect(0, 0, 64, 64);
      const texture = new THREE.CanvasTexture(sprite);

      const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
      renderer.setSize(width, height);
      mount.appendChild(renderer.domElement);

      // Paleta da marca (dourado com mais peso)
      const palette = [
        new THREE.Color('#C7A36B'),
        new THREE.Color('#C7A36B'),
        new THREE.Color('#F0E6D2'),
        new THREE.Color('#2F5E46'),
      ];

      const isSmall = window.matchMedia('(max-width: 767px)').matches;
      const group = new THREE.Group();
      scene.add(group);

      const makePoints = (count: number, size: number, opacity: number) => {
        const geo = new THREE.BufferGeometry();
        const pos = new Float32Array(count * 3);
        const col = new Float32Array(count * 3);
        const speeds = new Float32Array(count);
        for (let i = 0; i < count; i++) {
          pos[i * 3] = (Math.random() - 0.5) * 28;
          pos[i * 3 + 1] = (Math.random() - 0.5) * 16;
          pos[i * 3 + 2] = (Math.random() - 0.5) * 12;
          const c = palette[Math.floor(Math.random() * palette.length)];
          col[i * 3] = c.r;
          col[i * 3 + 1] = c.g;
          col[i * 3 + 2] = c.b;
          speeds[i] = 0.004 + Math.random() * 0.012;
        }
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
        const mat = new THREE.PointsMaterial({
          size,
          map: texture,
          transparent: true,
          opacity,
          vertexColors: true,
          depthWrite: false,
          sizeAttenuation: true,
        });
        group.add(new THREE.Points(geo, mat));
        return { geo, mat, speeds };
      };

      // Duas camadas: poeira fina + orbes maiores desfocados
      const dust = makePoints(isSmall ? 320 : 900, 0.14, 0.55);
      const orbs = makePoints(isSmall ? 50 : 140, 0.45, 0.22);

      // Parallax do ponteiro (suavizado no tick)
      let targetRX = 0;
      let targetRY = 0;
      const onPointer = (e: PointerEvent) => {
        targetRY = ((e.clientX / window.innerWidth) * 2 - 1) * 0.12;
        targetRX = ((e.clientY / window.innerHeight) * 2 - 1) * 0.08;
      };
      window.addEventListener('pointermove', onPointer, { passive: true });

      // Delta manual via performance.now() (THREE.Clock está depreciado)
      let last = performance.now();
      let elapsed = 0; // tempo acumulado dos frames renderizados (fase contínua entre pausas)
      let raf = 0;
      const tick = () => {
        raf = requestAnimationFrame(tick);
        const now = performance.now();
        const dt = Math.min((now - last) / 1000, 0.05);
        last = now;
        elapsed += dt;

        for (const { geo, speeds } of [dust, orbs]) {
          const arr = geo.attributes.position.array as Float32Array;
          for (let i = 0; i < speeds.length; i++) {
            arr[i * 3 + 1] += speeds[i] * dt * 60;
            if (arr[i * 3 + 1] > 8) arr[i * 3 + 1] = -8;
          }
          geo.attributes.position.needsUpdate = true;
        }

        group.rotation.y += (targetRY - group.rotation.y) * 0.04;
        group.rotation.x += (targetRX - group.rotation.x) * 0.04;
        group.position.y = Math.sin(elapsed * 0.25) * 0.4;

        renderer.render(scene, camera);
      };

      // Roda só com o hero visível. Usa o registro MAIS RECENTE: com a main
      // thread ocupada, várias travessias coalescem numa só entrega.
      const io = new IntersectionObserver((entries) => {
        const entry = entries[entries.length - 1];
        if (entry.isIntersecting) {
          if (!raf) {
            last = performance.now(); // descarta o intervalo pausado (sem pulo de fase)
            tick();
          }
        } else if (raf) {
          cancelAnimationFrame(raf);
          raf = 0;
        }
      });
      io.observe(mount);

      const ro = new ResizeObserver(() => {
        const w = mount.clientWidth || 1;
        const h = mount.clientHeight || 1;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        // Reaplica o DPR: pode mudar ao arrastar p/ outro monitor ou no zoom
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
        renderer.setSize(w, h);
      });
      ro.observe(mount);

      requestAnimationFrame(() => {
        mount.style.opacity = '1';
      });

      cleanup = () => {
        io.disconnect();
        ro.disconnect();
        window.removeEventListener('pointermove', onPointer);
        if (raf) cancelAnimationFrame(raf);
        dust.geo.dispose();
        dust.mat.dispose();
        orbs.geo.dispose();
        orbs.mat.dispose();
        texture.dispose();
        renderer.dispose();
        renderer.domElement.remove();
      };
    }).catch((err: unknown) => {
      // Fundo puramente decorativo: sem o chunk (deploy novo) ou sem WebGL,
      // degrada em silêncio para o fundo CSS do hero (contêiner fica opacity-0).
      if (import.meta.env.DEV) console.warn('[ThreeHeroBackground] desativado:', err);
    });

    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, []);

  return (
    <div
      ref={mountRef}
      aria-hidden
      className={cn('pointer-events-none opacity-0 transition-opacity duration-1000', className)}
    />
  );
}
