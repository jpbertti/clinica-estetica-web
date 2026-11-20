import { useState } from 'react';
import toast from 'react-hot-toast';
import { perfilRepo } from '@/repositories/perfil';
import { cpfMask, isValidCpf } from '@/utils/format';
import { COLOR_PRIMARY, COLOR_ACCENT } from '@/theme/tokens';
import { useT } from '@/i18n';
import { Spinner } from '@/components/ui/Spinner';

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
  const valido = isValidCpf(cpf);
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
    } catch (e: any) {
      toast.error(e?.message ?? t('cpf.saveError'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-panel max-w-sm overflow-y-auto p-6"
        style={{ boxShadow: '0 20px 50px rgba(0,0,0,0.18)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="font-display text-xl font-bold" style={{ color: COLOR_PRIMARY }}>
          {t('cpf.title')}
        </h2>
        <p className="mt-1 text-sm" style={{ color: 'rgba(0,0,0,0.55)' }}>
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
            onChange={(e) => setCpf(cpfMask(e.target.value))}
            placeholder="000.000.000-00"
            aria-invalid={showError}
            className="input-field"
            style={showError ? { borderColor: '#DC2626' } : undefined}
          />
          {showError && (
            <span className="mt-1 block text-[12px] font-semibold" style={{ color: '#DC2626' }}>
              {t('cpf.invalid')}
            </span>
          )}
        </label>

        <div className="mt-6 flex flex-col gap-2">
          <button
            disabled={saving || !valido}
            onClick={proximo}
            className="flex w-full items-center justify-center rounded-xl h-12 text-base font-semibold text-white transition enabled:active:scale-[.99] disabled:opacity-60"
            style={{ backgroundColor: COLOR_PRIMARY }}
          >
            {saving ? (
              <Spinner size="sm" className="text-white" />
            ) : (
              t('cpf.next')
            )}
          </button>
          <button
            onClick={onClose}
            disabled={saving}
            className="inline-flex items-center justify-center w-full rounded-xl h-12 text-base font-semibold transition active:scale-[.99] disabled:opacity-60"
            style={{ color: COLOR_PRIMARY, backgroundColor: 'transparent' }}
          >
            {t('cpf.back')}
          </button>
        </div>
      </div>
    </div>
  );
}
