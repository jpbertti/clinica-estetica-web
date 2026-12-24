// Pagar uma despesa: forma e data (hoje ou antes). Em dinheiro, com o caixa
// aberto e a permissão de caixa, pode sair do caixa: aí a data é agora e o
// valor aparece no caixa como saída.
import { useState } from 'react';
import { Modal } from '@/components/dialogs/Modal';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ToggleTrack } from '@/components/ui/Toggle';
import { moeda } from '@/utils/format';
import { useT } from '@/i18n';
import { FORMAS_DESPESA, hojeLocal, type Despesa } from './despesas';
import { iconeSistema } from '@/components/icons/IconeSistema';

const Correto = iconeSistema('correto');

export function PagarDespesaModal({
  despesa,
  podeSairDoCaixa,
  salvando,
  onConfirmar,
  onFechar,
}: {
  despesa: Despesa;
  /** Há caixa aberto e quem paga tem permissão de caixa. */
  podeSairDoCaixa: boolean;
  salvando: boolean;
  onConfirmar: (p: { data: string; forma: string; doCaixa: boolean }) => void;
  onFechar: () => void;
}) {
  const t = useT();
  const hoje = hojeLocal();
  const [forma, setForma] = useState<string>(despesa.forma ?? 'pix');
  const [data, setData] = useState(hoje);
  const [doCaixaMarcado, setDoCaixa] = useState(false);
  const mostraCaixa = podeSairDoCaixa && forma === 'dinheiro';
  const doCaixa = mostraCaixa && doCaixaMarcado;
  const dataOk = doCaixa || (!!data && data <= hoje);

  return (
    <Modal
      open
      onClose={onFechar}
      title={t('financeiro.pagarTitulo')}
      subtitle={`${despesa.titulo} · ${moeda(despesa.valor)}`}
      icon={<Correto />}
      footer={
        <div className="grid grid-cols-2 gap-2">
          <Button variant="cancel" onClick={onFechar} disabled={salvando}>
            {t('comum.cancelar')}
          </Button>
          <Button onClick={() => onConfirmar({ data, forma, doCaixa })} loading={salvando} disabled={!dataOk}>
            {t('financeiro.confirmarPagamento')}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <div>
          <label className="label" htmlFor="pagar-forma">{t('financeiro.forma')}</label>
          <select id="pagar-forma" className="input-field" value={forma} onChange={(e) => setForma(e.target.value)}>
            {FORMAS_DESPESA.map((f) => (
              <option key={f} value={f}>{t(`formaPagamento.${f}`)}</option>
            ))}
          </select>
        </div>

        {mostraCaixa && (
          <button
            type="button"
            role="switch"
            aria-checked={doCaixaMarcado}
            onClick={() => setDoCaixa(!doCaixaMarcado)}
            className="anim-swap flex w-full items-center gap-3 rounded-2xl bg-bg p-4 text-left"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-base font-semibold text-primary">{t('financeiro.doCaixa')}</span>
              <span className="block text-sm text-ink-muted">{t('financeiro.doCaixaDica')}</span>
            </span>
            <ToggleTrack checked={doCaixaMarcado} />
          </button>
        )}

        {!doCaixa && (
          <Input
            label={t('financeiro.dataPagamento')}
            type="date"
            max={hoje}
            value={data}
            onChange={(e) => setData(e.target.value)}
            error={data && data > hoje ? t('financeiro.erroDataFutura') : undefined}
          />
        )}
      </div>
    </Modal>
  );
}
