// Cupons da clínica (item 12.8). Abas Ativos (valendo ou a começar) e
// Encerrados (vencidos, esgotados e desativados). Cada cartão mostra o código,
// o desconto, a validade e os usos; "Copiar código" no cartão. Só quem tem
// Financeiro chega aqui (a RLS também filtra).
import { useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Plus, TicketPercent } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { useAuth } from '@/stores/auth';
import { cuponsClinicaRepo, type Cupom } from '@/repositories/cuponsClinica';
import { PageHeader } from '@/components/common/PageHeader';
import { useProfBack } from '@/components/common/ProfBackButton';
import { EmptyState } from '@/components/common/EmptyState';
import { ItemCard, ItemDado, ItemGrid } from '@/components/common/ItemCard';
import { Loading } from '@/components/common/Loading';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Tabs } from '@/components/ui/Tabs';
import { CampoBusca } from '@/components/ui/CampoBusca';
import { hojeLocal } from '@/features/financeiro/despesas';
import {
  ABAS_CUPONS,
  TOM_SITUACAO_CUPOM,
  abaDoCupom,
  situacaoCupom,
  textoDesconto,
  type AbaCupons,
} from '@/features/cuponsClinica/cupons';
import { dataBR, moeda } from '@/utils/format';
import { useI18n, useT } from '@/i18n';

const Copiar = iconeSistema('copiar');

const VAZIO: Cupom[] = [];

export default function AdminCuponsPage() {
  const navigate = useNavigate();
  const base = useLocation().pathname.startsWith('/profissional') ? '/profissional' : '/admin';
  const profBack = useProfBack();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const [params, setParams] = useSearchParams();
  const aba: AbaCupons = params.get('aba') === 'encerrados' ? 'encerrados' : 'ativos';
  const [busca, setBusca] = useState('');
  const hoje = hojeLocal();

  const { data: lista = VAZIO, isLoading } = useQuery({
    queryKey: ['cuponsClinica', 'lista', clinicaAtivaId],
    enabled: !!clinicaAtivaId,
    queryFn: () => cuponsClinicaRepo.listar(clinicaAtivaId as string),
  });

  const comSituacao = useMemo(() => lista.map((c) => ({ ...c, situacao: situacaoCupom(c, c.usos, hoje) })), [lista, hoje]);
  const contagem = useMemo(() => {
    const n: Record<AbaCupons, number> = { ativos: 0, encerrados: 0 };
    for (const c of comSituacao) n[abaDoCupom(c.situacao)]++;
    return n;
  }, [comSituacao]);

  const termo = busca.trim().toLocaleLowerCase(lang);
  const visiveis = comSituacao.filter(
    (c) =>
      abaDoCupom(c.situacao) === aba &&
      (!termo || c.codigo.toLocaleLowerCase(lang).includes(termo) || (c.descricao ?? '').toLocaleLowerCase(lang).includes(termo)),
  );

  const copiar = async (codigo: string) => {
    try {
      await navigator.clipboard.writeText(codigo);
      toast.success(t('cupomClinica.codigoCopiado'));
    } catch {
      toast.error(t('checkout.copyError'));
    }
  };

  const validade = (c: Cupom) =>
    c.fim ? t('cupomClinica.ate', { data: dataBR(c.fim, lang) }) : t('cupomClinica.semFim');

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader
        back={base === '/admin' ? '/admin/configuracoes' : profBack}
        title={t('cupomClinica.titulo')}
        subtitle={t('cupomClinica.subtitulo')}
        actions={
          <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => navigate(`${base}/cupons/novo`)} aria-label={t('cupomClinica.novo')}>
            <span className="hidden sm:inline">{t('cupomClinica.novo')}</span>
          </Button>
        }
      />

      <Tabs<AbaCupons>
        className="mb-4"
        value={aba}
        onChange={(a) => setParams(a === 'ativos' ? {} : { aba: a }, { replace: true })}
        items={ABAS_CUPONS.map((a) => ({ id: a, label: `${t(`cupomClinica.aba.${a}`)} (${contagem[a]})` }))}
      />

      <CampoBusca className="mb-4" aria-label={t('cupomClinica.buscar')} placeholder={t('cupomClinica.buscar')} value={busca} onChange={setBusca} />

      {isLoading ? (
        <Loading variant="lista" />
      ) : visiveis.length === 0 ? (
        <EmptyState
          icon={<TicketPercent className="h-6 w-6" />}
          title={t(termo ? 'cupomClinica.vazioBusca' : `cupomClinica.vazio.${aba}`)}
          description={aba === 'ativos' && !termo ? t('cupomClinica.vazioTexto') : undefined}
        />
      ) : (
        <ItemGrid>
          {visiveis.map((c) => (
            <ItemCard
              key={c.id}
              titulo={<span className="num">{c.codigo}</span>}
              onAbrir={() => navigate(`${base}/cupons/${c.id}`)}
              rotuloAbrir={t('cupomClinica.abrir', { codigo: c.codigo })}
              apagado={c.situacao !== 'ativo' && c.situacao !== 'agendado'}
              selos={<Badge tone={TOM_SITUACAO_CUPOM[c.situacao]}>{t(`cupomClinica.situacao.${c.situacao}`)}</Badge>}
              rodape={
                <>
                  <div className="grid min-w-0 flex-1 grid-cols-3 gap-3">
                    <ItemDado rotulo={t('cupomClinica.desconto')} valor={textoDesconto(c.tipo, c.valor)} />
                    <ItemDado
                      rotulo={t('cupomClinica.usos')}
                      valor={c.maxUsos != null ? t('cupomClinica.usosDe', { n: c.usos, max: c.maxUsos }) : String(c.usos)}
                    />
                    <ItemDado rotulo={t('cupomClinica.descontoDado')} valor={moeda(c.descontoDado)} />
                  </div>
                  {abaDoCupom(c.situacao) === 'ativos' && (
                    <div className="relative z-10 flex w-full flex-wrap gap-2">
                      <Button size="sm" variant="outline" leftIcon={<Copiar />} onClick={() => copiar(c.codigo)}>
                        {t('cupomClinica.copiarCodigo')}
                      </Button>
                    </div>
                  )}
                </>
              }
            >
              {c.descricao && <p className="truncate">{c.descricao}</p>}
              <p className="num">
                {c.situacao === 'agendado' ? t('cupomClinica.aPartirDe', { data: dataBR(c.inicio, lang) }) : validade(c)}
              </p>
              {c.clienteNome && <p className="truncate">{t('cupomClinica.soDe', { nome: c.clienteNome })}</p>}
            </ItemCard>
          ))}
        </ItemGrid>
      )}
    </div>
  );
}
