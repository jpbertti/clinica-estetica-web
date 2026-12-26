// Aba "Informações" da ficha: contato (com copiar e o e-mail que falta) e observações.
import { iconeSistema } from '@/components/icons/IconeSistema';
import { AdicionarEmailCliente } from '@/features/importacao/AdicionarEmailCliente';
import { cn } from '@/lib/cn';
import { dataBR, mascaraTelefone } from '@/utils/format';
import { useT } from '@/i18n';
import { ObservacoesCliente } from './ObservacoesCliente';
import { RetornosCliente } from '@/features/retornos/RetornosCliente';
import { NascimentoCliente } from '@/features/aniversarios/NascimentoCliente';
import { EditarDadosCliente, type DadosDaCliente } from './EditarDadosCliente';
import type { ClienteFicha } from './fichaCliente';

const Copiar = iconeSistema('copiar');
const Whatsapp = iconeSistema('whatsapp');
const Email = iconeSistema('email');
const Calendario = iconeSistema('calendario');

export function InfoCliente({
  client,
  clinicaAtivaId,
  copy,
  onDadosSalvos,
}: {
  client: ClienteFicha;
  clinicaAtivaId: string | null;
  copy: (text: string, label: string) => void;
  onDadosSalvos: (dados: DadosDaCliente) => void;
}) {
  const t = useT();
  return (
    <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
      <section>
        <p className="eyebrow">{t('clienteDetalhe.contact')}</p>
        <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('clienteDetalhe.contactData')}</h2>
        <div className="divide-y divide-divider rounded-2xl bg-bg-card px-4 shadow-card">
          <InfoRow icon={<Whatsapp />} label={t('profissional.perfil.phone')} value={client.telefone ? mascaraTelefone(client.telefone) : t('comum.naoInformado')} num onCopy={() => copy(client.telefone ?? '', t('profissional.perfil.phone'))} copyTitle={t('comum.copiar')} />
          <InfoRow icon={<Email />} label={t('profissional.perfil.email')} value={client.email || t('comum.naoInformado')} onCopy={() => copy(client.email ?? '', t('profissional.perfil.email'))} copyTitle={t('comum.copiar')} />
          {/* Importada sem e-mail (item 5.4): a equipe põe o real. */}
          {!client.email && clinicaAtivaId && (
            <div className="py-3">
              <AdicionarEmailCliente
                clinicaId={clinicaAtivaId}
                clienteId={client.id}
                onSalvo={(email) => onDadosSalvos({ email })}
              />
            </div>
          )}
          <NascimentoCliente clinicaId={clinicaAtivaId} clienteId={client.id} inicial={client.dataNascimento} />
          <InfoRow icon={<Calendario />} label={t('clienteDetalhe.registration')} value={dataBR(client.criadoEm)} num copyTitle={t('comum.copiar')} />
          {clinicaAtivaId && (
            <EditarDadosCliente clinicaId={clinicaAtivaId} client={client} onSalvo={onDadosSalvos} />
          )}
        </div>
      </section>
      {clinicaAtivaId && <ObservacoesCliente clinicaId={clinicaAtivaId} clienteId={client.id} />}
      {clinicaAtivaId && <RetornosCliente clinicaId={clinicaAtivaId} clienteId={client.id} />}
    </div>
  );
}

function InfoRow({
  icon,
  label,
  value,
  num,
  onCopy,
  copyTitle,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  num?: boolean;
  onCopy?: () => void;
  copyTitle: string;
}) {
  const t = useT();
  return (
    <div className="flex items-center gap-3 py-3">
      <span className="rounded-full bg-bg p-2 text-primary">{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="meta-label">{label}</p>
        <p className={cn('truncate text-base text-ink', num && 'num')}>{value}</p>
      </div>
      {onCopy && value !== t('comum.naoInformado') && (
        <button type="button" onClick={onCopy} className="icon-btn" title={copyTitle} aria-label={`${copyTitle} ${label}`}>
          <Copiar />
        </button>
      )}
    </div>
  );
}
