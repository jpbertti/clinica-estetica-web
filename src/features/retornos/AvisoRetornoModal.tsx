// Aviso automático do retorno (12.1): liga e desliga, quantos dias antes, os
// canais e os dois textos (retorno e sumidas). Só o admin grava; a profissional
// com a permissão clientes vê os textos, que também servem para o WhatsApp.
import { useEffect, useState } from 'react';
import { Modal } from '@/components/dialogs/Modal';
import { Button } from '@/components/ui/Button';
import { ToggleTrack } from '@/components/ui/Toggle';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import {
  ANTECEDENCIAS,
  TEXTO_MAX,
  TEXTO_RETORNO_PADRAO,
  TEXTO_SUMIDA_PADRAO,
  VARIAVEIS,
  type ConfigRetornos,
} from './retornos';
import { GrupoDeslizante } from '@/components/ui/PilulaDeslizante';

export function AvisoRetornoModal({
  aberto,
  config,
  podeEditar,
  salvando,
  onFechar,
  onSalvar,
}: {
  aberto: boolean;
  config: ConfigRetornos;
  podeEditar: boolean;
  salvando: boolean;
  onFechar: () => void;
  onSalvar: (c: ConfigRetornos) => void;
}) {
  const t = useT();
  const [c, setC] = useState(config);
  useEffect(() => {
    if (aberto) setC(config);
  }, [aberto, config]);

  const muda = (p: Partial<ConfigRetornos>) => setC((x) => ({ ...x, ...p }));
  const textosOk = c.textoRetorno.trim().length > 0 && c.textoSumida.trim().length > 0;

  const linha = (rotulo: string, apoio: string | null, valor: boolean, onClick: () => void, disabled = false) => (
    <button
      type="button"
      role="switch"
      aria-checked={valor}
      disabled={!podeEditar || disabled}
      onClick={onClick}
      className="flex w-full items-center gap-3 py-3 text-left disabled:cursor-not-allowed"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-base font-semibold text-primary">{rotulo}</span>
        {apoio && <span className="block text-sm text-ink-muted">{apoio}</span>}
      </span>
      <ToggleTrack checked={valor} />
    </button>
  );

  const campoTexto = (id: string, rotulo: string, valor: string, padrao: string, onChange: (v: string) => void) => (
    <div>
      <div className="mb-1 flex items-end justify-between gap-2">
        <label className="label mb-0" htmlFor={id}>
          {rotulo}
        </label>
        {podeEditar && valor !== padrao && (
          <button type="button" className="link-action text-sm" onClick={() => onChange(padrao)}>
            {t('retornos.restaurar')}
          </button>
        )}
      </div>
      <textarea
        id={id}
        value={valor}
        maxLength={TEXTO_MAX}
        readOnly={!podeEditar}
        onChange={(e) => onChange(e.target.value)}
        rows={3}
        className="input-field resize-none"
      />
    </div>
  );

  return (
    <Modal
      open={aberto}
      onClose={onFechar}
      size="xl"
      title={t('retornos.avisoTitulo')}
      subtitle={t('retornos.avisoSub')}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="cancel" onClick={onFechar}>
            {podeEditar ? t('comum.cancelar') : t('comum.fechar')}
          </Button>
          {podeEditar && (
            <Button onClick={() => onSalvar(c)} loading={salvando} disabled={!textosOk}>
              {t('comum.salvar')}
            </Button>
          )}
        </div>
      }
    >
      <div className="flex flex-col gap-6">
        {!podeEditar && <p className="rounded-2xl bg-bg p-3 text-sm text-ink-muted">{t('retornos.soAdmin')}</p>}
        <section>
          <p className="eyebrow">{t('retornos.avisoQuando')}</p>
          <div className="divide-y divide-divider">
            {linha(t('retornos.avisoLigar'), t('retornos.avisoLigarSub'), c.ativo, () => muda({ ativo: !c.ativo }))}
          </div>
          <p className="label mt-3">{t('retornos.antecedencia')}</p>
          <GrupoDeslizante valor={c.antecedenciaDias} className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('retornos.antecedencia')}>
            {ANTECEDENCIAS.map((d) => (
              <button
                key={d}
                type="button"
                role="radio"
                aria-checked={c.antecedenciaDias === d}
                disabled={!podeEditar}
                onClick={() => muda({ antecedenciaDias: d })}
                className={cn(
                  'press h-10 rounded-full border px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed',
                  c.antecedenciaDias === d ? 'border-primary bg-primary text-white' : 'border-divider bg-bg-card text-ink',
                )}
              >
                <span className="relative">{d === 0 ? t('retornos.noDia') : t('retornos.diasAntes', { dias: d })}</span>
              </button>
            ))}
          </GrupoDeslizante>
          <p className="label mt-4">{t('retornos.canais')}</p>
          <div className="divide-y divide-divider">
            {linha(t('retornos.canalApp'), null, c.canalApp, () => muda({ canalApp: !c.canalApp }))}
            {linha(t('retornos.canalEmail'), null, c.canalEmail, () => muda({ canalEmail: !c.canalEmail }))}
            {linha(t('retornos.canalWhats'), t('retornos.canalWhatsSub'), false, () => undefined, true)}
          </div>
        </section>
        <section className="flex flex-col gap-4">
          <p className="eyebrow">{t('retornos.avisoTextos')}</p>
          {campoTexto('retorno-texto', t('retornos.textoRetorno'), c.textoRetorno, TEXTO_RETORNO_PADRAO, (v) =>
            muda({ textoRetorno: v }),
          )}
          {campoTexto('retorno-sumida', t('retornos.textoSumida'), c.textoSumida, TEXTO_SUMIDA_PADRAO, (v) =>
            muda({ textoSumida: v }),
          )}
          <p className="text-sm text-ink-muted">
            {t('retornos.variaveis')} {VARIAVEIS.map((v) => `{{${v}}}`).join(' · ')}
          </p>
        </section>
      </div>
    </Modal>
  );
}
