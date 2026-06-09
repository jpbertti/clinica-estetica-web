import { useState } from 'react';
import toast from 'react-hot-toast';
import { perfilRepo } from '@/repositories/perfil';
import { cpfMask, isValidCpf } from '@/utils/format';
import { COLOR_PRIMARY, COLOR_ACCENT } from '@/theme/tokens';
import { useT } from '@/i18n';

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div
        className="w-full max-w-sm rounded-[22px] bg-white p-6"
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
          <span className="mb-1 block text-[11px] font-bold uppercase tracking-[0.5px]" style={{ color: COLOR_ACCENT }}>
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
            className="flex w-full items-center justify-center rounded-[14px] py-3.5 text-base font-bold text-white transition enabled:active:scale-[.99] disabled:opacity-60"
            style={{ backgroundColor: COLOR_PRIMARY }}
          >
            {saving ? (
              <span className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
            ) : (
              t('cpf.next')
            )}
          </button>
          <button
            onClick={onClose}
            disabled={saving}
            className="w-full rounded-[14px] py-3 text-base font-bold transition active:scale-[.99] disabled:opacity-60"
            style={{ color: COLOR_ACCENT, backgroundColor: 'transparent' }}
          >
            {t('cpf.back')}
          </button>
        </div>
      </div>
    </div>
  );
}
