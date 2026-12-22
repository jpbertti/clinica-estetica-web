import type { ReactNode } from 'react';
import { Trash2 } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { SecaoForm } from '@/components/common/SecaoForm';
import { useT } from '@/i18n';
import { categorizeModelos } from './categorize';

const Copiar = iconeSistema('copiar');

interface ModeloItem {
  id: string;
  nome: string;
  descricao?: string | null;
  criadoPor?: string | null;
  criadoPorNome?: string | null;
}

/** Uma linha da lista: ícone, nome em Playfair, descrição em cinza, copiar e (se editável) inativar. */
function LinhaModelo<T extends ModeloItem>({
  m,
  icone,
  editavel,
  busy,
  onAbrir,
  onCopiar,
  onInativar,
}: {
  m: T;
  icone: ReactNode;
  editavel: boolean;
  busy: boolean;
  onAbrir: (m: T) => void;
  onCopiar: (m: T) => void;
  onInativar: (m: T) => void;
}) {
  const t = useT();
  const corpo = (
    <>
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-soft-green text-primary [&>svg]:h-5 [&>svg]:w-5">
        {icone}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-display text-lg font-bold text-primary">{m.nome}</span>
        {m.descricao && <span className="block truncate text-sm text-ink-muted">{m.descricao}</span>}
      </span>
    </>
  );
  return (
    <li className="flex items-center gap-1 pr-2">
      {editavel ? (
        <button
          type="button"
          onClick={() => onAbrir(m)}
          className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4 text-left transition-colors duration-fast hover:bg-bg focus-visible:bg-bg focus-visible:outline-none"
        >
          {corpo}
        </button>
      ) : (
        <div className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4">{corpo}</div>
      )}
      <button
        type="button"
        onClick={() => onCopiar(m)}
        disabled={busy}
        className="icon-btn disabled:opacity-40"
        aria-label={`${t('modelos.copyToMine')}: ${m.nome}`}
        title={t('modelos.copyToMine')}
      >
        <Copiar />
      </button>
      {editavel && (
        <button
          type="button"
          onClick={() => onInativar(m)}
          disabled={busy}
          className="icon-btn text-status-error hover:text-status-error disabled:opacity-40"
          aria-label={`${t('modelos.inactivate')}: ${m.nome}`}
          title={t('modelos.inactivate')}
        >
          <Trash2 className="h-5 w-5" />
        </button>
      )}
    </li>
  );
}

/** Modelos agrupados em seções: da clínica, meus e de outros profissionais. */
export function ListaModelos<T extends ModeloItem>({
  modelos,
  userId,
  adminIds,
  isAdmin,
  icone,
  busy,
  onAbrir,
  onCopiar,
  onInativar,
}: {
  modelos: T[];
  userId: string | null;
  adminIds: Set<string>;
  isAdmin: boolean;
  icone: ReactNode;
  busy: boolean;
  onAbrir: (m: T) => void;
  onCopiar: (m: T) => void;
  onInativar: (m: T) => void;
}) {
  const t = useT();
  const { clinica, meus, outros } = categorizeModelos(modelos, userId, adminIds);
  const contagem = (n: number) => (n === 1 ? t('modelos.countOne') : t('modelos.countMany', { n }));

  const lista = (itens: T[], editavel: boolean) => (
    <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
      {itens.map((m) => (
        <LinhaModelo
          key={m.id}
          m={m}
          icone={icone}
          editavel={editavel}
          busy={busy}
          onAbrir={onAbrir}
          onCopiar={onCopiar}
          onInativar={onInativar}
        />
      ))}
    </ul>
  );

  return (
    <>
      {clinica.length > 0 && (
        <SecaoForm eyebrow={t('modelos.section.clinica')} titulo={t('modelos.clinicTitle')} apoio={contagem(clinica.length)}>
          {lista(clinica, isAdmin)}
        </SecaoForm>
      )}
      {meus.length > 0 && (
        <SecaoForm eyebrow={t('modelos.eyebrowMine')} titulo={t('modelos.section.meus')} apoio={contagem(meus.length)}>
          {lista(meus, true)}
        </SecaoForm>
      )}
      {outros.map((g) => (
        <SecaoForm
          key={g.criadorId}
          eyebrow={t('modelos.eyebrowShared')}
          titulo={`${t('modelos.section.outrosPrefix')}${g.criadorNome}`}
          apoio={t('modelos.sharedHint')}
        >
          {lista(g.modelos, false)}
        </SecaoForm>
      ))}
    </>
  );
}
