// Na aprovação pelo link, com a clínica recebendo online: pagar online (Pix ou
// cartão, o sinal ou o total) ou na clínica. Com sinal a escolha é
// obrigatória; sem sinal, já vem marcado "na clínica".
import { Building2, CreditCard } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import type { EscolhaPagamento as Escolha } from './orcamentos';

export function EscolherPagamento({
  temSinal,
  valor,
  erro,
  onChange,
}: {
  temSinal: boolean;
  valor: Escolha | null;
  erro: boolean;
  onChange: (v: Escolha) => void;
}) {
  const t = useT();
  const opcoes: { id: Escolha; titulo: string; texto: string; Icone: typeof CreditCard }[] = [
    {
      id: 'online',
      titulo: t('orcamento.escolhaOnline'),
      texto: temSinal ? t('orcamento.escolhaOnlineTextoSinal') : t('orcamento.escolhaOnlineTexto'),
      Icone: CreditCard,
    },
    {
      id: 'clinica',
      titulo: t('orcamento.escolhaClinica'),
      texto: temSinal ? t('orcamento.pagamentoClinicaSinal') : t('orcamento.pagamentoClinica'),
      Icone: Building2,
    },
  ];
  return (
    <div>
      <p className="label" id="orcamento-escolha">{t('orcamento.escolhaTitulo')}</p>
      <div role="radiogroup" aria-labelledby="orcamento-escolha" className="grid gap-3 sm:grid-cols-2">
        {opcoes.map(({ id, titulo, texto, Icone }) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={valor === id}
            onClick={() => onChange(id)}
            className={cn(
              'press flex items-start gap-3 rounded-2xl border bg-bg-card p-4 text-left transition-colors duration-fast',
              valor === id ? 'border-primary ring-2 ring-primary/15' : 'border-divider hover:border-primary/40',
            )}
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-soft-green text-primary" aria-hidden>
              <Icone className="h-4 w-4" />
            </span>
            <span className="min-w-0">
              <span className="block font-semibold text-ink">{titulo}</span>
              <span className="block text-sm text-ink-muted">{texto}</span>
            </span>
          </button>
        ))}
      </div>
      {erro && (
        <p className="mt-2 text-sm text-status-error" role="alert">
          {t('orcamento.escolhaErro')}
        </p>
      )}
    </div>
  );
}
