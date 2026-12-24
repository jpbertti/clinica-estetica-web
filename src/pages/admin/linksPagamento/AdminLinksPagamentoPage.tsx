// Links de pagamento (item 14.3). Abas Aguardando, Pagos e Encerrados
// (vencidos, cancelados e estornados). Cada cartão mostra quem paga, o valor e
// o prazo; o link aberto tem "Enviar no WhatsApp" com o texto pronto. Quem tem
// Financeiro vê todos; os outros, os que criaram ou de que são a responsável
// (a RLS filtra).
import { useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/stores/auth';
import { linksPagamentoRepo, type LinkResumo } from '@/repositories/linksPagamento';
import { PageHeader } from '@/components/common/PageHeader';
import { useProfBack } from '@/components/common/ProfBackButton';
import { EmptyState } from '@/components/common/EmptyState';
import { ItemCard, ItemDado, ItemGrid } from '@/components/common/ItemCard';
import { Loading } from '@/components/common/Loading';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Tabs } from '@/components/ui/Tabs';
import { CampoBusca } from '@/components/ui/CampoBusca';
import { WhatsAppIcon } from '@/components/icons/WhatsAppIcon';
import { hojeLocal } from '@/features/financeiro/despesas';
import {
  ABAS_LINKS,
  TOM_STATUS_LINK,
  abaDoLink,
  diasEntre,
  linkCobranca,
  mensagemLink,
  statusEfetivo,
  type AbaLinks,
} from '@/features/linksPagamento/linksPagamento';
import { linkWhatsApp } from '@/utils/links';
import { dataBR, moeda } from '@/utils/format';
import { useI18n, useT } from '@/i18n';
import { iconeSistema } from '@/components/icons/IconeSistema';

const Adicionar = iconeSistema('adicionar');
const LinkPagamento = iconeSistema('link-pagamento');

const VAZIO: LinkResumo[] = [];

export default function AdminLinksPagamentoPage() {
  const navigate = useNavigate();
  const base = useLocation().pathname.startsWith('/profissional') ? '/profissional' : '/admin';
  const profBack = useProfBack();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const clinica = useAuth((s) => s.clinicasAcessiveis.find((c) => c.clinicaId === s.clinicaAtivaId));
  const [params, setParams] = useSearchParams();
  const aba: AbaLinks = (ABAS_LINKS as readonly string[]).includes(params.get('aba') ?? '')
    ? (params.get('aba') as AbaLinks)
    : 'abertos';
  const [busca, setBusca] = useState('');
  const hoje = hojeLocal();

  const { data: lista = VAZIO, isLoading } = useQuery({
    queryKey: ['linksPagamento', 'lista', clinicaAtivaId],
    enabled: !!clinicaAtivaId,
    queryFn: () => linksPagamentoRepo.listar(clinicaAtivaId as string),
  });

  const comStatus = useMemo(() => lista.map((l) => ({ ...l, status: statusEfetivo(l.status, l.validade, hoje) })), [lista, hoje]);
  const contagem = useMemo(() => {
    const c: Record<AbaLinks, number> = { abertos: 0, pagos: 0, encerrados: 0 };
    for (const l of comStatus) c[abaDoLink(l.status)]++;
    return c;
  }, [comStatus]);

  const termo = busca.trim().toLocaleLowerCase(lang);
  const visiveis = comStatus.filter(
    (l) => abaDoLink(l.status) === aba && (!termo || l.nome.toLocaleLowerCase(lang).includes(termo)),
  );

  const enviar = (l: LinkResumo) => {
    const whats = linkWhatsApp(l.telefone);
    if (!whats) return;
    const texto = mensagemLink(t('link.whatsTexto'), {
      nome: l.nome,
      clinica: clinica?.nome ?? '',
      total: moeda(l.total),
      validade: dataBR(l.validade, lang),
      link: linkCobranca(window.location.origin, l.token),
    });
    window.open(`${whats}?text=${encodeURIComponent(texto)}`, '_blank', 'noopener,noreferrer');
  };

  const prazo = (l: LinkResumo) => {
    const d = diasEntre(hoje, l.validade);
    if (d === 0) return { texto: t('link.venceHoje'), tom: 'alerta' as const };
    return { texto: t(d === 1 ? 'link.faltaDia' : 'link.faltamDias', { dias: d }), tom: d <= 2 ? ('alerta' as const) : undefined };
  };

  const cartao = (l: LinkResumo) => {
    const aberto = l.status === 'aberta';
    const p = prazo(l);
    return (
      <ItemCard
        key={l.id}
        titulo={l.nome}
        onAbrir={() => navigate(`${base}/links-pagamento/${l.id}`)}
        rotuloAbrir={t('link.abrir', { nome: l.nome })}
        apagado={l.status === 'cancelada' || l.status === 'vencida'}
        selos={
          <>
            <Badge tone={TOM_STATUS_LINK[l.status]}>{t(`link.status.${l.status}`)}</Badge>
            {l.aEntregar > 0 && (
              <Badge tone="warning">{t(l.aEntregar === 1 ? 'link.aEntregarUm' : 'link.aEntregarN', { n: l.aEntregar })}</Badge>
            )}
          </>
        }
        rodape={
          <>
            <div className="grid min-w-0 flex-1 grid-cols-2 gap-3">
              <ItemDado rotulo={t('link.total')} valor={moeda(l.total)} />
              {aberto ? (
                <ItemDado rotulo={t('link.validade')} valor={p.texto} tom={p.tom} />
              ) : l.pagoEm ? (
                <ItemDado rotulo={t('link.pagoEm')} valor={dataBR(l.pagoEm, lang)} />
              ) : (
                <ItemDado rotulo={t('link.validade')} valor={dataBR(l.validade, lang)} />
              )}
            </div>
            {aberto && l.telefone && (
              <div className="relative z-10 flex w-full flex-wrap gap-2">
                <Button size="sm" variant="outline" leftIcon={<WhatsAppIcon className="h-4 w-4" />} onClick={() => enviar(l)}>
                  {t('link.enviarWhatsapp')}
                </Button>
              </div>
            )}
          </>
        }
      >
        {l.profissionalNome && <p className="truncate">{t('link.responsavelNome', { nome: l.profissionalNome })}</p>}
        <p className="num">{t('link.criadoEm', { data: dataBR(l.criadoEm, lang) })}</p>
      </ItemCard>
    );
  };

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader
        back={profBack}
        title={t('link.titulo')}
        subtitle={t('link.subtitulo')}
        actions={
          <Button leftIcon={<Adicionar />} onClick={() => navigate(`${base}/links-pagamento/novo`)} aria-label={t('link.novo')}>
            <span className="hidden sm:inline">{t('link.novo')}</span>
          </Button>
        }
      />

      <Tabs<AbaLinks>
        className="mb-4"
        value={aba}
        onChange={(a) => setParams(a === 'abertos' ? {} : { aba: a }, { replace: true })}
        items={ABAS_LINKS.map((a) => ({ id: a, label: `${t(`link.aba.${a}`)} (${contagem[a]})` }))}
      />

      <CampoBusca className="mb-4" aria-label={t('link.buscar')} placeholder={t('link.buscar')} value={busca} onChange={setBusca} />

      {isLoading ? (
        <Loading variant="lista" />
      ) : visiveis.length === 0 ? (
        <EmptyState
          icon={<LinkPagamento />}
          title={t(termo ? 'link.vazioBusca' : `link.vazio.${aba}`)}
          description={aba === 'abertos' && !termo ? t('link.vazioTexto') : undefined}
        />
      ) : (
        <ItemGrid>{visiveis.map(cartao)}</ItemGrid>
      )}
    </div>
  );
}
