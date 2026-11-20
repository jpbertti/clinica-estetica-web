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
export const COLOR_BG_CARD = '#FAF9F6';

export const COLOR_INK = '#2B2B2B';
export const COLOR_INK_MUTED = '#6E8F7B';
export const COLOR_DIVIDER = '#E0E0E0';
