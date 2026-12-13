import { useState, type ImgHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

/**
 * Imagem só de enfeite (o galho da capa da landing): baixa por último, com
 * prioridade baixa, e aparece num fade curto quando termina de baixar.
 *
 * Na capa da landing, o galho chegava depois do texto e virava o maior
 * elemento (LCP). Com este fade, o Chrome deixou de contá-lo e o LCP passou a
 * ser o texto (medido com npm run medir:rede-lenta; auditoria 12/12, 10.24).
 * Isso não vale para toda imagem: um fundo que ocupa a tela continua contando
 * (ex.: /clinicas). Quem precisa aparecer logo (título, foto principal) não usa
 * este componente.
 */
export function ImagemDecorativa({ className, onLoad, ...props }: ImgHTMLAttributes<HTMLImageElement>) {
  const [pronta, setPronta] = useState(false);
  return (
    <img
      alt=""
      loading="lazy"
      fetchPriority="low"
      decoding="async"
      {...props}
      className={cn('img-decorativa', pronta && 'pronta', className)}
      onLoad={(e) => {
        setPronta(true);
        onLoad?.(e);
      }}
    />
  );
}
