// Aba "Comissões" do financeiro (item 11.1.5): escolhe a profissional e o
// período, vê os atendimentos pagos e os produtos vendidos com comissão ainda
// não paga, e fecha (forma e data). Embaixo, os fechamentos da clínica, com o
// recibo em PDF e desfazer.
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Undo2 } from 'lucide-react';
import { comissoesRepo, type FechamentoComissao, type ItemComissao } from '@/repositories/comissoes';
import { professionalsRepo } from '@/repositories/professionals';
import { useAppConfig } from '@/stores/appConfig';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/dialogs/Modal';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { EmptyState } from '@/components/common/EmptyState';
import { moeda, parseData } from '@/utils/format';
import { humanizeError } from '@/lib/errors';
import { useI18n, useT } from '@/i18n';
import { FORMAS_DESPESA, hojeLocal, limitesDoMes } from './despesas';
import { ReciboComissaoPrint } from './ReciboComissaoPrint';
import { useRecibo } from './useRecibo';
import { iconeSistema } from '@/components/icons/IconeSistema';

const ComissaoAtendimentos = iconeSistema('comissao-atendimentos');
const Correto = iconeSistema('correto');
const Recibo = iconeSistema('recibo');

export function ComissoesFechamento({ clinicaId }: { clinicaId: string }) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const qc = useQueryClient();
  const { nomeComercial, logoUrl } = useAppConfig();
  const mesAtual = limitesDoMes(hojeLocal().slice(0, 7));
  const [prof, setProf] = useState('');
  const [inicio, setInicio] = useState(mesAtual.inicio);
  const [fim, setFim] = useState(mesAtual.fim);
  const [fechando, setFechando] = useState(false);
  const [forma, setForma] = useState('pix');
  const [data, setData] = useState(hojeLocal());
  const [obs, setObs] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [desfazendo, setDesfazendo] = useState<FechamentoComissao | null>(null);
  const { recibo, abrir: abrirRecibo } = useRecibo();

  const periodoOk = !!inicio && !!fim && inicio <= fim;
  const { data: profissionais = [] } = useQuery({
    queryKey: ['financeiro', 'comissoes', 'profissionais', clinicaId],
    queryFn: () => professionalsRepo.listClinicPublic(clinicaId),
  });
  const { data: itens = [], isFetching: carregandoItens } = useQuery({
    queryKey: ['financeiro', 'comissoes', 'a-pagar', clinicaId, prof, inicio, fim],
    enabled: !!prof && periodoOk,
    queryFn: () => comissoesRepo.aPagar(clinicaId, prof, inicio, fim),
  });
  const { data: fechamentos = [] } = useQuery({
    queryKey: ['financeiro', 'comissoes', 'fechamentos', clinicaId],
    queryFn: () => comissoesRepo.fechamentos(clinicaId),
  });
  const total = itens.reduce((s, i) => s + i.comissao, 0);
  const dia = (iso: string) => parseData(iso.slice(0, 10)).toLocaleDateString(lang, { day: '2-digit', month: '2-digit', year: 'numeric' });

  const atualizar = () => qc.invalidateQueries({ queryKey: ['financeiro'] });

  const fechar = async () => {
    setSalvando(true);
    try {
      await comissoesRepo.fechar({ clinicaId, profissionalId: prof, inicio, fim, forma, data, observacao: obs });
      toast.success(t('financeiro.comFechada'));
      setFechando(false);
      setObs('');
      await atualizar();
    } catch (e) {
      toast.error(humanizeError(e));
    } finally {
      setSalvando(false);
    }
  };

  const desfazer = async () => {
    if (!desfazendo) return;
    setSalvando(true);
    try {
      await comissoesRepo.desfazer(desfazendo.id);
      toast.success(t('financeiro.comDesfeita'));
      setDesfazendo(null);
      await atualizar();
    } catch (e) {
      toast.error(humanizeError(e));
    } finally {
      setSalvando(false);
    }
  };

  const linhaItem = (i: ItemComissao, n: number) => (
    <li key={`${i.origem}-${i.id ?? n}`} className="flex items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-ink">{i.descricao ?? t(`financeiro.comOrigem.${i.origem}`)}</p>
        <p className="truncate text-xs text-ink-muted">
          {[dia(i.data), i.cliente, t(`financeiro.comOrigem.${i.origem}`)].filter(Boolean).join(' · ')}
        </p>
      </div>
      <div className="shrink-0 text-right">
        <p className="num text-sm font-semibold text-ink">{moeda(i.comissao)}</p>
        <p className="num text-xs text-ink-muted">{t('financeiro.comSobre', { valor: moeda(i.valorBase) })}</p>
      </div>
    </li>
  );

  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-4">
        <div className="grid gap-3 rounded-2xl bg-bg-card p-4 shadow-card sm:grid-cols-3">
          <div>
            <label className="label" htmlFor="com-prof">{t('comum.profissional')}</label>
            <select id="com-prof" className="input-field" value={prof} onChange={(e) => setProf(e.target.value)}>
              <option value="">{t('financeiro.comEscolha')}</option>
              {profissionais.map((p) => (
                <option key={p.id} value={p.id}>{p.nomeCompleto}</option>
              ))}
            </select>
          </div>
          <Input label={t('financeiro.comDe')} type="date" value={inicio} max={fim} onChange={(e) => setInicio(e.target.value)} />
          <Input label={t('financeiro.comAte')} type="date" value={fim} min={inicio} onChange={(e) => setFim(e.target.value)} />
        </div>

        {!prof ? (
          <p className="text-sm text-ink-muted">{t('financeiro.comEscolhaDica')}</p>
        ) : carregandoItens ? (
          <div className="skeleton h-24 rounded-2xl" aria-busy="true" />
        ) : itens.length === 0 ? (
          <EmptyState
            variant="compact"
            icon={<ComissaoAtendimentos />}
            title={t('financeiro.comNada')}
            description={t('financeiro.comNadaTexto')}
          />
        ) : (
          <>
            <ul aria-label={t('financeiro.comAPagar')} className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
              {itens.map(linhaItem)}
            </ul>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-bg-card p-4 shadow-card">
              <div data-testid="comissao-total">
                <p className="text-sm text-ink-muted">{t('financeiro.comTotalAPagar', { n: itens.length })}</p>
                <p className="num font-display text-2xl font-bold text-primary">{moeda(total)}</p>
              </div>
              <Button leftIcon={<Correto />} onClick={() => setFechando(true)} className="w-full sm:w-auto">
                {t('financeiro.comFechar')}
              </Button>
            </div>
          </>
        )}
      </section>

      <section>
        <h2 className="mb-3 font-display text-xl font-bold text-primary md:text-2xl">{t('financeiro.comFechamentos')}</h2>
        {fechamentos.length === 0 ? (
          <p className="text-sm text-ink-muted">{t('financeiro.comSemFechamentos')}</p>
        ) : (
          <ul aria-label={t('financeiro.comFechamentos')} className="flex flex-col gap-3">
            {fechamentos.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-bg-card p-4 shadow-card">
                <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
                  <p className="truncate font-semibold text-primary">{f.profissionalNome}</p>
                  <p className="text-sm text-ink-muted">{t('financeiro.comPeriodoDe', { de: dia(f.inicio), ate: dia(f.fim) })}</p>
                  <p className="text-xs text-ink-muted">
                    {t('financeiro.comPagoEm', { data: dia(f.pagoEm), forma: t(`formaPagamento.${f.forma}`) })}
                  </p>
                </div>
                {/* No celular, valor e ações numa segunda linha */}
                <div className="flex w-full flex-wrap items-center justify-between gap-2 sm:w-auto">
                <span className="num font-bold text-ink">{moeda(f.total)}</span>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" leftIcon={<Recibo className="h-4 w-4" />} onClick={() => abrirRecibo(f)}>
                    {t('financeiro.comRecibo')}
                  </Button>
                  <Button size="sm" variant="text" leftIcon={<Undo2 className="h-4 w-4" />} onClick={() => setDesfazendo(f)}>
                    {t('financeiro.desfazer')}
                  </Button>
                </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Modal
        open={fechando}
        onClose={() => setFechando(false)}
        title={t('financeiro.comFecharTitulo')}
        subtitle={`${profissionais.find((p) => p.id === prof)?.nomeCompleto ?? ''} · ${moeda(total)}`}
        icon={<Correto />}
        footer={
          <div className="grid grid-cols-2 gap-2">
            <Button variant="cancel" onClick={() => setFechando(false)} disabled={salvando}>{t('comum.cancelar')}</Button>
            <Button onClick={fechar} loading={salvando} disabled={!data || data > hojeLocal()}>{t('financeiro.comConfirmar')}</Button>
          </div>
        }
      >
        <div className="flex flex-col gap-4">
          <p className="text-sm text-ink-muted">{t('financeiro.comFecharTexto', { de: dia(inicio), ate: dia(fim) })}</p>
          <div>
            <label className="label" htmlFor="com-forma">{t('financeiro.forma')}</label>
            <select id="com-forma" className="input-field" value={forma} onChange={(e) => setForma(e.target.value)}>
              {FORMAS_DESPESA.map((f) => (
                <option key={f} value={f}>{t(`formaPagamento.${f}`)}</option>
              ))}
            </select>
          </div>
          <Input label={t('financeiro.dataPagamento')} type="date" max={hojeLocal()} value={data} onChange={(e) => setData(e.target.value)} />
          <Input label={t('financeiro.observacao')} value={obs} maxLength={500} hint={t('formulario.optional')} onChange={(e) => setObs(e.target.value)} />
        </div>
      </Modal>

      <ConfirmDialog
        open={!!desfazendo}
        variant="danger"
        title={t('financeiro.comDesfazerTitulo')}
        message={t('financeiro.comDesfazerTexto')}
        confirmLabel={t('financeiro.comDesfazerConfirmar')}
        loading={salvando}
        onConfirm={desfazer}
        onCancel={() => setDesfazendo(null)}
      />

      {recibo && (
        <ReciboComissaoPrint fechamento={recibo.fechamento} itens={recibo.itens} clinicaNome={nomeComercial} logoUrl={logoUrl} />
      )}
    </div>
  );
}
