// Aba "A receber" do financeiro (item 11.1.2): o que as clientes devem, com o
// total no topo. "Receber" abre a ficha da cliente, onde o caixa recebe o
// atendimento ou o pacote (o mesmo caminho de hoje).
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { aReceberRepo, type AReceber, type SituacaoAReceber } from '@/repositories/aReceber';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/Button';
import { moeda, parseData } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useI18n, useT } from '@/i18n';
import { iconeSistema } from '@/components/icons/IconeSistema';

const Dinheiro = iconeSistema('dinheiro');

const COR: Record<SituacaoAReceber, string> = {
  atendido_sem_pagamento: 'bg-status-error-light text-status-error',
  sinal_pago: 'bg-soft-gold text-accent',
  pacote_em_aberto: 'bg-status-warning-light text-status-warning',
};

export function AReceberLista({ clinicaId, base }: { clinicaId: string; base: string }) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const navigate = useNavigate();
  const { data: lista = [], isLoading } = useQuery({
    queryKey: ['financeiro', 'a-receber', clinicaId],
    queryFn: () => aReceberRepo.daClinica(clinicaId),
  });
  const total = lista.reduce((s, r) => s + r.saldo, 0);
  // Dia e mês; o ano só quando não é o atual (cabe numa linha no celular).
  const dia = (iso: string) => {
    const d = parseData(iso);
    const outroAno = d.getFullYear() !== new Date().getFullYear();
    return d.toLocaleDateString(lang, { day: '2-digit', month: '2-digit', ...(outroAno ? { year: 'numeric' } : {}) });
  };

  if (isLoading) {
    return (
      <div className="space-y-3" aria-busy="true">
        {Array.from({ length: 3 }).map((_, i) => <div key={i} className="skeleton h-20 rounded-2xl" />)}
      </div>
    );
  }
  if (lista.length === 0) {
    return (
      <EmptyState
        icon={<Dinheiro />}
        title={t('financeiro.receberVazioTitulo')}
        description={t('financeiro.receberVazioTexto')}
      />
    );
  }

  const item = (r: AReceber) => (
    <li key={`${r.origem}-${r.id}`} className="flex items-center gap-3 rounded-2xl bg-bg-card p-4 shadow-card">
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold text-primary">{r.clienteNome ?? t('comum.cliente')}</p>
        <p className="truncate text-sm text-ink-muted">
          {[r.descricao, dia(r.data)].filter(Boolean).join(' · ')}
        </p>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-xs">
          <span className={cn('rounded-full px-2 py-0.5 font-semibold', COR[r.situacao])}>
            {t(`financeiro.receber.${r.situacao}`)}
          </span>
          {r.situacao === 'sinal_pago' && (
            <span className="text-ink-muted">{t('financeiro.sinalPago', { valor: moeda(r.valorPago) })}</span>
          )}
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-2">
        <span className="num font-bold text-ink">{moeda(r.saldo)}</span>
        {r.clienteId && (
          <Button size="sm" variant="outline" onClick={() => navigate(`${base}/clientes/${r.clienteId}`)}>
            {t('financeiro.receberAcao')}
          </Button>
        )}
      </div>
    </li>
  );

  return (
    <div className="flex flex-col gap-6">
      <div data-testid="a-receber-total" className="rounded-2xl bg-bg-card p-4 shadow-card sm:max-w-xs">
        <p className="text-sm text-ink-muted">{t('financeiro.receberTotal')}</p>
        <p className="num mt-1 text-xl font-bold text-primary md:text-2xl">{moeda(total)}</p>
        <p className="mt-1 text-xs text-ink-muted">{t('financeiro.receberQuantos', { n: lista.length })}</p>
      </div>
      <ul aria-label={t('financeiro.abaReceber')} className="flex flex-col gap-3">
        {lista.map(item)}
      </ul>
      <p className="text-xs text-ink-muted">{t('financeiro.receberDica')}</p>
    </div>
  );
}
