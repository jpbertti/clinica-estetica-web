// Aba Faltas da ficha da cliente (13.2): situação (sinal, bloqueio, liberação),
// as faltas e os cancelamentos fora do prazo com a taxa de cada um. Quem tem
// Caixa desconsidera, libera, recebe e dispensa; quem tem Financeiro manda a
// taxa num link de pagamento.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { EmptyState } from '@/components/common/EmptyState';
import { ItemCard, ItemDado, ItemGrid } from '@/components/common/ItemCard';
import { Loading } from '@/components/common/Loading';
import { Modal } from '@/components/dialogs/Modal';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Textarea';
import { faltasRepo } from '@/repositories/faltas';
import { linksPagamentoRepo } from '@/repositories/linksPagamento';
import { pagamentosRepo } from '@/repositories/pagamentos';
import { hojeLocal } from '@/features/financeiro/despesas';
import { VALIDADE_PADRAO_DIAS, somarDias } from '@/features/linksPagamento/linksPagamento';
import { useAuth } from '@/stores/auth';
import { humanizeError } from '@/lib/errors';
import { dataBR, dataHoraBR, moeda } from '@/utils/format';
import { useT } from '@/i18n';
import { ReceberTaxa } from './ReceberTaxa';
import { useSituacaoFaltas } from './useSituacaoFaltas';
import {
  MOTIVO_MAX,
  acoesDaTaxa,
  motivoValido,
  nomeItemTaxa,
  podeDesconsiderar,
  taxaEmAberto,
  type OcorrenciaFalta,
  type StatusTaxa,
} from './faltas';

const IconeFaltas = iconeSistema('calendario-cancelado');

const TOM_TAXA: Record<StatusTaxa, 'success' | 'warning' | 'neutral'> = {
  pendente: 'warning',
  quitada: 'success',
  paga: 'success',
  dispensada: 'neutral',
};

type Acao = { tipo: 'desconsiderar' | 'dispensar' | 'receber'; o: OcorrenciaFalta } | null;

export function FaltasCliente({
  clinicaId,
  clienteId,
  clienteNome,
  base,
}: {
  clinicaId: string;
  clienteId: string;
  clienteNome: string;
  /** '/admin' ou '/profissional'. */
  base: string;
}) {
  const t = useT();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const hasPermissao = useAuth((s) => s.hasPermissao);
  const podeCaixa = hasPermissao('caixa');
  const podeLink = hasPermissao('financeiro');
  const { data: situacao } = useSituacaoFaltas(clinicaId, clienteId);
  const { data: lista = [], isLoading } = useQuery({
    queryKey: ['faltas', clinicaId, clienteId, 'ocorrencias'],
    queryFn: () => faltasRepo.ocorrencias(clinicaId, clienteId),
  });
  const [acao, setAcao] = useState<Acao>(null);
  const [motivo, setMotivo] = useState('');
  const [liberando, setLiberando] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);

  const recarregar = () => qc.invalidateQueries({ queryKey: ['faltas'] });
  const abrir = (a: Acao) => {
    setMotivo('');
    setAcao(a);
  };

  const executar = async (id: string, fn: () => Promise<unknown>, ok: string, erro: string) => {
    setOcupado(id);
    try {
      await fn();
      toast.success(t(ok));
      await recarregar();
      return true;
    } catch (e) {
      toast.error(humanizeError(e, t(erro)));
      return false;
    } finally {
      setOcupado(null);
    }
  };

  const confirmarMotivo = async () => {
    if (!acao || acao.tipo === 'receber') return;
    const desconsiderar = acao.tipo === 'desconsiderar';
    if (!motivoValido(motivo, desconsiderar)) {
      toast.error(t('faltas.erro.motivo'));
      return;
    }
    const feito = await executar(
      acao.o.id,
      () => (desconsiderar ? faltasRepo.desconsiderar(acao.o.id, motivo) : faltasRepo.dispensarTaxa(acao.o.id, motivo)),
      desconsiderar ? 'faltas.desconsiderada' : 'faltas.taxaDispensada',
      'comum.saveError',
    );
    if (feito) setAcao(null);
  };

  const liberar = async () => {
    const feito = await executar('liberar', () => faltasRepo.liberar(clinicaId, clienteId), 'faltas.liberada', 'comum.saveError');
    if (feito) setLiberando(false);
  };

  // Link de pagamento com um item de valor livre; se a taxa não prender, cancela o link.
  const mandarLink = async (o: OcorrenciaFalta) => {
    setOcupado(o.id);
    try {
      const cfg = await pagamentosRepo.getConfig(clinicaId);
      if (!cfg || !cfg.ativo || cfg.provedor !== 'asaas' || !(cfg.aceitaPix || cfg.aceitaCartao)) {
        toast.error(t('link.semOnline'));
        return;
      }
      const { id } = await linksPagamentoRepo.criar({
        clinicaId,
        clienteId,
        nome: clienteNome,
        telefone: '',
        profissionalId: null,
        itens: [{ chave: 'taxa', tipo: 'livre', refId: null, nome: t(nomeItemTaxa(o.tipo)), quantidade: 1, valorUnitario: taxaEmAberto(o) }],
        aceitaPix: !!cfg.aceitaPix,
        aceitaCartao: !!cfg.aceitaCartao,
        parcelasMax: 1,
        validade: somarDias(hojeLocal(), VALIDADE_PADRAO_DIAS),
        observacoes: '',
      });
      try {
        await faltasRepo.taxaNoLink(o.id, id);
      } catch (e) {
        await linksPagamentoRepo.cancelar(id).catch(() => undefined);
        throw e;
      }
      toast.success(t('link.criado'));
      await Promise.all([recarregar(), qc.invalidateQueries({ queryKey: ['linksPagamento'] })]);
      navigate(`${base}/links-pagamento/${id}`, { state: { novo: true } });
    } catch (e) {
      toast.error(humanizeError(e, t('link.erroCriar')));
    } finally {
      setOcupado(null);
    }
  };

  if (isLoading) return <Loading variant="lista" />;

  const podeLiberar = podeCaixa && !!situacao && (situacao.bloqueada || situacao.exigeSinal);

  return (
    <div className="flex flex-col gap-4">
      {situacao && (situacao.bloqueada || situacao.exigeSinal || situacao.liberacaoVigente) && (
        <div className="flex flex-col gap-3 rounded-2xl bg-bg-card p-4 shadow-card md:flex-row md:items-center">
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-primary">
              {situacao.bloqueada ? t('faltas.situacaoBloqueada') : situacao.exigeSinal ? t('faltas.situacaoSinal') : t('faltas.situacaoLiberada')}
            </p>
            <p className="text-sm text-ink-muted">
              {situacao.liberacaoVigente && situacao.liberadaEm
                ? t('faltas.liberadaEm', { data: dataBR(situacao.liberadaEm) })
                : t('faltas.situacaoApoio')}
            </p>
          </div>
          {podeLiberar && (
            <Button variant="outline" onClick={() => setLiberando(true)}>
              {t('faltas.liberar')}
            </Button>
          )}
        </div>
      )}

      {lista.length === 0 ? (
        <EmptyState icon={<IconeFaltas />} title={t('faltas.vazio')} description={t('faltas.vazioApoio')} />
      ) : (
        <ItemGrid>
          {lista.map((o) => {
            const taxa = acoesDaTaxa(o);
            const pendente = o.taxaStatus === 'pendente' ? taxaEmAberto(o) : 0;
            const devolver = o.devolver > 0 && o.reembolsoPendente;
            return (
              <ItemCard
                key={o.id}
                titulo={o.servicoNome ?? t('comum.servico')}
                apagado={o.desconsideradaEm != null}
                selos={
                  <>
                    <Badge tone={o.tipo === 'falta' ? 'warning' : 'neutral'}>
                      {t(o.tipo === 'falta' ? 'faltas.tipoFalta' : 'faltas.tipoTardio')}
                    </Badge>
                    {o.desconsideradaEm && <Badge tone="neutral">{t('faltas.seloDesconsiderada')}</Badge>}
                    {o.taxaStatus && <Badge tone={TOM_TAXA[o.taxaStatus]}>{t(`faltas.taxaStatus.${o.taxaStatus}`)}</Badge>}
                  </>
                }
                rodape={
                  <>
                    <div className="grid min-w-0 flex-1 grid-cols-2 gap-3">
                      <ItemDado rotulo={t('faltas.taxaRotulo')} valor={o.taxaValor == null ? t('faltas.semTaxa') : moeda(o.taxaValor)} />
                      {devolver ? (
                        <ItemDado rotulo={t('faltas.devolverRotulo')} valor={moeda(o.devolver)} tom="erro" />
                      ) : (
                        <ItemDado rotulo={t('faltas.emAberto')} valor={moeda(pendente)} tom={pendente > 0 ? 'alerta' : undefined} />
                      )}
                    </div>
                    {(podeCaixa || podeLink) && (
                      <div className="flex w-full flex-wrap justify-end gap-2">
                        {podeCaixa && podeDesconsiderar(o) && (
                          <Button size="sm" variant="text" onClick={() => abrir({ tipo: 'desconsiderar', o })}>
                            {t('faltas.desconsiderar')}
                          </Button>
                        )}
                        {podeCaixa && taxa.dispensar && (
                          <Button size="sm" variant="text" onClick={() => abrir({ tipo: 'dispensar', o })}>
                            {t('faltas.dispensar')}
                          </Button>
                        )}
                        {podeLink && taxa.link && (
                          <Button size="sm" variant="outline" loading={ocupado === o.id} onClick={() => mandarLink(o)}>
                            {t('faltas.mandarLink')}
                          </Button>
                        )}
                        {podeCaixa && taxa.receber && (
                          <Button size="sm" onClick={() => abrir({ tipo: 'receber', o })}>
                            {t('faltas.receber')}
                          </Button>
                        )}
                      </div>
                    )}
                  </>
                }
              >
                <p className="num">{dataHoraBR(o.dataHora)}</p>
                {o.desconsideradaMotivo && <p>{t('faltas.motivoDesconsiderada', { motivo: o.desconsideradaMotivo })}</p>}
                {o.taxaMotivo && <p>{t('faltas.motivoDispensa', { motivo: o.taxaMotivo })}</p>}
                {taxa.aguardandoLink && <p>{t('faltas.aguardandoLink')}</p>}
                {devolver && <p className="text-status-error">{t('faltas.devolverApoio', { valor: moeda(o.devolver) })}</p>}
              </ItemCard>
            );
          })}
        </ItemGrid>
      )}

      <Modal
        open={acao?.tipo === 'desconsiderar' || acao?.tipo === 'dispensar'}
        onClose={() => setAcao(null)}
        title={t(acao?.tipo === 'dispensar' ? 'faltas.dispensarTitulo' : 'faltas.desconsiderarTitulo')}
        subtitle={acao ? `${acao.o.servicoNome ?? t('comum.servico')} · ${dataHoraBR(acao.o.dataHora)}` : undefined}
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="cancel" onClick={() => setAcao(null)} disabled={!!ocupado}>
              {t('comum.cancelar')}
            </Button>
            <Button onClick={confirmarMotivo} loading={!!ocupado}>
              {t(acao?.tipo === 'dispensar' ? 'faltas.dispensar' : 'faltas.desconsiderar')}
            </Button>
          </div>
        }
      >
        <p className="mb-3 text-sm text-ink-muted">
          {t(acao?.tipo === 'dispensar' ? 'faltas.dispensarApoio' : 'faltas.desconsiderarApoio')}
        </p>
        <Textarea
          label={t(acao?.tipo === 'dispensar' ? 'faltas.motivoOpcional' : 'faltas.motivo')}
          value={motivo}
          maxLength={MOTIVO_MAX}
          onChange={(e) => setMotivo(e.target.value)}
        />
      </Modal>

      <Modal
        open={acao?.tipo === 'receber'}
        onClose={() => setAcao(null)}
        title={t('faltas.receberTitulo')}
        subtitle={acao ? `${acao.o.servicoNome ?? t('comum.servico')} · ${dataHoraBR(acao.o.dataHora)}` : undefined}
        size="sm"
      >
        {acao?.tipo === 'receber' && <ReceberTaxa ocorrenciaId={acao.o.id} valor={taxaEmAberto(acao.o)} onRecebida={() => setAcao(null)} />}
      </Modal>

      <ConfirmDialog
        open={liberando}
        title={t('faltas.liberarTitulo')}
        message={t('faltas.liberarApoio')}
        confirmLabel={t('faltas.liberar')}
        loading={ocupado === 'liberar'}
        onConfirm={liberar}
        onCancel={() => setLiberando(false)}
      />
    </div>
  );
}
