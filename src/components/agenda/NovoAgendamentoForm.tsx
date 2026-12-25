import { useState, type ReactNode } from 'react';
import { CalendarDays, Check } from 'lucide-react';
import type { PacoteTemplateModel, ProfileModel, ServiceModel } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { Avatar } from '@/components/common/Avatar';
import { Loading } from '@/components/common/Loading';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { Button } from '@/components/ui/Button';
import { moeda, mascaraTelefone } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { CampoBusca } from '@/components/ui/CampoBusca';
import { iconeSistema } from '@/components/icons/IconeSistema';

const VazioClientes = iconeSistema('vazio-clientes');
const VazioProcedimentos = iconeSistema('vazio-procedimentos');
const Brilho = iconeSistema('brilho');
const Pacotes = iconeSistema('vazio-pacotes');
const Usuario = iconeSistema('user');

export type NovoAgendamentoStep = 'procedure' | 'client';

/**
 * Cliente na busca da equipe. `vinculado: false` é cliente de outra clínica, achada por e-mail ou
 * telefone exatos: vem só com o nome abreviado ("Mariana V."), sem contato nem foto.
 */
export type ClienteOpcao = ProfileModel & { vinculado?: boolean };

/** Busca aparece quando a lista passa disso (mesma regra do pacote). */
const BUSCA_A_PARTIR = 6;

/**
 * Novo agendamento (admin e profissional), em dois passos: o que vai ser feito
 * e para quem. Só a apresentação; os dados e o "Escolher horário" ficam em cada página.
 * Regra no DESIGN.md › Admin e profissional no celular › Novo agendamento.
 */
export function NovoAgendamentoForm(props: {
  step: NovoAgendamentoStep;
  onStepChange: (s: NovoAgendamentoStep) => void;
  onCancel: () => void;
  onNext: () => void;
  // passo 1
  loadingProcedures: boolean;
  totalProcedures: number;
  procedureSearch: string;
  onProcedureSearch: (v: string) => void;
  services: ServiceModel[];
  packages: PacoteTemplateModel[];
  selectedService: ServiceModel | null;
  selectedPackage: PacoteTemplateModel | null;
  onPickService: (s: ServiceModel) => void;
  onPickPackage: (p: PacoteTemplateModel) => void;
  emptyProceduresText: string;
  // passo 2
  loadingClients: boolean;
  clientSearch: string;
  onClientSearch: (v: string) => void;
  clients: ClienteOpcao[];
  selectedClient: ProfileModel | null;
  onPickClient: (c: ProfileModel) => void;
  /** Pede à cliente de outra clínica para virar cliente desta. Ela aceita no app. */
  onRequestLink: (c: ClienteOpcao) => Promise<void>;
}) {
  const t = useT();
  const { step } = props;
  const n = step === 'procedure' ? 1 : 2;
  const podeAvancar = step === 'procedure' ? !!(props.selectedService || props.selectedPackage) : !!props.selectedClient;

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader
        back={step === 'client' ? () => props.onStepChange('procedure') : props.onCancel}
        title={t('profissional.novoAgendamento')}
      />

      {/* Progresso: dois traços, o do passo atual em verde */}
      <div className="mb-6 flex gap-2" role="progressbar" aria-valuemin={1} aria-valuemax={2} aria-valuenow={n}
        aria-label={t('novoAgendamento.stepOf', { n })}>
        <span className="h-1 flex-1 rounded-full bg-primary" />
        <span className={cn('h-1 flex-1 rounded-full transition-colors', n === 2 ? 'bg-primary' : 'bg-divider')} />
      </div>

      <div key={step} className="anim-swap">
        {step === 'procedure' ? <PassoProcedimento {...props} /> : <PassoCliente {...props} />}
      </div>

      <StickyActionBar bleed stack>
        <Button
          onClick={props.onNext}
          disabled={!podeAvancar}
          leftIcon={step === 'procedure' && !props.selectedClient ? <Usuario className="h-4 w-4" /> : <CalendarDays className="h-4 w-4" />}
          className="w-full"
        >
          {step === 'procedure' && !props.selectedClient ? t('novoAgendamento.nextClient') : t('novoAgendamento.nextTime')}
        </Button>
        {step === 'procedure' ? (
          <Button variant="cancel" onClick={props.onCancel}>
            {t('comum.cancelar')}
          </Button>
        ) : (
          <Button variant="text" onClick={() => props.onStepChange('procedure')}>
            {t('comum.voltar')}
          </Button>
        )}
      </StickyActionBar>
    </div>
  );
}

type Props = Parameters<typeof NovoAgendamentoForm>[0];

const sessoes = (t: ReturnType<typeof useT>, n: number) =>
  n === 1 ? t('novoAgendamento.sessionsOne') : t('novoAgendamento.sessionsN', { n });

function PassoProcedimento(p: Props) {
  const t = useT();
  const vazio = p.services.length === 0 && p.packages.length === 0;
  return (
    <section>
      {/* A cliente já escolhida (veio de outra tela, ou voltou do passo 2), com atalho para trocar */}
      {p.selectedClient && (
        <div className="mb-6 flex items-center gap-3 rounded-2xl bg-bg-card p-4 shadow-card">
          <Avatar src={p.selectedClient.avatarUrl} name={p.selectedClient.nomeCompleto} size={48} />
          <div className="min-w-0 flex-1">
            <p className="meta-label">{t('novoAgendamento.clientTitle')}</p>
            <p className="truncate text-base font-semibold text-primary">{p.selectedClient.nomeCompleto}</p>
          </div>
          <button
            type="button"
            onClick={() => p.onStepChange('client')}
            className="min-h-10 shrink-0 text-sm font-semibold text-primary underline-offset-4 hover:underline"
          >
            {t('novoAgendamento.change')}
          </button>
        </div>
      )}
      <p className="eyebrow">{t('novoAgendamento.stepOf', { n: 1 })}</p>
      <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('novoAgendamento.whatTitle')}</h2>

      {p.totalProcedures > BUSCA_A_PARTIR && (
        <div className="mb-4">
          <CampoBusca
            placeholder={t('profissional.novoag.searchProc')}
            aria-label={t('profissional.novoag.searchProc')}
            value={p.procedureSearch}
            onChange={p.onProcedureSearch}
          />
        </div>
      )}

      {p.loadingProcedures ? (
        <Loading label={t('profissional.novoag.loadingProc')} />
      ) : vazio ? (
        <EmptyState variant="compact" icon={<VazioProcedimentos />} title={p.emptyProceduresText} />
      ) : (
        <div className="flex flex-col gap-6">
          {p.services.length > 0 && (
            <Grupo titulo={t('navegacao.servicos')}>
              {p.services.map((s) => (
                <Opcao
                  key={s.id}
                  selecionado={p.selectedService?.id === s.id}
                  onClick={() => p.onPickService(s)}
                  midia={<Miniatura url={s.imagemUrl} icone={<Brilho className="h-5 w-5 text-primary" />} />}
                  titulo={s.nome}
                  apoio={`${moeda(s.preco)} · ${s.duracaoMinutos} min`}
                />
              ))}
            </Grupo>
          )}
          {p.packages.length > 0 && (
            <Grupo titulo={t('profissional.novoag.packages')}>
              {p.packages.map((pk) => (
                <Opcao
                  key={pk.id}
                  selecionado={p.selectedPackage?.id === pk.id}
                  onClick={() => p.onPickPackage(pk)}
                  midia={<Miniatura url={pk.imagemUrl} icone={<Pacotes className="h-5 w-5 text-accent-ink" />} dourado />}
                  titulo={pk.titulo}
                  apoio={`${sessoes(t, pk.quantidadeSessoes)} · ${moeda(pk.valorTotal)}`}
                />
              ))}
            </Grupo>
          )}
        </div>
      )}
    </section>
  );
}

function PassoCliente(p: Props) {
  const t = useT();
  const svc = p.selectedService;
  const pk = p.selectedPackage;
  // A escolhida aparece sempre, mesmo fora da primeira página da lista.
  const escolhida = p.selectedClient;
  const falta = !!escolhida && !p.clientSearch.trim() && !p.clients.some((c) => c.id === escolhida.id);
  const daClinica: ClienteOpcao[] = [
    ...(falta ? [escolhida] : []),
    ...p.clients.filter((c) => c.vinculado !== false),
  ];
  const deFora = p.clients.filter((c) => c.vinculado === false);
  return (
    <div className="flex flex-col gap-6">
      {/* O que já foi escolhido, com atalho para trocar */}
      {(svc || pk) && (
        <div className="flex items-center gap-3 rounded-2xl bg-bg-card p-4 shadow-card">
          {svc ? (
            <Miniatura url={svc.imagemUrl} icone={<Brilho className="h-5 w-5 text-primary" />} />
          ) : (
            <Miniatura url={pk?.imagemUrl} icone={<Pacotes className="h-5 w-5 text-accent-ink" />} dourado />
          )}
          <div className="min-w-0 flex-1">
            <p className="meta-label">{t('profissional.novoag.stepProcedure')}</p>
            <p className="truncate text-base font-semibold text-primary">{svc?.nome ?? pk?.titulo}</p>
            <p className="num text-sm text-ink-muted">
              {svc
                ? `${moeda(svc.preco)} · ${svc.duracaoMinutos} min`
                : `${sessoes(t, pk!.quantidadeSessoes)} · ${moeda(pk!.valorTotal)}`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => p.onStepChange('procedure')}
            className="min-h-10 shrink-0 text-sm font-semibold text-primary underline-offset-4 hover:underline"
          >
            {t('novoAgendamento.change')}
          </button>
        </div>
      )}

      <section>
        <p className="eyebrow">{t('novoAgendamento.stepOf', { n: 2 })}</p>
        <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('novoAgendamento.clientTitle')}</h2>
        <div className="mb-4">
          <CampoBusca
            placeholder={t('profissional.novoag.searchClient')}
            aria-label={t('profissional.novoag.searchClient')}
            value={p.clientSearch}
            onChange={p.onClientSearch}
          />
        </div>
        {p.loadingClients && p.clients.length === 0 ? (
          <Loading label={t('profissional.novoag.loadingClients')} />
        ) : daClinica.length + deFora.length === 0 ? (
          <EmptyState variant="compact" icon={<VazioClientes />} title={t('profissional.novoag.noClients')} />
        ) : (
          <div className="flex flex-col gap-6">
            {daClinica.length > 0 && (
              <Lista rotulo={t('novoAgendamento.clientTitle')}>
                {daClinica.map((c) => (
                  <Opcao
                    key={c.id}
                    selecionado={p.selectedClient?.id === c.id}
                    onClick={() => p.onPickClient(c)}
                    midia={<Avatar src={c.avatarUrl} name={c.nomeCompleto} size={48} />}
                    titulo={c.nomeCompleto}
                    apoio={c.telefone ? mascaraTelefone(c.telefone) : c.email}
                  />
                ))}
              </Lista>
            )}
            {deFora.length > 0 && (
              <div>
                <p className="meta-label mb-1">{t('novoAgendamento.outsideTitle')}</p>
                <p className="mb-2 text-sm text-ink-muted">{t('novoAgendamento.outsideHint')}</p>
                <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
                  {deFora.map((c) => (
                    <ClienteDeFora key={c.id} cliente={c} onRequestLink={p.onRequestLink} />
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

/** Cliente de outra clínica: não dá para escolher; a equipe pede a permissão dela. */
function ClienteDeFora({
  cliente,
  onRequestLink,
}: {
  cliente: ClienteOpcao;
  onRequestLink: (c: ClienteOpcao) => Promise<void>;
}) {
  const t = useT();
  const [estado, setEstado] = useState<'livre' | 'enviando' | 'enviado'>('livre');
  const pedir = async () => {
    setEstado('enviando');
    try {
      await onRequestLink(cliente);
      setEstado('enviado');
    } catch {
      setEstado('livre');
    }
  };
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <Avatar src={cliente.avatarUrl} name={cliente.nomeCompleto} size={48} />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-base font-semibold text-primary">{cliente.nomeCompleto}</span>
        <span className="block text-sm text-ink-muted">{t('novoAgendamento.hasAccount')}</span>
      </span>
      {estado === 'enviado' ? (
        <span className="flex shrink-0 items-center gap-1 text-sm font-semibold text-primary">
          <Check className="h-4 w-4" aria-hidden />
          {t('novoAgendamento.requestSent')}
        </span>
      ) : (
        <Button type="button" variant="outline" size="sm" loading={estado === 'enviando'} onClick={pedir}>
          {t('novoAgendamento.requestLink')}
        </Button>
      )}
    </li>
  );
}

function Grupo({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div>
      <p className="meta-label mb-2">{titulo}</p>
      <Lista rotulo={titulo}>{children}</Lista>
    </div>
  );
}

function Lista({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <ul role="radiogroup" aria-label={rotulo} className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
      {children}
    </ul>
  );
}

/** Linha escolhível: mídia, título verde, apoio em cinza e marcador redondo à direita. */
function Opcao({
  selecionado,
  onClick,
  midia,
  titulo,
  apoio,
}: {
  selecionado: boolean;
  onClick: () => void;
  midia: ReactNode;
  titulo: string;
  apoio?: string | null;
}) {
  return (
    <li className={cn('transition-colors', selecionado && 'bg-primary/5')}>
      <button
        type="button"
        role="radio"
        aria-checked={selecionado}
        onClick={onClick}
        className="flex w-full items-center gap-3 px-4 py-3 text-left"
      >
        {midia}
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-base font-semibold text-primary">{titulo}</span>
          {apoio && <span className="num block truncate text-sm text-ink-muted">{apoio}</span>}
        </span>
        <span
          aria-hidden
          className={cn(
            'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors',
            selecionado ? 'border-primary' : 'border-divider',
          )}
        >
          {selecionado && <span className="h-2.5 w-2.5 rounded-full bg-primary" />}
        </span>
      </button>
    </li>
  );
}

function Miniatura({ url, icone, dourado }: { url?: string | null; icone: ReactNode; dourado?: boolean }) {
  return (
    <span
      className={cn(
        'flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl',
        dourado ? 'bg-soft-gold' : 'bg-soft-green',
      )}
    >
      {url ? <img loading="lazy" decoding="async" src={url} alt="" className="h-full w-full object-cover" /> : icone}
    </span>
  );
}
