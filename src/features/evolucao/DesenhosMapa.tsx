// Desenhos do mapa de aplicação (item 11.3, PR D): contornos simples, próprios,
// do rosto de frente e do corpo de frente e de costas. Os pontos ficam em % do
// viewBox, então o desenho pode mudar de tamanho sem mexer nos pontos gravados.
import type { Vista } from './evolucao';

// Silhueta do corpo, igual de frente e de costas (o que muda são os detalhes).
const CORPO =
  'M92 58 L92 68 C76 70 58 74 52 86 C46 100 44 130 40 160 C37 182 32 206 30 222 L38 224 C44 206 50 184 56 160 ' +
  'L62 128 C64 150 64 170 62 190 C58 212 60 232 64 250 C66 300 70 350 72 404 L94 404 C96 350 98 300 100 262 ' +
  'C102 300 104 350 106 404 L128 404 C130 350 134 300 136 250 C140 232 142 212 138 190 C136 170 136 150 138 128 ' +
  'L144 160 C150 184 156 206 162 224 L170 222 C168 206 163 182 160 160 C156 130 154 100 148 86 C142 74 124 70 108 68 L108 58';

export function Desenho({ vista }: { vista: Vista }) {
  const contorno = 'fill-bg-card stroke-ink-muted';
  const detalhe = 'fill-none stroke-ink-muted/60';
  if (vista === 'rosto') {
    return (
      <g strokeLinecap="round" strokeLinejoin="round" className="[stroke-width:1.5]">
        <path className={detalhe} d="M78 200 L76 238 M122 200 L124 238" />
        <path className={contorno} d="M34 96 C22 92 20 124 36 128 M166 96 C178 92 180 124 164 128" />
        <path className={contorno} d="M100 18 C148 18 168 56 166 102 C164 150 140 196 100 206 C60 196 36 150 34 102 C32 56 52 18 100 18 Z" />
        <path className={detalhe} d="M46 74 C60 40 140 40 154 74" />
        <path className={detalhe} d="M62 92 Q76 84 90 90 M110 90 Q124 84 138 92" />
        <ellipse className={detalhe} cx={76} cy={104} rx={12} ry={5} />
        <ellipse className={detalhe} cx={124} cy={104} rx={12} ry={5} />
        <path className={detalhe} d="M100 108 L96 136 Q100 140 106 137" />
        <path className={detalhe} d="M82 162 Q100 154 118 162 Q100 174 82 162 Z M82 162 Q100 166 118 162" />
      </g>
    );
  }
  return (
    <g strokeLinecap="round" strokeLinejoin="round" className="[stroke-width:1.5]">
      <ellipse className={contorno} cx={100} cy={34} rx={20} ry={24} />
      <path className={contorno} d={CORPO} />
      {vista === 'corpo_frente' ? (
        <>
          <path className={detalhe} d="M74 104 Q86 112 98 106 M102 106 Q114 112 126 104" />
          <circle className={detalhe} cx={100} cy={176} r={2} />
          <path className={detalhe} d="M70 230 Q86 244 100 250 M130 230 Q114 244 100 250" />
        </>
      ) : (
        <>
          <path className={detalhe} d="M100 70 L100 236" />
          <path className={detalhe} d="M70 96 Q78 120 90 116 M130 96 Q122 120 110 116" />
          <path className={detalhe} d="M66 252 Q84 266 100 254 Q116 266 134 252" />
        </>
      )}
    </g>
  );
}
