/**
 * Mapa de nomes de ícone (compatível com strings salvas pelo Flutter no
 * campo `categorias.icone_url`) para componentes lucide-react.
 *
 * O campo `iconeUrl` pode armazenar:
 *  - uma URL `http(s)://...` → renderizada como `<img>`
 *  - um nome de ícone do mapa abaixo → renderizado como o ícone correspondente
 *  - null/undefined/desconhecido → cai no `fallback`
 */
import type { LucideIcon } from 'lucide-react';
import {
  Brush,
  Droplet,
  Flower2,
  Folder,
  HandHeart,
  Heart,
  Scissors,
  ShieldCheck,
  Smile,
  Sparkles,
} from 'lucide-react';

export const CATEGORY_ICONS: Record<string, LucideIcon> = {
  spa: Flower2,
  face: Smile,
  face_retouching_natural: Smile,
  brush: Brush,
  content_cut: Scissors,
  auto_awesome: Sparkles,
  water_drop: Droplet,
  favorite: Heart,
  health_and_safety: ShieldCheck,
  sentiment_very_satisfied: Smile,
  clean_hands: HandHeart,
};

export const CATEGORY_ICON_KEYS = Object.keys(CATEGORY_ICONS);

export const isHttpUrl = (v: string | null | undefined) =>
  !!v && /^https?:\/\//i.test(v.trim());

/** O valor salvo é uma imagem: URL enviada ou caminho da biblioteca (`/icons/...`). */
export const ehImagemDeIcone = (v: string | null | undefined) =>
  isHttpUrl(v) || (!!v && v.trim().startsWith('/icons/'));

/**
 * Resolve `iconeUrl` em (a) `<img>` quando é URL ou ícone da biblioteca, (b) ícone
 * antigo do mapa (categorias salvas antes da biblioteca), ou (c) fallback.
 */
export function CategoryIcon({
  iconeUrl,
  className = 'h-5 w-5',
  fallback,
}: {
  iconeUrl?: string | null;
  className?: string;
  fallback?: React.ReactNode;
}) {
  if (iconeUrl) {
    if (ehImagemDeIcone(iconeUrl)) {
      return <img loading="lazy" decoding="async" src={iconeUrl} alt="" className="h-full w-full object-cover" />;
    }
    const key = iconeUrl.replace(/^icon:/, '').trim();
    const Cmp = CATEGORY_ICONS[key];
    if (Cmp) return <Cmp className={className} />;
  }
  return <>{fallback ?? <Folder className={className} />}</>;
}
