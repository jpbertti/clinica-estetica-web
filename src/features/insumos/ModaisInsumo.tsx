// Modais do insumo (item 11.4): registrar entrada (uma compra vira um lote
// novo, com validade e custo por unidade) e ajustar o estoque de um lote
// (perda, vencido, contagem). O banco confere o saldo e a validade de novo.
import { useState } from 'react';
import toast from 'react-hot-toast';
import { Modal } from '@/components/dialogs/Modal';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { Tabs } from '@/components/ui/Tabs';
import { useAuth } from '@/stores/auth';
import { insumosRepo, type Insumo, type LoteInsumo } from '@/repositories/insumos';
import { hojeLocal } from '@/features/financeiro/despesas';
import { humanizeError } from '@/lib/errors';
import { useI18n, useT } from '@/i18n';
import {
  FORNECEDOR_MAX,
  LOTE_MAX,
  MOTIVOS_AJUSTE,
  OBSERVACAO_MAX,
  custoUnitario,
  lerMotivo,
  lerNumero,
  previaEntrada,
  quantidade,
  quantidadeDoAjuste,
  validarAjuste,
  validarEntrada,
  type ErrosAjuste,
  type ErrosEntrada,
  type RascunhoAjuste,
  type RascunhoEntrada,
  type SentidoAjuste,
} from './insumos';
import { focarPrimeiroErro } from '@/lib/focarErro';

const ENTRADA: RascunhoEntrada = { embalagens: '1', valorTotal: null, lote: '', validade: '', fornecedor: '' };

export function EntradaInsumoModal({
  insumo,
  falta,
  onFechar,
  onSalvo,
}: {
  insumo: Insumo;
  /** Quanto falta no "sem lote" (positivo): a entrada cobre isso primeiro. */
  falta: number;
  onFechar: () => void;
  onSalvo: () => void;
}) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const hoje = hojeLocal();
  const podeLancar = useAuth((s) => s.hasPermissao('financeiro'));
  const [r, setR] = useState<RascunhoEntrada>(ENTRADA);
  const [erros, setErros] = useState<ErrosEntrada>({});
  const [salvando, setSalvando] = useState(false);
  const mudar = (m: Partial<RascunhoEntrada>) => {
    setR((x) => ({ ...x, ...m }));
    setErros((e) => {
      const n = { ...e };
      for (const k of Object.keys(m)) delete n[k as keyof ErrosEntrada];
      return n;
    });
  };
  const previa = previaEntrada(lerNumero(r.embalagens), insumo.conteudoEmbalagem, r.valorTotal);
  const un = insumo.unidade;

  const salvar = async () => {
    const e = validarEntrada(r, hoje);
    setErros(e);
    if (Object.values(e).some(Boolean)) return focarPrimeiroErro();
    setSalvando(true);
    try {
      await insumosRepo.registrarEntrada(insumo.id, r);
      toast.success(t('insumos.entrada.salva'));
      onSalvo();
    } catch (err) {
      toast.error(humanizeError(err, t('insumos.entrada.erro')));
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Modal
      open
      onClose={onFechar}
      title={t('insumos.entrada.titulo')}
      subtitle={insumo.nome}
      size="lg"
      footer={
        <>
          <Button variant="cancel" onClick={onFechar} disabled={salvando}>
            {t('comum.cancelar')}
          </Button>
          <Button onClick={salvar} loading={salvando}>
            {t('insumos.entrada.registrar')}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label={t('insumos.entrada.embalagens', { embalagem: insumo.embalagem ?? t('insumos.entrada.embalagemPadrao') })}
          inputMode="decimal"
          className="num"
          value={r.embalagens}
          hint={t('insumos.entrada.cadaUma', { conteudo: quantidade(insumo.conteudoEmbalagem, un, lang) })}
          error={erros.embalagens ? t(erros.embalagens) : undefined}
          onChange={(e) => mudar({ embalagens: e.target.value })}
        />
        <MoneyInput
          label={t('insumos.entrada.valorTotal')}
          value={r.valorTotal}
          onChange={(v) => mudar({ valorTotal: v })}
          error={erros.valorTotal ? t(erros.valorTotal) : undefined}
        />
        <Input
          label={`${t('insumos.entrada.lote')} · ${t('formulario.optional')}`}
          maxLength={LOTE_MAX}
          value={r.lote}
          error={erros.lote ? t(erros.lote) : undefined}
          onChange={(e) => mudar({ lote: e.target.value })}
        />
        <Input
          label={`${t('insumos.entrada.validade')} · ${t('formulario.optional')}`}
          type="date"
          min={hoje}
          value={r.validade}
          error={erros.validade ? t(erros.validade) : undefined}
          onChange={(e) => mudar({ validade: e.target.value })}
        />
        <div className="sm:col-span-2">
          <Input
            label={`${t('insumos.entrada.fornecedor')} · ${t('formulario.optional')}`}
            maxLength={FORNECEDOR_MAX}
            value={r.fornecedor}
            error={erros.fornecedor ? t(erros.fornecedor) : undefined}
            onChange={(e) => mudar({ fornecedor: e.target.value })}
          />
        </div>
        {podeLancar && (
          <div className="flex flex-col gap-3 sm:col-span-2">
            <label className="flex cursor-pointer items-start gap-2 text-base text-ink">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 accent-primary"
                checked={!!r.lancar}
                onChange={(e) => mudar({ lancar: e.target.checked, vencimento: r.vencimento || hoje })}
              />
              <span>
                {t('insumos.entrada.lancar')}
                <span className="block text-sm text-ink-muted">{t('insumos.entrada.lancarDica')}</span>
              </span>
            </label>
            {r.lancar && (
              <Input
                label={t('insumos.entrada.vencimento')}
                type="date"
                value={r.vencimento ?? hoje}
                onChange={(e) => mudar({ vencimento: e.target.value || hoje })}
              />
            )}
          </div>
        )}
      </div>
      {previa && (
        <p className="num mt-4 rounded-xl bg-soft-green p-3 text-sm text-ink" role="status">
          {previa.custoUnitario != null
            ? t('insumos.entrada.previa', { qtd: quantidade(previa.quantidade, un, lang), custo: custoUnitario(previa.custoUnitario, lang), un })
            : t('insumos.entrada.previaSemValor', { qtd: quantidade(previa.quantidade, un, lang) })}
        </p>
      )}
      {falta > 0 && (
        <p className="num mt-3 rounded-xl bg-status-warning/10 p-3 text-sm text-ink" role="note">
          {t('insumos.entrada.cobreFalta', { qtd: quantidade(falta, un, lang) })}
        </p>
      )}
    </Modal>
  );
}

export function AjusteInsumoModal({
  insumo,
  lote,
  onFechar,
  onSalvo,
}: {
  insumo: Insumo;
  lote: LoteInsumo;
  onFechar: () => void;
  onSalvo: () => void;
}) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const [r, setR] = useState<RascunhoAjuste>({ sentido: 'saida', quantidade: '', motivo: 'perda', observacao: '' });
  const [erros, setErros] = useState<ErrosAjuste>({});
  const [salvando, setSalvando] = useState(false);
  const mudar = (m: Partial<RascunhoAjuste>) => {
    setR((x) => ({ ...x, ...m }));
    setErros({});
  };
  const un = insumo.unidade;
  const nomeLote = lote.semLote ? t('insumos.lote.sem') : lote.lote ? t('insumos.lote.numero', { lote: lote.lote }) : t('insumos.lote.semNumero');

  const salvar = async () => {
    const e = validarAjuste(r, lote.saldo, lote.semLote);
    setErros(e);
    if (Object.values(e).some(Boolean)) return focarPrimeiroErro();
    setSalvando(true);
    try {
      await insumosRepo.ajustar(lote.id, quantidadeDoAjuste(r), r.motivo, r.observacao);
      toast.success(t('insumos.ajuste.salvo'));
      onSalvo();
    } catch (err) {
      toast.error(humanizeError(err, t('insumos.ajuste.erro')));
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Modal
      open
      onClose={onFechar}
      title={t('insumos.ajuste.titulo')}
      subtitle={`${insumo.nome} · ${nomeLote}`}
      footer={
        <>
          <Button variant="cancel" onClick={onFechar} disabled={salvando}>
            {t('comum.cancelar')}
          </Button>
          <Button onClick={salvar} loading={salvando}>
            {t('insumos.ajuste.salvar')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="num text-sm text-ink-muted">{t('insumos.ajuste.saldoAtual', { qtd: quantidade(lote.saldo, un, lang) })}</p>
        <Tabs<SentidoAjuste>
          value={r.sentido}
          onChange={(sentido) => mudar({ sentido })}
          items={[
            { id: 'saida', label: t('insumos.ajuste.saida') },
            { id: 'entrada', label: t('insumos.ajuste.entrada') },
          ]}
        />
        <Input
          label={t('insumos.ajuste.quantidade')}
          inputMode="decimal"
          className="num"
          value={r.quantidade}
          rightIcon={<span className="text-xs text-ink-muted">{un}</span>}
          error={erros.quantidade ? t(erros.quantidade) : undefined}
          onChange={(e) => mudar({ quantidade: e.target.value })}
        />
        <div>
          <label className="label" htmlFor="ajuste-motivo">
            {t('insumos.ajuste.motivo')}
          </label>
          <select
            id="ajuste-motivo"
            className="input-field"
            value={r.motivo}
            onChange={(e) => mudar({ motivo: lerMotivo(e.target.value) ?? 'outro' })}
          >
            {MOTIVOS_AJUSTE.map((m) => (
              <option key={m} value={m}>
                {t(`insumos.motivo.${m}`)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="ajuste-observacao">
            {t('insumos.ajuste.observacao')} <span className="font-normal text-ink-muted">· {t('formulario.optional')}</span>
          </label>
          <textarea
            id="ajuste-observacao"
            aria-invalid={erros.observacao ? true : undefined}
            rows={2}
            maxLength={OBSERVACAO_MAX}
            className="input-field resize-none"
            value={r.observacao}
            onChange={(e) => mudar({ observacao: e.target.value })}
          />
          {erros.observacao && <p className="mt-1 text-sm text-status-error">{t(erros.observacao)}</p>}
        </div>
      </div>
    </Modal>
  );
}
