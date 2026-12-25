import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, ExternalLink, Mail, Phone, UserRound } from 'lucide-react';
import { Modal } from '@/components/dialogs/Modal';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { WhatsAppIcon } from '@/components/icons/WhatsAppIcon';
import { moeda, mascaraTelefone } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useT, useI18n } from '@/i18n';
import {
  SITUACAO_TOM,
  linkWhatsApp,
  nomeDoMes,
  situacaoFatura,
  type LinhaMes,
  type MensalidadeClinica,
} from './mensalidades';
import { useDetalheFatura } from './useDetalheFatura';

/** Linha da lista do mês: clínica, situação, detalhe e valor. Toque abre o contato e o histórico. */
export function LinhaMensalidade({ linha, onAbrir }: { linha: LinhaMes; onAbrir: () => void }) {
  const t = useT();
  const detalhe = useDetalheFatura();
  const { clinica, faturas, fatura, situacao, valor } = linha;
  return (
    <li>
      <button type="button" onClick={onAbrir} className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-bg">
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-display text-lg font-bold text-primary">{clinica.nome}</span>
            <Badge tone={SITUACAO_TOM[situacao]}>{t(`mensalidades.s.${situacao}`)}</Badge>
          </span>
          <span className={cn('block text-sm', situacao === 'vencido' ? 'text-status-error' : 'text-ink-muted')}>
            {faturas.length > 1 && `${t('mensalidades.nCobrancas', { n: faturas.length })} · `}
            {detalhe(situacao, fatura, clinica)}
          </span>
        </span>
        {fatura && <span className="num shrink-0 text-base font-semibold text-ink">{moeda(faturas.length > 1 ? valor : fatura.valor)}</span>}
        <ChevronRight className="h-5 w-5 shrink-0 text-accent" aria-hidden />
      </button>
    </li>
  );
}

/** Contato da clínica e histórico de mensalidades. */
export function ClinicaMensalidadeModal({ clinica, onClose }: { clinica: MensalidadeClinica | null; onClose: () => void }) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const navigate = useNavigate();
  const detalhe = useDetalheFatura();
  if (!clinica) return null;

  const sub = [
    clinica.plano ?? t('comum.semPlano'),
    clinica.ciclo ? t(`mensalidades.ciclo.${clinica.ciclo}`) : null,
    clinica.statusAssinatura ? t(`superPainel.status.${clinica.statusAssinatura}`) : null,
  ].filter(Boolean).join(' · ');
  const semContato = !clinica.telefone && !clinica.whatsapp && !clinica.email && clinica.responsaveis.length === 0;

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={clinica.nome}
      subtitle={sub}
      footer={
        <div className="grid grid-cols-2 gap-3">
          <Button variant="cancel" onClick={onClose}>{t('comum.fechar')}</Button>
          <Button onClick={() => navigate(`/super/clinicas/${clinica.id}`)}>{t('mensalidades.d.openClinic')}</Button>
        </div>
      }
    >
      <div className="flex flex-col gap-6">
        <section>
          <p className="eyebrow">{t('mensalidades.d.eyebrowContact')}</p>
          <h3 className="mb-3 font-display text-lg font-bold text-primary">{t('mensalidades.d.contactTitle')}</h3>
          {semContato ? (
            <p className="text-sm text-ink-muted">{t('mensalidades.d.noContact')}</p>
          ) : (
            <ul className="divide-y divide-divider overflow-hidden rounded-2xl border border-divider">
              {clinica.whatsapp && (
                <LinhaContato icone={<WhatsAppIcon className="h-5 w-5" />} rotulo={t('mensalidades.d.whatsapp')} valor={mascaraTelefone(clinica.whatsapp)}>
                  <AcaoContato href={linkWhatsApp(clinica.whatsapp)} externo rotulo={t('mensalidades.d.openWa')} icone={<WhatsAppIcon className="h-5 w-5" />} />
                </LinhaContato>
              )}
              {clinica.telefone && (
                <LinhaContato icone={<Phone className="h-5 w-5" />} rotulo={t('mensalidades.d.phone')} valor={mascaraTelefone(clinica.telefone)}>
                  <AcaoContato href={`tel:${clinica.telefone.replace(/\D/g, '')}`} rotulo={t('mensalidades.d.call')} icone={<Phone className="h-5 w-5" />} />
                </LinhaContato>
              )}
              {clinica.email && (
                <LinhaContato icone={<Mail className="h-5 w-5" />} rotulo={t('mensalidades.d.email')} valor={clinica.email}>
                  <AcaoContato href={`mailto:${clinica.email}`} rotulo={t('mensalidades.d.send')} icone={<Mail className="h-5 w-5" />} />
                </LinhaContato>
              )}
              {clinica.responsaveis.map((r) => (
                <LinhaContato
                  key={r.nome + (r.email ?? '')}
                  icone={<UserRound className="h-5 w-5" />}
                  rotulo={t('mensalidades.d.owner')}
                  valor={r.nome}
                  apoio={[r.telefone ? mascaraTelefone(r.telefone) : null, r.email].filter(Boolean).join(' · ')}
                >
                  {r.telefone && <AcaoContato href={linkWhatsApp(r.telefone)} externo rotulo={t('mensalidades.d.openWa')} icone={<WhatsAppIcon className="h-5 w-5" />} />}
                  {r.email && <AcaoContato href={`mailto:${r.email}`} rotulo={t('mensalidades.d.send')} icone={<Mail className="h-5 w-5" />} />}
                </LinhaContato>
              ))}
            </ul>
          )}
        </section>

        <section>
          <p className="eyebrow">{t('mensalidades.d.eyebrowHistory')}</p>
          <h3 className="mb-3 font-display text-lg font-bold text-primary">{t('mensalidades.title')}</h3>
          {clinica.faturas.length === 0 ? (
            <p className="text-sm text-ink-muted">{t('mensalidades.d.noHistory')}</p>
          ) : (
            <ul className="divide-y divide-divider overflow-hidden rounded-2xl border border-divider">
              {clinica.faturas.map((f) => {
                const s = situacaoFatura(f);
                return (
                  <li key={f.id} className="flex items-center gap-3 px-4 py-3">
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-primary">{f.vencimento ? nomeDoMes(f.vencimento, lang) : f.descricao}</span>
                        <Badge tone={SITUACAO_TOM[s]}>{t(`mensalidades.s.${s}`)}</Badge>
                      </span>
                      <span className={cn('block text-sm', s === 'vencido' ? 'text-status-error' : 'text-ink-muted')}>{detalhe(s, f)}</span>
                    </span>
                    <span className="num shrink-0 font-semibold text-ink">{moeda(f.valor)}</span>
                    {f.urlFatura && (
                      <a href={f.urlFatura} target="_blank" rel="noreferrer" className="icon-btn" aria-label={t('mensalidades.d.viewInvoice')} title={t('mensalidades.d.viewInvoice')}>
                        <ExternalLink className="h-5 w-5" />
                      </a>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </Modal>
  );
}

function LinhaContato({ icone, rotulo, valor, apoio, children }: { icone: ReactNode; rotulo: string; valor: string; apoio?: string; children?: ReactNode }) {
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-soft-green text-primary" aria-hidden>{icone}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-ink-muted">{rotulo}</span>
        <span className="block break-words text-ink">{valor}</span>
        {apoio && <span className="block break-words text-sm text-ink-muted">{apoio}</span>}
      </span>
      {children && <span className="flex shrink-0 items-center gap-1">{children}</span>}
    </li>
  );
}

function AcaoContato({ href, rotulo, icone, externo }: { href: string; rotulo: string; icone: ReactNode; externo?: boolean }) {
  return (
    <a
      href={href}
      className="icon-btn text-accent"
      aria-label={rotulo}
      title={rotulo}
      {...(externo ? { target: '_blank', rel: 'noreferrer' } : {})}
    >
      {icone}
    </a>
  );
}
