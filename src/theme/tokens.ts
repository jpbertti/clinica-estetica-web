/**
 * Tokens de UI — FONTE ÚNICA das cores usadas em estilos inline (`style={{}}`).
 * Espelham exatamente o `tailwind.config.ts`. Use estes ao invés de redefinir
 * `const COLOR_* = '#...'` em cada tela (evita divergência de paleta).
 *
 * Em markup novo, prefira as classes do Tailwind (`text-primary`, `bg-bg`,
 * `text-accent`, etc.). Os tokens abaixo são para quando precisar de inline.
 */
export const COLOR_PRIMARY = '#2F5E46';
export const COLOR_PRIMARY_600 = '#264C39';
export const COLOR_PRIMARY_700 = '#1E3C2D';

export const COLOR_ACCENT = '#C7A36B';
export const COLOR_ACCENT_LIGHT = '#F0E6D2';
/** Dourado para TEXTO sobre fundo claro ("ouro envelhecido", contraste 4,5:1 no creme).
 *  O #C7A36B fica para fios, ícones, estrelas e fundos. */
export const COLOR_ACCENT_INK = '#8A6A3B';

export const COLOR_BG = '#F6F4EF';
/** Cartão: branco em todo o app (cliente, profissional, admin e super). */
export const COLOR_BG_CARD = '#FFFFFF';

export const COLOR_INK = '#2B2B2B';
/** Texto de apoio: pelo menos 4,5:1 no creme, no branco e nos fundos suaves (ver contraste.test.ts). */
export const COLOR_INK_MUTED = '#4E6F5D';
export const COLOR_DIVIDER = 'rgb(0 0 0 / 0.12)'; // borda transparente (DESIGN.md › Bordas)
export const COLOR_INK_LIGHT = 'rgba(0,0,0,0.54)';
export const COLOR_WHITE = '#FFFFFF';
export const COLOR_SOFT_GREEN = '#E9F0EC';
export const COLOR_PRIMARY_50 = '#F2F7F4';

export const COLOR_ERROR = '#B00020';
export const COLOR_ERROR_LIGHT = '#FDECEA';
export const COLOR_WARNING = '#9A5B13';
export const COLOR_WARNING_LIGHT = '#FBF1E1';
export const COLOR_INFO = '#2F5D7C';
export const COLOR_INFO_LIGHT = '#E8EFF4';

/** Sombras (iguais às do Tailwind: `shadow-card` e `shadow-elev`). */
export const SHADOW_CARD = '0 2px 8px rgba(0,0,0,0.06)';
export const SHADOW_ELEV = '0 4px 16px rgba(0,0,0,0.08)';

/** Séries de gráfico, nesta ordem: marca primeiro, depois tons de apoio que não brigam com ela. */
/** Fluxo de caixa: entradas e saídas. Validadas (claridade, croma, daltonismo e contraste
 *  contra o cartão branco) com o validador de paleta; o verde e o dourado da marca são
 *  apagados demais para barras lado a lado. */
export const CHART_ENTRADA = '#2F7A50';
export const CHART_SAIDA = '#C08A2E';

export const CHART_PALETTE = [
  COLOR_PRIMARY, COLOR_ACCENT, '#6E8F7B', COLOR_INFO, COLOR_WARNING, COLOR_ERROR, '#6B5B95', '#3E8A84',
];

/** Cores por profissional na grade da agenda (só para diferenciar colunas e blocos). */
export const PROF_PALETTE = [
  { bg: '#E8F1FC', border: '#9DC3F0', bar: '#4A90D9', text: '#1B3A5B' }, // azul
  { bg: '#FCEFE0', border: '#F0C896', bar: '#E0922F', text: '#6B4218' }, // laranja
  { bg: '#FCE6EE', border: '#F0A9C4', bar: '#D9558A', text: '#6B2042' }, // rosa
  { bg: '#E5F5EC', border: '#A0DBB8', bar: '#3FAE6E', text: '#1B4F33' }, // verde
  { bg: '#EFEAFB', border: '#C3B4ED', bar: '#7E5BD9', text: '#37246B' }, // roxo
  { bg: '#E2F4F4', border: '#9ADCDC', bar: '#34A8A8', text: '#134949' }, // teal
  { bg: '#FCEDE6', border: '#F2B79E', bar: '#E0682F', text: '#6B2D18' }, // coral
  { bg: '#EDF0F5', border: '#B7C2D6', bar: '#5B6F95', text: '#26334D' }, // azul-cinza
] as const;
