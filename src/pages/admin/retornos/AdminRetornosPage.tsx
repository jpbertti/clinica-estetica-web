// Retornos (12.1), clientes sumidas (12.2) e aniversariantes (12.3). Aba "Retornos do mês": quem tem o
// retorno do procedimento no mês, com os atrasados no topo. Aba "Clientes
// sumidas": quem não volta há 60, 90 ou 180 dias. Em cada cliente: WhatsApp
// (mensagem pronta), Agendar e Dispensar. Admin sempre; profissional com a
// permissão 'clientes'. O aviso automático é configurado pelo botão do topo.
// Aba "Aniversariantes": features/aniversarios/AbaAniversariantes.
import { useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { BellRing, CalendarPlus, ChevronLeft, ChevronRight, RotateCcw, Send, Undo2, X } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { WhatsAppIcon } from '@/components/icons/WhatsAppIcon';
import { retornosRepo } from '@/repositories/retornos';
import { PageHeader } from '@/components/common/PageHeader';
import { useProfBack } from '@/components/common/ProfBackButton';
import { EmptyState } from '@/components/common/EmptyState';
import { FiltroChips, ItemCard, ItemDado, ItemGrid } from '@/components/common/ItemCard';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Tabs } from '@/components/ui/Tabs';
import { dataBR, moeda } from '@/utils/format';
import { cn } from '@/lib/cn';
import { humanizeError } from '@/lib/errors';
import { useI18n, useT } from '@/i18n';
import { hojeLocal, somarMes } from '@/features/financeiro/despesas';
import {
  CONFIG_PADRAO,
  CORTES_SUMIDAS,
  diasEntre,
  filtrarRetornos,
  linkAgendar,
  montarMensagem,
  resumoRetornos,
  servicosDaLista,
  type CanalContato,
  type ClienteSumida,
  type ConfigRetornos,
  type FiltroRetorno,
  type Retorno,
  type SituacaoRetorno,
  type TipoContato,
} from '@/features/retornos/retornos';
import { MensagemRetornoModal, type PedidoMensagem } from '@/features/retornos/MensagemRetornoModal';
import { AvisoRetornoModal } from '@/features/retornos/AvisoRetornoModal';
import { AbaAniversariantes } from '@/features/aniversarios/AbaAniversariantes';
import type { TomStatus } from '@/utils/statusAgendamento';

const TOM_SITUACAO: Record<SituacaoRetorno, TomStatus> = {
  atrasado: 'warning',
  vence_logo: 'info',
  a_vencer: 'neutral',
  agendado: 'success',
  voltou: 'success',
  dispensado: 'neutral',
};

type Aba = 'retornos' | 'sumidas' | 'aniversarios';
type Pedido = PedidoMensagem & { tipo: TipoContato; agendamentoId: string };

export default function AdminRetornosPage() {
  const navigate = useNavigate();
  const base = useLocation().pathname.startsWith('/profissional') ? '/profissional' : '/admin';
  const profBack = useProfBack();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const clinica = useAuth((s) => s.clinicasAcessiveis.find((c) => c.clinicaId === s.clinicaAtivaId));
  const isAdmin = useAuth((s) => s.isAdmin)();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const abaUrl = params.get('aba');
  const aba: Aba = abaUrl === 'sumidas' || abaUrl === 'aniversarios' ? abaUrl : 'retornos';
  const hoje = hojeLocal();
  const [mes, setMes] = useState(hoje.slice(0, 7));
  const [filtro, setFiltro] = useState<FiltroRetorno>('todos');
  const [servicoId, setServicoId] = useState<string | null>(null);
  const [corte, setCorte] = useState<number>(CORTES_SUMIDAS[0]);
  const [pedido, setPedido] = useState<Pedido | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [avisoAberto, setAvisoAberto] = useState(false);
  const [salvandoAviso, setSalvandoAviso] = useState(false);

  const cId = clinicaAtivaId as string;
  const { data: retornos = [], isLoading: carregandoRetornos } = useQuery({
    queryKey: ['retornos', 'mes', clinicaAtivaId, mes],
    enabled: !!clinicaAtivaId && aba === 'retornos',
    queryFn: () => retornosRepo.doMes(cId, mes),
  });
  const { data: sumidas = [], isLoading: carregandoSumidas } = useQuery({
    queryKey: ['retornos', 'sumidas', clinicaAtivaId, corte],
    enabled: !!clinicaAtivaId && aba === 'sumidas',
    queryFn: () => retornosRepo.sumidas(cId, corte),
  });
  const { data: config = CONFIG_PADRAO } = useQuery({
    queryKey: ['retornos', 'config', clinicaAtivaId],
    enabled: !!clinicaAtivaId,
    queryFn: () => retornosRepo.config(cId),
  });

  const trocarAba = (a: Aba) => setParams(a === 'retornos' ? {} : { aba: a }, { replace: true });
  const atualizar = () => qc.invalidateQueries({ queryKey: ['retornos'] });

  const [ano, m] = mes.split('-').map(Number);
  const nomeMes = (() => {
    const x = new Date(ano, m - 1, 1).toLocaleDateString(lang, { month: 'long', year: 'numeric' });
    return x.charAt(0).toLocaleUpperCase(lang) + x.slice(1);
  })();
  const dia = (iso: string) => dataBR(iso.slice(0, 10), lang);
  const nomeCanal = (c: CanalContato | null) => (c ? t(`retornos.canal.${c}`) : '');

  const mensagem = (texto: string, nome: string, servico: string | null, data: string, servicoLink?: string | null) =>
    montarMensagem(texto, {
      cliente: nome,
      servico,
      clinica: clinica?.nome ?? '',
      data,
      link: linkAgendar(window.location.origin, clinica?.slug, servicoLink),
    });

  const pedirRetorno = (r: Retorno, via: 'whatsapp' | 'app') =>
    setPedido({
      via,
      tipo: 'retorno',
      agendamentoId: r.agendamentoId,
      nome: r.clienteNome,
      telefone: r.clienteTelefone,
      temEmail: r.clienteTemEmail,
      texto: mensagem(config.textoRetorno, r.clienteNome, r.servicoNome, dia(r.dataRetorno), r.servicoId),
    });
  const pedirSumida = (s: ClienteSumida, via: 'whatsapp' | 'app') =>
    setPedido({
      via,
      tipo: 'sumida',
      agendamentoId: s.ultimoAgendamentoId,
      nome: s.clienteNome,
      telefone: s.clienteTelefone,
      temEmail: s.clienteTemEmail,
      texto: mensagem(config.textoSumida, s.clienteNome, s.ultimoServico, dia(s.ultimaVisita)),
    });

  const enviar = async () => {
    if (!pedido) return;
    setEnviando(true);
    try {
      await retornosRepo.contatar(cId, pedido.tipo, pedido.agendamentoId, pedido.via);
      if (pedido.via === 'app') toast.success(t('retornos.enviado'));
      setPedido(null);
      await atualizar();
    } catch (e) {
      toast.error(humanizeError(e));
    } finally {
      setEnviando(false);
    }
  };

  const dispensar = async (tipo: TipoContato, agendamentoId: string, desfazer: boolean) => {
    setOcupado(agendamentoId);
    try {
      await retornosRepo.dispensar(cId, tipo, agendamentoId, desfazer);
      toast.success(desfazer ? t('retornos.desfeito') : t('retornos.dispensado'));
      await atualizar();
    } catch (e) {
      toast.error(humanizeError(e));
    } finally {
      setOcupado(null);
    }
  };

  const agendar = (clienteId: string, clienteNome: string, servico: string | null) =>
    navigate(base === '/profissional' ? '/profissional/novo-agendamento' : '/admin/agendamentos/novo', {
      state: { waitlist: { clienteId, clienteNome, servicoId: servico } },
    });

  const salvarAviso = async (c: ConfigRetornos) => {
    setSalvandoAviso(true);
    try {
      await retornosRepo.salvarConfig(cId, c);
      toast.success(t('retornos.avisoSalvo'));
      setAvisoAberto(false);
      await qc.invalidateQueries({ queryKey: ['retornos', 'config'] });
    } catch (e) {
      toast.error(humanizeError(e));
    } finally {
      setSalvandoAviso(false);
    }
  };

  const contatoLinha = (em: string | null, canal: CanalContato | null) =>
    em ? <p>{t('retornos.ultimoContato', { data: dia(em), canal: nomeCanal(canal) })}</p> : null;

  const botaoWhats = (onClick: () => void) => (
    <Button size="sm" variant="outline" leftIcon={<WhatsAppIcon className="h-4 w-4" />} onClick={onClick}>
      {t('retornos.whatsapp')}
    </Button>
  );

  const cartaoRetorno = (r: Retorno) => {
    const aberto = r.situacao === 'atrasado' || r.situacao === 'vence_logo' || r.situacao === 'a_vencer';
    const atraso = r.situacao === 'atrasado' ? diasEntre(r.dataRetorno, hoje) : 0;
    return (
      <ItemCard
        key={r.agendamentoId}
        titulo={r.clienteNome}
        onAbrir={() => navigate(`${base}/clientes/${r.clienteId}`)}
        rotuloAbrir={t('retornos.abrirCliente', { nome: r.clienteNome })}
        apagado={r.situacao === 'dispensado'}
        selos={
          <Badge tone={TOM_SITUACAO[r.situacao]}>
            {r.situacao === 'atrasado' ? t('retornos.atrasadoDias', { dias: atraso }) : t(`retornos.situacao.${r.situacao}`)}
          </Badge>
        }
        rodape={
          <>
            <div className="grid min-w-0 flex-1 grid-cols-2 gap-3">
              <ItemDado rotulo={t('retornos.feitoEm')} valor={dia(r.feitoEm)} />
              <ItemDado
                rotulo={r.situacao === 'agendado' && r.agendadoEm ? t('retornos.agendadoPara') : t('retornos.retornoEm')}
                valor={dia(r.situacao === 'agendado' && r.agendadoEm ? r.agendadoEm : r.dataRetorno)}
                tom={r.situacao === 'atrasado' ? 'alerta' : undefined}
              />
            </div>
            <div className="relative z-10 flex w-full flex-wrap gap-2">
              {aberto && r.clienteTelefone && botaoWhats(() => pedirRetorno(r, 'whatsapp'))}
              {aberto && (
                <Button size="sm" variant="outline" leftIcon={<CalendarPlus className="h-4 w-4" />} onClick={() => agendar(r.clienteId, r.clienteNome, r.servicoId)}>
                  {t('retornos.agendar')}
                </Button>
              )}
              {aberto && (
                <Button size="sm" variant="text" leftIcon={<X className="h-4 w-4" />} loading={ocupado === r.agendamentoId} onClick={() => dispensar('retorno', r.agendamentoId, false)}>
                  {t('retornos.dispensar')}
                </Button>
              )}
              {r.situacao === 'dispensado' && (
                <Button size="sm" variant="text" leftIcon={<Undo2 className="h-4 w-4" />} loading={ocupado === r.agendamentoId} onClick={() => dispensar('retorno', r.agendamentoId, true)}>
                  {t('retornos.desfazer')}
                </Button>
              )}
            </div>
          </>
        }
      >
        <p className="truncate">{r.servicoNome}</p>
        {contatoLinha(r.ultimoContatoEm, r.ultimoContatoCanal)}
        {!r.recebeRetorno && <p>{t('retornos.naoRecebe')}</p>}
      </ItemCard>
    );
  };

  const cartaoSumida = (s: ClienteSumida) => (
    <ItemCard
      key={s.clienteId}
      titulo={s.clienteNome}
      onAbrir={() => navigate(`${base}/clientes/${s.clienteId}`)}
      rotuloAbrir={t('retornos.abrirCliente', { nome: s.clienteNome })}
      selos={<Badge tone="warning">{t('retornos.semVirDias', { dias: diasEntre(s.ultimaVisita, hoje) })}</Badge>}
      rodape={
        <>
          <div className="grid min-w-0 flex-1 grid-cols-3 gap-3">
            <ItemDado rotulo={t('retornos.ultimaVisita')} valor={dia(s.ultimaVisita)} />
            <ItemDado rotulo={t('retornos.visitas')} valor={s.visitas} />
            <ItemDado rotulo={t('retornos.gasto')} valor={moeda(s.totalGasto)} />
          </div>
          <div className="relative z-10 flex w-full flex-wrap gap-2">
            {s.clienteTelefone && botaoWhats(() => pedirSumida(s, 'whatsapp'))}
            {s.recebeRetorno && (
              <Button size="sm" variant="outline" leftIcon={<Send className="h-4 w-4" />} onClick={() => pedirSumida(s, 'app')}>
                {t('retornos.enviarApp')}
              </Button>
            )}
            <Button size="sm" variant="outline" leftIcon={<CalendarPlus className="h-4 w-4" />} onClick={() => agendar(s.clienteId, s.clienteNome, null)}>
              {t('retornos.agendar')}
            </Button>
            <Button size="sm" variant="text" leftIcon={<X className="h-4 w-4" />} loading={ocupado === s.ultimoAgendamentoId} onClick={() => dispensar('sumida', s.ultimoAgendamentoId, false)}>
              {t('retornos.dispensar')}
            </Button>
          </div>
        </>
      }
    >
      {s.ultimoServico && <p className="truncate">{t('retornos.ultimoServico', { servico: s.ultimoServico })}</p>}
      {contatoLinha(s.ultimoContatoEm, s.ultimoContatoCanal)}
      {!s.recebeRetorno && <p>{t('retornos.naoRecebe')}</p>}
    </ItemCard>
  );

  const resumo = resumoRetornos(retornos, mes);
  const visiveis = filtrarRetornos(retornos, filtro, servicoId).sort((a, b) =>
    a.situacao === 'atrasado' && b.situacao !== 'atrasado' ? -1 : b.situacao === 'atrasado' && a.situacao !== 'atrasado' ? 1 : a.dataRetorno.localeCompare(b.dataRetorno),
  );
  const servicos = servicosDaLista(retornos);
  const cartoes = [
    { id: 'total', rotulo: t('retornos.kpiTotal'), valor: String(resumo.total), cor: 'text-primary' },
    { id: 'agendados', rotulo: t('retornos.kpiAgendados'), valor: String(resumo.agendados), cor: 'text-status-success' },
    { id: 'atrasados', rotulo: t('retornos.kpiAtrasados'), valor: String(resumo.atrasados), cor: resumo.atrasados > 0 ? 'text-status-warning' : 'text-ink' },
    { id: 'voltaram', rotulo: t('retornos.kpiVoltaram'), valor: `${resumo.voltaramPct}%`, cor: 'text-ink' },
  ];
  const estadoAviso = config.ativo
    ? t('retornos.avisoLigado', { dias: config.antecedenciaDias })
    : t('retornos.avisoDesligado');

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader
        back={profBack}
        title={t('aniversarios.tituloPagina')}
        subtitle={t('aniversarios.subtituloPagina')}
        actions={
          aba !== 'aniversarios' && (
            <>
              {/* Celular: só ícone, para caber na linha do título */}
              <Button variant="outline" leftIcon={<BellRing className="h-4 w-4" />} onClick={() => setAvisoAberto(true)} className="sm:hidden" aria-label={t('retornos.avisoBotao')}>
                <span className="sr-only">{t('retornos.avisoBotao')}</span>
              </Button>
              <Button variant="outline" leftIcon={<BellRing className="h-4 w-4" />} onClick={() => setAvisoAberto(true)} className="hidden sm:inline-flex">
                {t('retornos.avisoBotao')}
              </Button>
            </>
          )
        }
      />

      {aba !== 'aniversarios' && (
        <p className="-mt-2 mb-4 flex items-center gap-2 text-sm text-ink-muted">
          <span className={cn('h-2 w-2 rounded-full', config.ativo ? 'bg-status-success' : 'bg-divider')} aria-hidden />
          {estadoAviso}
        </p>
      )}

      <Tabs
        className="mb-6"
        value={aba}
        onChange={trocarAba}
        items={[
          { id: 'retornos', label: t('retornos.abaRetornos') },
          { id: 'sumidas', label: t('retornos.abaSumidas') },
          { id: 'aniversarios', label: t('aniversarios.aba') },
        ]}
      />

      {aba === 'aniversarios' && clinicaAtivaId && (
        <AbaAniversariantes clinicaId={clinicaAtivaId} base={base} isAdmin={isAdmin} />
      )}

      {aba === 'retornos' && (
        <>
          <div className="mb-6 flex items-center justify-between gap-2">
            <button type="button" className="icon-btn press" onClick={() => setMes(somarMes(mes, -1))} aria-label={t('retornos.mesAnterior')}>
              <ChevronLeft className="h-5 w-5" />
            </button>
            <p className="font-display text-xl font-bold text-primary">{nomeMes}</p>
            <button type="button" className="icon-btn press" onClick={() => setMes(somarMes(mes, 1))} aria-label={t('retornos.proximoMes')}>
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>

          <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {cartoes.map((c) => (
              <div key={c.id} data-testid={`resumo-${c.id}`} className="rounded-2xl bg-bg-card p-4 shadow-card">
                <p className="text-sm text-ink-muted">{c.rotulo}</p>
                <p className={cn('num mt-1 text-xl font-bold md:text-2xl', c.cor)}>{c.valor}</p>
              </div>
            ))}
          </div>

          <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center">
            <div className="min-w-0 flex-1">
              <FiltroChips
                valor={filtro}
                onChange={setFiltro}
                opcoes={[
                  { key: 'todos', label: t('retornos.filtroTodos') },
                  { key: 'atrasados', label: t('retornos.filtroAtrasados') },
                  { key: 'vence_logo', label: t('retornos.filtroVenceLogo') },
                  { key: 'agendados', label: t('retornos.filtroAgendados') },
                  { key: 'dispensados', label: t('retornos.filtroDispensados') },
                ]}
              />
            </div>
            {servicos.length > 1 && (
              <select
                aria-label={t('retornos.filtroServico')}
                className="input-field h-10 md:w-56"
                value={servicoId ?? ''}
                onChange={(e) => setServicoId(e.target.value || null)}
              >
                <option value="">{t('retornos.todosServicos')}</option>
                {servicos.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nome}
                  </option>
                ))}
              </select>
            )}
          </div>

          {carregandoRetornos ? (
            <p className="py-10 text-center text-ink-muted">{t('comum.loading')}</p>
          ) : visiveis.length === 0 ? (
            <EmptyState
              icon={<RotateCcw className="h-6 w-6" />}
              title={t('retornos.vazioTitulo')}
              description={t('retornos.vazioTexto')}
            />
          ) : (
            <ItemGrid>{visiveis.map(cartaoRetorno)}</ItemGrid>
          )}
        </>
      )}

      {aba === 'sumidas' && (
        <>
          <p className="mb-3 text-sm text-ink-muted">{t('retornos.sumidasExplica')}</p>
          <div className="mb-4">
            <FiltroChips
              valor={String(corte)}
              onChange={(k) => setCorte(Number(k))}
              opcoes={CORTES_SUMIDAS.map((d) => ({ key: String(d), label: t('retornos.corteDias', { dias: d }) }))}
            />
          </div>
          {carregandoSumidas ? (
            <p className="py-10 text-center text-ink-muted">{t('comum.loading')}</p>
          ) : sumidas.length === 0 ? (
            <EmptyState
              icon={<RotateCcw className="h-6 w-6" />}
              title={t('retornos.sumidasVazioTitulo')}
              description={t('retornos.sumidasVazioTexto', { dias: corte })}
            />
          ) : (
            <ItemGrid>{sumidas.map(cartaoSumida)}</ItemGrid>
          )}
        </>
      )}

      <MensagemRetornoModal
        key={pedido ? `${pedido.via}-${pedido.agendamentoId}` : 'nenhum'}
        pedido={pedido}
        enviando={enviando}
        onFechar={() => setPedido(null)}
        onEnviar={enviar}
      />
      <AvisoRetornoModal
        aberto={avisoAberto}
        config={config}
        podeEditar={isAdmin}
        salvando={salvandoAviso}
        onFechar={() => setAvisoAberto(false)}
        onSalvar={salvarAviso}
      />
    </div>
  );
}
