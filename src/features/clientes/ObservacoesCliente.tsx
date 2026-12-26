// Observações da clínica sobre a cliente (07/12/2026). Ficam por clínica em
// clinica_cliente_notas: só a equipe desta clínica lê e grava, a cliente não vê.
import { useEffect, useState } from 'react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import toast from 'react-hot-toast';
import { clientsRepo } from '@/repositories/clients';
import { Modal } from '@/components/dialogs/Modal';
import { Textarea } from '@/components/ui/Textarea';
import { Button } from '@/components/ui/Button';
import { humanizeError } from '@/lib/errors';
import { useT } from '@/i18n';
import { useFalhaAoCarregar } from '@/hooks/useFalhaAoCarregar';

/** Limite do banco (clinica_cliente_notas.observacoes). */
const Lapis = iconeSistema('lapis');

export const OBS_MAX = 5000;

export function ObservacoesCliente({ clinicaId, clienteId }: { clinicaId: string; clienteId: string }) {
  const t = useT();
  const falhou = useFalhaAoCarregar();
  const [texto, setTexto] = useState<string | null>(null);
  const [aberto, setAberto] = useState(false);
  const [rascunho, setRascunho] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    let vivo = true;
    clientsRepo
      .getObservacoes(clinicaId, clienteId)
      .then((v) => vivo && setTexto(v ?? ''))
      .catch((e: unknown) => vivo && falhou(e));
    return () => {
      vivo = false;
    };
  }, [clinicaId, clienteId, falhou]);

  const abrir = () => {
    setRascunho(texto ?? '');
    setAberto(true);
  };

  const salvar = async () => {
    setSalvando(true);
    try {
      const limpo = rascunho.trim();
      await clientsRepo.salvarObservacoes(clinicaId, clienteId, limpo);
      setTexto(limpo);
      toast.success(t('clienteDetalhe.obsSaved'));
      setAberto(false);
    } catch (e) {
      toast.error(humanizeError(e, t('comum.saveError')));
    } finally {
      setSalvando(false);
    }
  };

  return (
    <section>
      <p className="eyebrow">{t('clienteDetalhe.notesEyebrow')}</p>
      <div className="mb-4 flex items-end justify-between gap-3">
        <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('comum.observacoes')}</h2>
        <Button variant="outline" size="sm" leftIcon={<Lapis />} onClick={abrir} disabled={texto === null}>
          {t('comum.editar')}
        </Button>
      </div>
      <p className="whitespace-pre-line rounded-2xl bg-bg-card p-4 text-sm text-ink shadow-card">
        {texto?.trim() || <span className="text-ink-muted">{t('clienteDetalhe.noObs')}</span>}
      </p>

      <Modal
        open={aberto}
        onClose={() => setAberto(false)}
        title={t('clienteDetalhe.editObs')}
        size="md"
        footer={
          <>
            <Button variant="cancel" onClick={() => setAberto(false)} disabled={salvando}>
              {t('comum.cancelar')}
            </Button>
            <Button onClick={salvar} loading={salvando}>
              {t('comum.salvar')}
            </Button>
          </>
        }
      >
        <Textarea
          label={t('comum.observacoes')}
          hint={t('clienteDetalhe.obsHint')}
          rows={8}
          maxLength={OBS_MAX}
          value={rascunho}
          onChange={(e) => setRascunho(e.target.value)}
        />
      </Modal>
    </section>
  );
}
