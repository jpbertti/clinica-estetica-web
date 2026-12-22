/**
 * Vidro do topo no celular (o mesmo da barra de baixo): fundo claro translúcido,
 * borda branca e o que passa por trás desfocado. Some a partir do tablet (md).
 */
export const VIDRO_CELULAR =
  'max-md:border max-md:border-white/60 max-md:bg-bg-card/75 max-md:shadow-elev max-md:backdrop-blur-xl';

/** Faixa desfocada atrás do topo: cheia em cima e sumindo para baixo. */
export const FAIXA_TOPO = 'linear-gradient(in oklch to bottom, black 45%, transparent)';
