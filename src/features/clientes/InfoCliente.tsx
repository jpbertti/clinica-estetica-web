// Aba "Informações" da ficha: contato (com copiar e o e-mail que falta) e observações.
import { CalendarDays, Copy, Mail, Phone } from 'lucide-react';
import { AdicionarEmailCliente } from '@/features/importacao/AdicionarEmailCliente';
import { cn } from '@/lib/cn';
import { dataBR, mascaraTelefone } from '@/utils/format';
import { useT } from '@/i18n';
import { ObservacoesCliente } from './ObservacoesCliente';
import type { ClienteFicha } from './fichaCliente';

export function InfoCliente({
  client,
  clinicaAtivaId,
  copy,
  onEmailSalvo,
}: {
  client: ClienteFicha;
  clinicaAtivaId: string | null;
  copy: (text: string, label: string) => void;
  onEmailSalvo: (email: string) => void;
}) {
  const t = useT();
  return (
    <div className="grid gap-8 md:grid-cols-2">
      <section>
        <p className="eyebrow">{t('clidet.contact')}</p>
        <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('clidet.contactData')}</h2>
        <div className="divide-y divide-divider rounded-2xl bg-bg-card px-4 shadow-card">
          <InfoRow icon={<Phone className="h-4 w-4" />} label={t('prof.perfil.phone')} value={client.telefone ? mascaraTelefone(client.telefone) : t('common.naoInformado')} num onCopy={() => copy(client.telefone ?? '', t('prof.perfil.phone'))} copyTitle={t('common.copiar')} />
          <InfoRow icon={<Mail className="h-4 w-4" />} label={t('prof.perfil.email')} value={client.email || t('common.naoInformado')} onCopy={() => copy(client.email ?? '', t('prof.perfil.email'))} copyTitle={t('common.copiar')} />
          {/* Importada sem e-mail (item 5.4): a equipe põe o real. */}
          {!client.email && clinicaAtivaId && (
            <div className="py-3">
              <AdicionarEmailCliente
                clinicaId={clinicaAtivaId}
                clienteId={client.id}
                onSalvo={onEmailSalvo}
              />
            </div>
          )}
          <InfoRow icon={<CalendarDays className="h-4 w-4" />} label={t('clidet.registration')} value={dataBR(client.criadoEm)} num copyTitle={t('common.copiar')} />
        </div>
      </section>
      {clinicaAtivaId && <ObservacoesCliente clinicaId={clinicaAtivaId} clienteId={client.id} />}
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
      {onCopy && value !== t('common.naoInformado') && (
        <button type="button" onClick={onCopy} className="icon-btn" title={copyTitle} aria-label={`${copyTitle} ${label}`}>
          <Copy className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
