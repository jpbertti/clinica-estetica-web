// Presente de aniversário (12.3): liga e desliga o cupom, o desconto (% ou R$),
// por quantos dias vale e os dois textos (com e sem presente). Só o admin
// grava; a profissional com a permissão clientes vê.
import { useEffect, useState } from 'react';
import { Modal } from '@/components/dialogs/Modal';
import { Button } from '@/components/ui/Button';
import { ToggleTrack } from '@/components/ui/Toggle';
import { Tabs } from '@/components/ui/Tabs';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import {
  DIAS_PRESENTE,
  TEXTO_MAX,
  TEXTO_PRESENTE_PADRAO,
  TEXTO_SEM_PRESENTE_PADRAO,
  VARIAVEIS_PARABENS,
  erroConfig,
  type ConfigAniversario,
  type TipoPresente,
} from './aniversarios';
import { GrupoDeslizante } from '@/components/ui/PilulaDeslizante';

export function PresenteAniversarioModal({
  aberto,
  config,
  podeEditar,
  salvando,
  onFechar,
  onSalvar,
}: {
  aberto: boolean;
  config: ConfigAniversario;
  podeEditar: boolean;
  salvando: boolean;
  onFechar: () => void;
  onSalvar: (c: ConfigAniversario) => void;
}) {
  const t = useT();
  const [c, setC] = useState(config);
  const [valor, setValor] = useState(String(config.presenteValor).replace('.', ','));
  useEffect(() => {
    if (aberto) {
      setC(config);
      setValor(String(config.presenteValor).replace('.', ','));
    }
  }, [aberto, config]);

  const muda = (p: Partial<ConfigAniversario>) => setC((x) => ({ ...x, ...p }));
  const atual: ConfigAniversario = { ...c, presenteValor: Number(valor.replace(',', '.')) };
  const erro = erroConfig(atual);

  const campoTexto = (id: string, rotulo: string, v: string, padrao: string, onChange: (x: string) => void) => (
    <div>
      <div className="mb-1 flex items-end justify-between gap-2">
        <label className="label mb-0" htmlFor={id}>
          {rotulo}
        </label>
        {podeEditar && v !== padrao && (
          <button type="button" className="link-action text-sm" onClick={() => onChange(padrao)}>
            {t('retornos.restaurar')}
          </button>
        )}
      </div>
      <textarea
        id={id}
        value={v}
        maxLength={TEXTO_MAX}
        readOnly={!podeEditar}
        onChange={(e) => onChange(e.target.value)}
        rows={4}
        className="input-field resize-none"
      />
    </div>
  );

  return (
    <Modal
      open={aberto}
      onClose={onFechar}
      size="xl"
      title={t('aniversarios.presenteTitulo')}
      subtitle={t('aniversarios.presenteSub')}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="cancel" onClick={onFechar}>
            {podeEditar ? t('comum.cancelar') : t('comum.fechar')}
          </Button>
          {podeEditar && (
            <Button onClick={() => onSalvar(atual)} loading={salvando} disabled={!!erro}>
              {t('comum.salvar')}
            </Button>
          )}
        </div>
      }
    >
      <div className="flex flex-col gap-6">
        {!podeEditar && <p className="rounded-2xl bg-bg p-3 text-sm text-ink-muted">{t('aniversarios.soAdmin')}</p>}
        <section>
          <button
            type="button"
            role="switch"
            aria-checked={c.presenteAtivo}
            disabled={!podeEditar}
            onClick={() => muda({ presenteAtivo: !c.presenteAtivo })}
            className="flex w-full items-center gap-3 py-3 text-left disabled:cursor-not-allowed"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-base font-semibold text-primary">{t('aniversarios.presenteLigar')}</span>
              <span className="block text-sm text-ink-muted">{t('aniversarios.presenteLigarSub')}</span>
            </span>
            <ToggleTrack checked={c.presenteAtivo} />
          </button>

          {c.presenteAtivo && (
            <div className="mt-3 flex flex-col gap-4">
              <div>
                <p className="label">{t('aniversarios.tipoDesconto')}</p>
                <Tabs
                  value={c.presenteTipo}
                  onChange={(v: TipoPresente) => podeEditar && muda({ presenteTipo: v })}
                  items={[
                    { id: 'percentual', label: t('aniversarios.tipoPercentual') },
                    { id: 'reais', label: t('aniversarios.tipoReais') },
                  ]}
                />
              </div>
              <div>
                <label className="label" htmlFor="presente-valor">
                  {c.presenteTipo === 'percentual' ? t('aniversarios.valorPercentual') : t('aniversarios.valorReais')}
                </label>
                <input
                  id="presente-valor"
                  inputMode="decimal"
                  value={valor}
                  readOnly={!podeEditar}
                  onChange={(e) => setValor(e.target.value.replace(/[^\d,.]/g, ''))}
                  className="input-field"
                />
              </div>
              <div>
                <p className="label">{t('aniversarios.validadeDias')}</p>
                <GrupoDeslizante valor={c.presenteDias} className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('aniversarios.validadeDias')}>
                  {DIAS_PRESENTE.map((d) => (
                    <button
                      key={d}
                      type="button"
                      role="radio"
                      aria-checked={c.presenteDias === d}
                      disabled={!podeEditar}
                      onClick={() => muda({ presenteDias: d })}
                      className={cn(
                        'press h-10 rounded-full border px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed',
                        c.presenteDias === d ? 'border-primary bg-primary text-white' : 'border-divider bg-bg-card text-ink',
                      )}
                    >
                      <span className="relative">{t('aniversarios.dias', { dias: d })}</span>
                    </button>
                  ))}
                </GrupoDeslizante>
                <p className="mt-2 text-sm text-ink-muted">{t('aniversarios.validadeExplica')}</p>
              </div>
            </div>
          )}
          {erro && podeEditar && <p className="mt-3 text-sm text-status-error">{t(erro)}</p>}
        </section>

        <section className="flex flex-col gap-4">
          <p className="eyebrow">{t('aniversarios.textos')}</p>
          {campoTexto('parabens-texto-presente', t('aniversarios.textoPresente'), c.textoPresente, TEXTO_PRESENTE_PADRAO, (v) =>
            muda({ textoPresente: v }),
          )}
          {campoTexto('parabens-texto-sem', t('aniversarios.textoSemPresente'), c.textoSemPresente, TEXTO_SEM_PRESENTE_PADRAO, (v) =>
            muda({ textoSemPresente: v }),
          )}
          <p className="text-sm text-ink-muted">
            {t('retornos.variaveis')} {VARIAVEIS_PARABENS.map((v) => `{{${v}}}`).join(' · ')}
          </p>
        </section>
      </div>
    </Modal>
  );
}
