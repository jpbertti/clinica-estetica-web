import { useState } from 'react';
import toast from 'react-hot-toast';
import { perfilRepo } from '@/repositories/perfil';
import { mascaraCpf, cpfValido } from '@/utils/format';
import { useT } from '@/i18n';
import { Spinner } from '@/components/ui/Spinner';
import { COLOR_ERROR } from '@/theme/tokens';
import { humanizeError } from '@/lib/errors';

/**
 * Coleta o CPF do cliente (uma única vez) antes de um pagamento online.
 * Salvo em `perfis.cpf` — não é exibido de volta ao cliente depois.
 *
 *  - "Próximo": valida + salva e chama onDone() (segue para o checkout).
 *  - "Voltar": fecha sem salvar (onClose).
 */
export function CpfModal({
  userId,
  onDone,
  onClose,
}: {
  userId: string;
  onDone: () => void;
  onClose: () => void;
}) {
  const t = useT();
  const [cpf, setCpf] = useState('');
  const [saving, setSaving] = useState(false);
  const valido = cpfValido(cpf);
  // Mostra o erro só depois que o cliente digitou os 11 dígitos.
  const digits = cpf.replace(/\D/g, '');
  const showError = digits.length === 11 && !valido;

  const proximo = async () => {
    if (!valido) {
      toast.error(t('cpf.invalid'));
      return;
    }
    setSaving(true);
    try {
      await perfilRepo.setCpf(userId, cpf);
      onDone();
    } catch (e) {
      toast.error(humanizeError(e, t('cpf.saveError')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div role="presentation" className="modal-overlay" onClick={onClose}>
      <div role="dialog"
        aria-modal="true"
        aria-labelledby="cpf-titulo"
        className="modal-panel max-w-sm overflow-y-auto p-6 shadow-elev"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="cpf-titulo" className="font-display text-xl font-bold text-primary">
          {t('cpf.title')}
        </h2>
        <p className="mt-1 text-sm text-ink-light">
          {t('cpf.subtitle')}
        </p>

        <label className="mt-5 block">
          <span className="label">
            {t('cpf.label')}
          </span>
          <input
            inputMode="numeric"
            autoFocus
            value={cpf}
            onChange={(e) => setCpf(mascaraCpf(e.target.value))}
            placeholder="000.000.000-00"
            aria-invalid={showError}
            className="input-field"
            style={showError ? { borderColor: COLOR_ERROR } : undefined}
          />
          {showError && (
            <span className="mt-1 block text-xs font-semibold text-status-error">
              {t('cpf.invalid')}
            </span>
          )}
        </label>

        <div className="mt-6 flex flex-col gap-2">
          <button type="button"
            disabled={saving || !valido}
            onClick={proximo}
            className="flex w-full items-center justify-center rounded-xl h-12 text-base font-semibold text-white transition enabled:active:scale-[.99] disabled:opacity-60 bg-primary"
          >
            {saving ? (
              <Spinner size="sm" className="text-white" />
            ) : (
              t('cpf.next')
            )}
          </button>
          <button type="button"
            onClick={onClose}
            disabled={saving}
            className="inline-flex items-center justify-center w-full rounded-xl h-12 text-base font-semibold transition active:scale-[.99] disabled:opacity-60 text-primary" style={{ backgroundColor: 'transparent' }}
          >
            {t('cpf.back')}
          </button>
        </div>
      </div>
    </div>
  );
}
