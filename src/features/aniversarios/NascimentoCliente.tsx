// Data de nascimento na ficha da cliente (12.3): mostra a data e a idade, o selo
// "Faz aniversário hoje" e, quando está vazia, deixa a equipe preencher. O banco
// só aceita preencher uma data vazia (preencher_nascimento_cliente).
import { useState } from 'react';
import toast from 'react-hot-toast';
import { aniversariosRepo } from '@/repositories/aniversarios';
import { Modal } from '@/components/dialogs/Modal';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { hojeLocal } from '@/features/aniversarios/nascimento';
import { dataBR } from '@/utils/format';
import { humanizeError } from '@/lib/errors';
import { useT } from '@/i18n';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { fazAniversarioHoje, idadeEm, nascimentoValido, NASCIMENTO_MIN } from './aniversarios';

const Aniversario = iconeSistema('aniversario');

export function NascimentoCliente({
  clinicaId,
  clienteId,
  inicial,
}: {
  clinicaId: string | null;
  clienteId: string;
  inicial: string | null | undefined;
}) {
  const t = useT();
  const hoje = hojeLocal();
  const [nascimento, setNascimento] = useState(inicial ? inicial.slice(0, 10) : null);
  const [aberto, setAberto] = useState(false);
  const [valor, setValor] = useState('');
  const [salvando, setSalvando] = useState(false);
  const valido = valor !== '' && nascimentoValido(valor, hoje);

  const salvar = async () => {
    if (!valido || !clinicaId) return;
    setSalvando(true);
    try {
      await aniversariosRepo.preencherNascimento(clinicaId, clienteId, valor);
      setNascimento(valor);
      toast.success(t('aniversarios.nascimentoSalvo'));
      setAberto(false);
    } catch (e) {
      toast.error(humanizeError(e, t('comum.saveError')));
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="flex items-center gap-3 py-3">
      <span className="rounded-full bg-bg p-2 text-primary">
        <Aniversario />
      </span>
      <div className="min-w-0 flex-1">
        <p className="meta-label">{t('aniversarios.nascimento')}</p>
        {nascimento ? (
          <p className="flex flex-wrap items-center gap-2 text-base text-ink">
            <span className="num">
              {dataBR(nascimento)} · {t('aniversarios.anos', { n: idadeEm(nascimento, hoje) })}
            </span>
            {fazAniversarioHoje(nascimento, hoje) && <Badge tone="success">{t('aniversarios.fazHojeSelo')}</Badge>}
          </p>
        ) : (
          <p className="text-base text-ink-muted">{t('comum.naoInformado')}</p>
        )}
      </div>
      {!nascimento && clinicaId && (
        <Button variant="outline" size="sm" onClick={() => setAberto(true)}>
          {t('aniversarios.preencher')}
        </Button>
      )}
      <Modal
        open={aberto}
        onClose={() => setAberto(false)}
        title={t('aniversarios.preencherTitulo')}
        size="sm"
        footer={
          <>
            <Button variant="cancel" onClick={() => setAberto(false)} disabled={salvando}>
              {t('comum.cancelar')}
            </Button>
            <Button onClick={salvar} loading={salvando} disabled={!valido}>
              {t('comum.salvar')}
            </Button>
          </>
        }
      >
        <p className="mb-4 text-sm text-ink-muted">{t('aniversarios.preencherDica')}</p>
        <Input
          label={t('aniversarios.nascimento')}
          type="date"
          min={NASCIMENTO_MIN}
          max={hoje}
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          error={valor && !valido ? t('aniversarios.nascimentoInvalido') : undefined}
        />
      </Modal>
    </div>
  );
}
