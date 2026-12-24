// Conteúdo da tela de Aniversários (12.3): quem faz aniversário hoje,
// na semana, no mês ou no próximo mês, com a idade, a última visita e se os
// parabéns já saíram neste ano. "Mandar parabéns" cria o cupom de presente (só
// da cliente) e manda pelo WhatsApp ou pelo app. O presente e os textos ficam
// no botão "Presente de aniversário" (só o admin grava).
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Gift, PartyPopper } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { EmptyState } from '@/components/common/EmptyState';
import { FiltroChips, ItemCard, ItemDado, ItemGrid } from '@/components/common/ItemCard';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { dataBR } from '@/utils/format';
import { humanizeError } from '@/lib/errors';
import { useI18n, useT } from '@/i18n';
import { hojeLocal } from '@/features/aniversarios/nascimento';
import { aniversariosRepo } from '@/repositories/aniversarios';
import {
  CONFIG_ANIVERSARIO_PADRAO,
  PERIODOS,
  intervaloDoPeriodo,
  jaEnviado,
  textoPresente,
  type Aniversariante,
  type ConfigAniversario,
  type PeriodoAniversario,
} from './aniversarios';
import { ParabensModal } from './ParabensModal';
import { PresenteAniversarioModal } from './PresenteAniversarioModal';

const CalendarioAgendar = iconeSistema('calendario-agendar');
const Presente = iconeSistema('presente');
const Aniversario = iconeSistema('aniversario');

export function AbaAniversariantes({
  clinicaId,
  base,
  isAdmin,
}: {
  clinicaId: string;
  base: '/admin' | '/profissional';
  isAdmin: boolean;
}) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const hoje = hojeLocal();
  const [periodo, setPeriodo] = useState<PeriodoAniversario>('semana');
  const [escolhida, setEscolhida] = useState<Aniversariante | null>(null);
  const [presenteAberto, setPresenteAberto] = useState(false);
  const [salvando, setSalvando] = useState(false);

  const { de, ate } = intervaloDoPeriodo(periodo, hoje);
  const { data: lista = [], isLoading } = useQuery({
    queryKey: ['aniversarios', 'lista', clinicaId, de, ate],
    queryFn: () => aniversariosRepo.lista(clinicaId, de, ate),
  });
  const { data: semData = 0 } = useQuery({
    queryKey: ['aniversarios', 'semData', clinicaId],
    queryFn: () => aniversariosRepo.semData(clinicaId),
  });
  const { data: config = CONFIG_ANIVERSARIO_PADRAO } = useQuery({
    queryKey: ['aniversarios', 'config', clinicaId],
    queryFn: () => aniversariosRepo.config(clinicaId),
  });

  const dia = (iso: string) => dataBR(iso.slice(0, 10), lang);
  const diaSemana = (iso: string) => {
    const x = new Date(`${iso}T12:00:00`).toLocaleDateString(lang, { weekday: 'short', day: '2-digit', month: '2-digit' });
    return x.charAt(0).toLocaleUpperCase(lang) + x.slice(1);
  };

  const salvarPresente = async (c: ConfigAniversario) => {
    setSalvando(true);
    try {
      await aniversariosRepo.salvarConfig(clinicaId, c);
      toast.success(t('aniversarios.presenteSalvo'));
      setPresenteAberto(false);
      await qc.invalidateQueries({ queryKey: ['aniversarios', 'config'] });
    } catch (e) {
      toast.error(humanizeError(e));
    } finally {
      setSalvando(false);
    }
  };

  const agendar = (a: Aniversariante) =>
    navigate(base === '/profissional' ? '/profissional/novo-agendamento' : '/admin/agendamentos/novo', {
      state: { waitlist: { clienteId: a.clienteId, clienteNome: a.nome, servicoId: null } },
    });

  const cartao = (a: Aniversariante) => {
    const ehHoje = a.aniversario === hoje;
    const enviado = jaEnviado(a);
    return (
      <ItemCard
        key={a.clienteId}
        titulo={a.nome}
        onAbrir={() => navigate(`${base}/clientes/${a.clienteId}`)}
        rotuloAbrir={t('retornos.abrirCliente', { nome: a.nome })}
        selos={
          ehHoje ? (
            <Badge tone="success">{t('aniversarios.hoje')}</Badge>
          ) : enviado ? (
            <Badge tone="neutral">{t('aniversarios.enviado')}</Badge>
          ) : undefined
        }
        rodape={
          <>
            <div className="grid min-w-0 flex-1 grid-cols-2 gap-3">
              <ItemDado rotulo={t('aniversarios.aniversario')} valor={diaSemana(a.aniversario)} />
              <ItemDado rotulo={t('aniversarios.ultimaVisita')} valor={a.ultimaVisita ? dia(a.ultimaVisita) : t('aniversarios.nuncaVeio')} />
            </div>
            <div className="relative z-10 flex w-full flex-wrap gap-2">
              <Button size="sm" variant={enviado ? 'outline' : 'primary'} leftIcon={<PartyPopper className="h-4 w-4" />} onClick={() => setEscolhida(a)}>
                {enviado ? t('aniversarios.verParabens') : t('aniversarios.mandar')}
              </Button>
              <Button size="sm" variant="outline" leftIcon={<CalendarioAgendar />} onClick={() => agendar(a)}>
                {t('retornos.agendar')}
              </Button>
            </div>
          </>
        }
      >
        <p>{ehHoje ? t('aniversarios.fazHoje', { idade: a.idade }) : t('aniversarios.vaiFazer', { idade: a.idade })}</p>
        {a.cupomCodigo && <p className="truncate">{t('aniversarios.cupomEnviado', { codigo: a.cupomCodigo })}</p>}
        {enviado && (
          <p>
            {a.whatsappEm && a.appEm
              ? t('aniversarios.enviadoAmbos')
              : a.appEm
                ? t('aniversarios.enviadoApp', { data: dia(a.appEm) })
                : t('aniversarios.enviadoWhats', { data: dia(a.whatsappEm as string) })}
          </p>
        )}
        {!a.recebeApp && <p>{t('retornos.naoRecebe')}</p>}
      </ItemCard>
    );
  };

  const resumoPresente = config.presenteAtivo
    ? t('aniversarios.presenteLigado', {
        presente: textoPresente(config.presenteTipo, config.presenteValor),
        dias: config.presenteDias,
      })
    : t('aniversarios.presenteDesligado');

  return (
    <>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-center gap-2 text-sm text-ink-muted">
          <Gift className="h-4 w-4 shrink-0" aria-hidden />
          {resumoPresente}
        </p>
        <Button size="sm" variant="outline" leftIcon={<Presente />} onClick={() => setPresenteAberto(true)}>
          {t('aniversarios.presenteBotao')}
        </Button>
      </div>

      <div className="mb-4">
        <FiltroChips
          valor={periodo}
          onChange={setPeriodo}
          opcoes={PERIODOS.map((p) => ({ key: p, label: t(`aniversarios.periodo.${p}`) }))}
        />
      </div>

      {semData > 0 && (
        <p className="mb-4 rounded-2xl bg-bg-card p-3 text-sm text-ink-muted shadow-card">
          {semData === 1 ? t('aniversarios.semDataUm') : t('aniversarios.semDataN', { n: semData })}
        </p>
      )}

      {isLoading ? (
        <p className="py-10 text-center text-ink-muted">{t('comum.loading')}</p>
      ) : lista.length === 0 ? (
        <EmptyState icon={<Aniversario />} title={t('aniversarios.vazioTitulo')} description={t('aniversarios.vazioTexto')} />
      ) : (
        <ItemGrid>{lista.map(cartao)}</ItemGrid>
      )}

      <ParabensModal
        key={escolhida?.clienteId ?? 'nenhuma'}
        clinicaId={clinicaId}
        cliente={escolhida}
        config={config}
        onFechar={() => setEscolhida(null)}
        onEnviado={() => qc.invalidateQueries({ queryKey: ['aniversarios'] })}
      />
      <PresenteAniversarioModal
        aberto={presenteAberto}
        config={config}
        podeEditar={isAdmin}
        salvando={salvando}
        onFechar={() => setPresenteAberto(false)}
        onSalvar={salvarPresente}
      />
    </>
  );
}
