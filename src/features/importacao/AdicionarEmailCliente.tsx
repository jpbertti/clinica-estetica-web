// Cliente importada sem e-mail (item 5.4): a equipe põe o e-mail real na
// ficha. O banco só troca o e-mail interno (definir_email_cliente).
import { useState } from 'react';
import { Mail } from 'lucide-react';
import toast from 'react-hot-toast';
import { clientsRepo } from '@/repositories/clients';
import { Modal } from '@/components/dialogs/Modal';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { emailValido } from '@/utils/validacao';
import { humanizeError } from '@/lib/errors';
import { useT } from '@/i18n';

export function AdicionarEmailCliente({
  clinicaId,
  clienteId,
  onSalvo,
}: {
  clinicaId: string;
  clienteId: string;
  onSalvo: (email: string) => void;
}) {
  const t = useT();
  const [aberto, setAberto] = useState(false);
  const [email, setEmail] = useState('');
  const [salvando, setSalvando] = useState(false);
  const valido = emailValido(email);

  const salvar = async () => {
    if (!valido) return;
    setSalvando(true);
    try {
      const limpo = email.trim().toLowerCase();
      await clientsRepo.definirEmail(clinicaId, clienteId, limpo);
      toast.success(t('clidet.emailSaved'));
      onSalvo(limpo);
      setAberto(false);
    } catch (e) {
      toast.error(humanizeError(e, t('common.saveError')));
    } finally {
      setSalvando(false);
    }
  };

  return (
    <>
      <Button variant="outline" size="sm" leftIcon={<Mail className="h-4 w-4" />} onClick={() => setAberto(true)}>
        {t('clidet.addEmail')}
      </Button>
      <Modal
        open={aberto}
        onClose={() => setAberto(false)}
        title={t('clidet.addEmail')}
        size="sm"
        footer={
          <>
            <Button variant="cancel" onClick={() => setAberto(false)} disabled={salvando}>
              {t('common.cancelar')}
            </Button>
            <Button onClick={salvar} loading={salvando} disabled={!valido}>
              {t('common.salvar')}
            </Button>
          </>
        }
      >
        <p className="mb-4 text-sm text-ink-muted">{t('clidet.addEmailHint')}</p>
        <Input
          label={t('prof.perfil.email')}
          type="email"
          inputMode="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={email && !valido ? t('common.invalidEmail') : undefined}
        />
      </Modal>
    </>
  );
}
