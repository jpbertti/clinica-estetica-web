// Minhas comissões (item 11.1.5): a profissional vê os próprios fechamentos de
// comissão (período, valor, quando e como foi pago) e abre o recibo.
import { useQuery } from '@tanstack/react-query';
import { FileText } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { useAppConfig } from '@/stores/appConfig';
import { comissoesRepo } from '@/repositories/comissoes';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/Button';
import { moeda, parseData } from '@/utils/format';
import { useI18n, useT } from '@/i18n';
import { useRecibo } from '@/features/financeiro/useRecibo';
import { ReciboComissaoPrint } from '@/features/financeiro/ReciboComissaoPrint';
import { iconeSistema } from '@/components/icons/IconeSistema';

const ComissaoAtendimentos = iconeSistema('comissao-atendimentos');

export default function ProfissionalComissoesPage() {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const userId = useAuth((s) => s.userId);
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const { nomeComercial, logoUrl } = useAppConfig();
  const { recibo, abrir } = useRecibo();
  const { data: fechamentos = [], isLoading } = useQuery({
    queryKey: ['profissional', 'comissoes', clinicaAtivaId, userId],
    enabled: !!clinicaAtivaId && !!userId,
    queryFn: () => comissoesRepo.fechamentos(clinicaAtivaId as string, userId as string),
  });
  const itens = (a: number, p: number) =>
    [
      t(a === 1 ? 'financeiro.comAtend1' : 'financeiro.comAtendN', { n: a }),
      t(p === 1 ? 'financeiro.comProd1' : 'financeiro.comProdN', { n: p }),
    ].join(' · ');
  const dia = (iso: string) => parseData(iso.slice(0, 10)).toLocaleDateString(lang, { day: '2-digit', month: '2-digit', year: 'numeric' });

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader back="/profissional/perfil" title={t('financeiro.comMinhasTitulo')} subtitle={t('financeiro.comMinhasSubtitulo')} />
      {isLoading ? (
        <div className="space-y-3" aria-busy="true">
          {Array.from({ length: 3 }).map((_, i) => <div key={i} className="skeleton h-20 rounded-2xl" />)}
        </div>
      ) : fechamentos.length === 0 ? (
        <EmptyState icon={<ComissaoAtendimentos />} title={t('financeiro.comMinhasVazio')} description={t('financeiro.comMinhasVazioTexto')} />
      ) : (
        <ul aria-label={t('financeiro.comFechamentos')} className="flex flex-col gap-3">
          {fechamentos.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-bg-card p-4 shadow-card">
              <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
                <p className="font-semibold text-primary">{t('financeiro.comPeriodoDe', { de: dia(f.inicio), ate: dia(f.fim) })}</p>
                <p className="text-sm text-ink-muted">
                  {itens(f.qtdAtendimentos, f.qtdProdutos)}
                </p>
                <p className="text-xs text-ink-muted">
                  {t('financeiro.comPagoEm', { data: dia(f.pagoEm), forma: t(`formaPagamento.${f.forma}`) })}
                </p>
              </div>
              {/* No celular, valor e recibo numa segunda linha */}
              <div className="flex w-full items-center justify-between gap-3 sm:w-auto">
                <span className="num font-bold text-ink">{moeda(f.total)}</span>
                <Button size="sm" variant="outline" leftIcon={<FileText className="h-4 w-4" />} onClick={() => abrir(f)}>
                  {t('financeiro.comRecibo')}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {recibo && (
        <ReciboComissaoPrint fechamento={recibo.fechamento} itens={recibo.itens} clinicaNome={nomeComercial} logoUrl={logoUrl} />
      )}
    </div>
  );
}
