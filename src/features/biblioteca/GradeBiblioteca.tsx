import { useState, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import { CampoBusca } from '@/components/ui/CampoBusca';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { buscarNaBiblioteca, type ItemBiblioteca } from './biblioteca';

/**
 * Grade da biblioteca com busca: ícones de categoria (`icone`, quadrados pequenos)
 * ou fotos de serviço (`foto`, miniaturas maiores com o nome embaixo).
 * `inicio` entra antes da lista (ex.: o botão de enviar imagem própria).
 */
export function GradeBiblioteca({
  itens,
  caminho,
  escolhido,
  onEscolher,
  tipo,
  inicio,
}: {
  itens: ItemBiblioteca[];
  caminho: (arquivo: string) => string;
  escolhido: string | null;
  onEscolher: (caminho: string) => void;
  tipo: 'icone' | 'foto';
  inicio?: ReactNode;
}) {
  const t = useT();
  const [termo, setTermo] = useState('');
  const lista = buscarNaBiblioteca(itens, termo);

  return (
    <div className="flex flex-col gap-3">
      <CampoBusca
        value={termo}
        onChange={setTermo}
        placeholder={tipo === 'icone' ? t('biblioteca.buscarIcone') : t('biblioteca.buscar')}
        aria-label={tipo === 'icone' ? t('biblioteca.buscarIcone') : t('biblioteca.buscar')}
      />
      {/* A rolagem fica numa caixa por fora: com a altura máxima na própria grade, as linhas encolhiam. */}
      <div className="max-h-80 overflow-y-auto">
      <div
        className={cn(
          'grid gap-2 p-1',
          tipo === 'icone' ? 'grid-cols-5 sm:grid-cols-6' : 'grid-cols-2 sm:grid-cols-3',
        )}
      >
        {inicio}
        {lista.map((item) => {
          const src = caminho(item.arquivo);
          const sel = escolhido === src;
          return (
            <button
              key={item.arquivo}
              type="button"
              onClick={() => onEscolher(src)}
              aria-pressed={sel}
              aria-label={item.nome}
              title={item.nome}
              className={cn(
                'relative flex flex-col overflow-hidden rounded-xl border-2 bg-bg-card text-left transition',
                sel ? 'border-accent shadow-card' : 'border-divider hover:border-accent/60',
              )}
            >
              <img
                loading="lazy"
                decoding="async"
                src={src}
                alt=""
                className={cn('w-full', tipo === 'icone' ? 'aspect-square object-contain p-1' : 'aspect-[4/3] object-cover')}
              />
              {tipo === 'foto' && <span className="truncate px-2 py-1 text-xs font-semibold text-primary">{item.nome}</span>}
              {sel && (
                <span className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-accent text-white" aria-label={t('biblioteca.escolhida')}>
                  <Check className="h-3 w-3" />
                </span>
              )}
            </button>
          );
        })}
      </div>
      </div>
      {lista.length === 0 && <p className="text-sm text-ink-muted">{t('biblioteca.nada')}</p>}
    </div>
  );
}
