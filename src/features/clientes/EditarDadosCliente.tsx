// Corrigir nome, telefone e e-mail da cliente (T-30). O banco diz o que esta clínica
// pode mudar (edicao_da_cliente): o perfil é um só para todas as clínicas, e o e-mail
// é o login de quem já entrou no app.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { clientsRepo } from '@/repositories/clients';
import { Modal } from '@/components/dialogs/Modal';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { DE_APOIO } from '@/lib/falhaAoCarregar';
import { emailValido } from '@/utils/validacao';
import { mascaraTelefone } from '@/utils/format';
import { humanizeError } from '@/lib/errors';
import { useT } from '@/i18n';
import type { ClienteFicha } from './fichaCliente';

const Lapis = iconeSistema('lapis');

export type DadosDaCliente = Partial<Pick<ClienteFicha, 'nomeCompleto' | 'telefone' | 'email'>>;

export function EditarDadosCliente({
  clinicaId,
  client,
  onSalvo,
}: {
  clinicaId: string;
  client: ClienteFicha;
  onSalvo: (dados: DadosDaCliente) => void;
}) {
  const t = useT();
  const [aberto, setAberto] = useState(false);
  const { data: pode } = useQuery({
    ...DE_APOIO,
    queryKey: ['cliente', 'edicao-permitida', clinicaId, client.id],
    queryFn: () => clientsRepo.edicaoPermitida(clinicaId, client.id),
  });

  if (!pode) return null;
  if (!pode.dados) return <p className="py-3 text-sm text-ink-muted">{t('clienteDetalhe.dadosSoEla')}</p>;
  return (
    <div className="py-3">
      <Button variant="outline" size="sm" leftIcon={<Lapis />} onClick={() => setAberto(true)}>
        {t('clienteDetalhe.editarDados')}
      </Button>
      {aberto && (
        <Janela
          clinicaId={clinicaId}
          client={client}
          podeEmail={pode.email}
          onFechar={() => setAberto(false)}
          onSalvo={onSalvo}
        />
      )}
    </div>
  );
}

function Janela({
  clinicaId,
  client,
  podeEmail,
  onFechar,
  onSalvo,
}: {
  clinicaId: string;
  client: ClienteFicha;
  podeEmail: boolean;
  onFechar: () => void;
  onSalvo: (dados: DadosDaCliente) => void;
}) {
  const t = useT();
  const telefoneAtual = client.telefone ? mascaraTelefone(client.telefone) : '';
  const emailAtual = (client.email ?? '').toLowerCase();
  const [nome, setNome] = useState(client.nomeCompleto);
  const [telefone, setTelefone] = useState(telefoneAtual);
  const [email, setEmail] = useState(client.email ?? '');
  const [salvando, setSalvando] = useState(false);

  // Importada sem e-mail: o campo vazio não impede corrigir o resto.
  const novoEmail = email.trim().toLowerCase();
  const mudouEmail = novoEmail !== emailAtual;
  const mudouTelefone = telefone !== telefoneAtual;
  const erroNome = nome.trim() ? undefined : t('comum.requiredField');
  const erroTelefone =
    mudouTelefone && telefone.replace(/\D/g, '').length < 10 ? t('comum.invalidPhone') : undefined;
  const erroEmail = mudouEmail && !emailValido(novoEmail) ? t('comum.invalidEmail') : undefined;
  const mudou = nome.trim() !== client.nomeCompleto || mudouTelefone || mudouEmail;

  const salvar = async () => {
    setSalvando(true);
    try {
      const novos = {
        nome: nome.trim(),
        telefone: mudouTelefone ? telefone : (client.telefone ?? ''),
        email: mudouEmail ? novoEmail : undefined,
      };
      await clientsRepo.editar(clinicaId, client.id, novos);
      toast.success(t('clienteDetalhe.dadosSalvos'));
      onSalvo({ nomeCompleto: novos.nome, telefone: novos.telefone || null, email: novos.email ?? client.email });
      onFechar();
    } catch (e) {
      toast.error(humanizeError(e, t('comum.saveError')));
    } finally {
      setSalvando(false);
    }
  };

  const dicaEmail = !podeEmail
    ? t('clienteDetalhe.emailSoEla')
    : mudouEmail && emailAtual
      ? t('clienteDetalhe.emailVaiMudar')
      : undefined;

  return (
    <Modal
      open
      onClose={onFechar}
      title={t('clienteDetalhe.editarDados')}
      size="sm"
      disableBackdropClose
      footer={
        <>
          <Button variant="cancel" onClick={onFechar} disabled={salvando}>
            {t('comum.cancelar')}
          </Button>
          <Button onClick={salvar} loading={salvando} disabled={!mudou || !!(erroNome || erroTelefone || erroEmail)}>
            {t('comum.salvar')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Input
          label={t('profissional.perfil.fullName')}
          value={nome}
          maxLength={150}
          onChange={(e) => setNome(e.target.value)}
          error={erroNome}
        />
        <Input
          label={t('profissional.perfil.phone')}
          type="tel"
          inputMode="tel"
          value={telefone}
          onChange={(e) => setTelefone(mascaraTelefone(e.target.value))}
          error={erroTelefone}
        />
        <Input
          label={t('profissional.perfil.email')}
          type="email"
          inputMode="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={!podeEmail}
          hint={dicaEmail}
          error={erroEmail}
        />
      </div>
    </Modal>
  );
}
