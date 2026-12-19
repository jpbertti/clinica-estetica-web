// Orçamentos (item 11.2). Abas Em aberto, Aprovados, Recusados e Encerrados
// (vencidos e cancelados). Cada cartão mostra a cliente, o valor, quem fez e
// quanto falta para vencer; o enviado ainda válido tem "Lembrar no WhatsApp"
// com o texto pronto. O admin vê todos; a profissional, os dela (a RLS filtra).
// O admin liga e desliga o lembrete automático ao lado da busca.
import { useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { FileText, Plus, Search } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { orcamentosRepo, type OrcamentoResumo } from '@/repositories/orcamentos';
import { PageHeader } from '@/components/common/PageHeader';
import { useProfBack } from '@/components/common/ProfBackButton';
import { EmptyState } from '@/components/common/EmptyState';
import { ItemCard, ItemDado, ItemGrid } from '@/components/common/ItemCard';
import { Loading } from '@/components/common/Loading';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';
import { Tabs } from '@/components/ui/Tabs';
import { WhatsAppIcon } from '@/components/icons/WhatsAppIcon';
import { useFeature } from '@/features/flags/useFeature';
import { LembreteOrcamentos } from '@/features/orcamentos/LembreteOrcamentos';
import { hojeLocal } from '@/features/financeiro/despesas';
import { linkWhatsApp } from '@/utils/links';
import { dataBR, moeda } from '@/utils/format';
import { useI18n, useT } from '@/i18n';
import {
  ABAS,
  TOM_STATUS,
  abaDoStatus,
  diasParaVencer,
  linkOrcamento,
  mensagemWhatsApp,
  type AbaOrcamentos,
} from '@/features/orcamentos/orcamentos';

const VAZIO: OrcamentoResumo[] = [];

export default function AdminOrcamentosPage() {
  const navigate = useNavigate();
  const base = useLocation().pathname.startsWith('/profissional') ? '/profissional' : '/admin';
  const profBack = useProfBack();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const clinica = useAuth((s) => s.clinicasAcessiveis.find((c) => c.clinicaId === s.clinicaAtivaId));
  const { enabled: podeCriar } = useFeature('pacotes_produtos');
  const isAdmin = useAuth((s) => s.isAdmin);
  const ehAdmin = base === '/admin' && isAdmin();
  const [params, setParams] = useSearchParams();
  const aba: AbaOrcamentos = (ABAS as readonly string[]).includes(params.get('aba') ?? '')
    ? (params.get('aba') as AbaOrcamentos)
    : 'abertos';
  const [busca, setBusca] = useState('');
  const hoje = hojeLocal();

  const { data: lista = VAZIO, isLoading } = useQuery({
    queryKey: ['orcamentos', 'lista', clinicaAtivaId],
    enabled: !!clinicaAtivaId,
    queryFn: () => orcamentosRepo.listar(clinicaAtivaId as string),
  });

  const contagem = useMemo(() => {
    const c: Record<AbaOrcamentos, number> = { abertos: 0, aprovados: 0, recusados: 0, encerrados: 0 };
    for (const o of lista) c[abaDoStatus(o.status)]++;
    return c;
  }, [lista]);

  const termo = busca.trim().toLocaleLowerCase(lang);
  const visiveis = lista.filter(
    (o) => abaDoStatus(o.status) === aba && (!termo || o.clienteNome.toLocaleLowerCase(lang).includes(termo)),
  );

  const lembrar = (o: OrcamentoResumo) => {
    const base = linkWhatsApp(o.clienteTelefone);
    if (!base) return;
    const texto = mensagemWhatsApp(t('orcamento.whatsLembrete'), {
      cliente: o.clienteNome,
      clinica: clinica?.nome ?? '',
      validade: dataBR(o.validade, lang),
      total: moeda(o.total),
      link: linkOrcamento(window.location.origin, o.token),
    });
    window.open(`${base}?text=${encodeURIComponent(texto)}`, '_blank', 'noopener,noreferrer');
  };

  const prazo = (o: OrcamentoResumo) => {
    const d = diasParaVencer(o.validade, hoje);
    if (d < 0) return { texto: t('orcamento.venceu'), tom: 'alerta' as const };
    if (d === 0) return { texto: t('orcamento.venceHoje'), tom: 'alerta' as const };
    return { texto: t(d === 1 ? 'orcamento.faltaDia' : 'orcamento.faltamDias', { dias: d }), tom: d <= 3 ? ('alerta' as const) : undefined };
  };

  const cartao = (o: OrcamentoResumo) => {
    const aberto = o.status === 'enviado' || o.status === 'aguardando_pagamento';
    const p = prazo(o);
    return (
      <ItemCard
        key={o.id}
        titulo={o.clienteNome}
        onAbrir={() => navigate(`${base}/orcamentos/${o.id}`)}
        rotuloAbrir={t('orcamento.abrir', { nome: o.clienteNome })}
        apagado={o.status === 'cancelado' || o.status === 'vencido'}
        selos={
          <>
            <Badge tone={TOM_STATUS[o.status]}>{t(`orcamento.status.${o.status}`)}</Badge>
            {o.aEntregar > 0 && (
              <Badge tone="warning">
                {t(o.aEntregar === 1 ? 'orcamento.aEntregarUm' : 'orcamento.aEntregarN', { n: o.aEntregar })}
              </Badge>
            )}
          </>
        }
        rodape={
          <>
            <div className="grid min-w-0 flex-1 grid-cols-2 gap-3">
              <ItemDado rotulo={t('orcamento.total')} valor={moeda(o.total)} />
              {aberto ? (
                <ItemDado rotulo={t('orcamento.validade')} valor={p.texto} tom={p.tom} />
              ) : (
                <ItemDado rotulo={t('orcamento.validade')} valor={dataBR(o.validade, lang)} />
              )}
            </div>
            {o.status === 'enviado' && diasParaVencer(o.validade, hoje) >= 0 && o.clienteTelefone && (
              <div className="relative z-10 flex w-full flex-wrap gap-2">
                <Button size="sm" variant="outline" leftIcon={<WhatsAppIcon className="h-4 w-4" />} onClick={() => lembrar(o)}>
                  {t('orcamento.lembrarWhatsapp')}
                </Button>
              </div>
            )}
          </>
        }
      >
        {o.profissionalNome && <p className="truncate">{t('orcamento.feitoPor', { nome: o.profissionalNome })}</p>}
        <p className="num">{t('orcamento.criadoEm', { data: dataBR(o.criadoEm, lang) })}</p>
      </ItemCard>
    );
  };

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader
        back={profBack}
        title={t('orcamento.titulo')}
        subtitle={t('orcamento.subtitulo')}
        actions={
          podeCriar ? (
            <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => navigate(`${base}/orcamentos/novo`)} aria-label={t('orcamento.novo')}>
              <span className="hidden sm:inline">{t('orcamento.novo')}</span>
            </Button>
          ) : undefined
        }
      />

      <Tabs<AbaOrcamentos>
        className="mb-4"
        value={aba}
        onChange={(a) => setParams(a === 'abertos' ? {} : { aba: a }, { replace: true })}
        items={ABAS.map((a) => ({ id: a, label: `${t(`orcamento.aba.${a}`)} (${contagem[a]})` }))}
      />

      <div className="mb-4 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="md:w-full md:max-w-sm">
          <Input
            aria-label={t('orcamento.buscar')}
            placeholder={t('orcamento.buscar')}
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            leftIcon={<Search className="h-4 w-4" />}
          />
        </div>
        {ehAdmin && clinicaAtivaId && <LembreteOrcamentos clinicaId={clinicaAtivaId} />}
      </div>

      {isLoading ? (
        <Loading variant="lista" />
      ) : visiveis.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-6 w-6" />}
          title={t(termo ? 'orcamento.vazioBusca' : `orcamento.vazio.${aba}`)}
          description={aba === 'abertos' && !termo ? t('orcamento.vazioTexto') : undefined}
        />
      ) : (
        <ItemGrid>{visiveis.map(cartao)}</ItemGrid>
      )}
    </div>
  );
}
