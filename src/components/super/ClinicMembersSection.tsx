import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import {
  Plus,
  Search,
  ShieldOff,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { clinicasRepo } from '@/repositories/clinicas';
import { professionalsRepo } from '@/repositories/professionals';
import type { ClinicaPapel } from '@/types/models';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Avatar } from '@/components/common/Avatar';
import { Modal } from '@/components/dialogs/Modal';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { SecaoForm } from '@/components/common/SecaoForm';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';
import { useEvento } from '@/hooks/useEvento';

type Member = Awaited<ReturnType<typeof clinicasRepo.listMembersOf>>[number];

const PAPEIS: { value: ClinicaPapel; labelKey: string; tone: 'success' | 'info' | 'warning' }[] = [
  { value: 'admin', labelKey: 'superClinicas.roleAdmin', tone: 'success' },
  { value: 'profissional', labelKey: 'superClinicas.roleProf', tone: 'info' },
  { value: 'parceiro', labelKey: 'superClinicas.rolePartner', tone: 'warning' },
];

export function ClinicMembersSection({ clinicaId }: { clinicaId: string }) {
  const t = useT();
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [toRemove, setToRemove] = useState<Member | null>(null);
  const [tirar2fa, setTirar2fa] = useState<Member | null>(null);

  const load = useEvento(async () => {
    setLoading(true);
    try {
      const list = await clinicasRepo.listMembersOf(clinicaId);
      setMembers(list);
    } catch (e) {
      toast.error(humanizeError(e, t('superClinicas.membersLoadError')));
    } finally {
      setLoading(false);
    }
  });

  useEffect(() => {
    load();
  }, [clinicaId, load]);

  const handleChangeRole = async (m: Member, novoPapel: ClinicaPapel) => {
    if (m.papel === novoPapel) return;
    try {
      await clinicasRepo.linkProfessional({
        profissionalId: m.profissionalId,
        clinicaId,
        papel: novoPapel,
      });
      toast.success(t('superClinicas.roleUpdated'));
      load();
    } catch (e) {
      toast.error(humanizeError(e, t('superClinicas.roleUpdateError')));
    }
  };

  const handleRemove = async () => {
    if (!toRemove) return;
    try {
      await clinicasRepo.unlinkProfessional(toRemove.profissionalId, clinicaId);
      toast.success(`${toRemove.nome} ${t('superClinicas.unlinkedSuffix')}`);
      setToRemove(null);
      load();
    } catch (e) {
      toast.error(humanizeError(e, t('superClinicas.unlinkError')));
    }
  };

  const handleRemover2fa = async () => {
    if (!tirar2fa) return;
    try {
      const n = await clinicasRepo.removerDoisFatores(tirar2fa.profissionalId);
      toast.success(n > 0 ? `${tirar2fa.nome}: ${t('superClinicas.remove2faDone')}` : `${tirar2fa.nome}: ${t('superClinicas.remove2faNone')}`);
      setTirar2fa(null);
    } catch (e) {
      toast.error(humanizeError(e, t('superClinicas.remove2faError')));
    }
  };

  return (
    <>
      <SecaoForm
        eyebrow={t('superClinicas.eyebrowTeam')}
        titulo={`${t('superClinicas.members')} · ${members.length}`}
        apoio={t('superClinicas.membersHint')}
        acao={
          <Button variant="outline" size="sm" leftIcon={<Plus className="h-4 w-4" />} onClick={() => setAdding(true)}>
            {t('superClinicas.add')}
          </Button>
        }
      >
        {loading ? (
          <Loading variant="lista" />
        ) : members.length === 0 ? (
          <EmptyState
            variant="compact"
            icon={<Users className="h-10 w-10" />}
            title={t('superClinicas.noMembers')}
            description={t('superClinicas.noMembersDesc')}
          />
        ) : (
          <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
            {members.map((m) => {
              const papelMeta = PAPEIS.find((p) => p.value === m.papel) ?? PAPEIS[1];
              return (
                <li key={m.profissionalId} className="flex items-center gap-3 px-4 py-3">
                  <Avatar src={m.avatarUrl} name={m.nome} size={44} />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-lg font-bold leading-snug text-primary">{m.nome}</span>
                      <Badge tone={papelMeta.tone}>{t(papelMeta.labelKey)}</Badge>
                    </p>
                    <p className="truncate text-sm text-ink-muted">{m.email}</p>
                    <label className="mt-2 flex items-center gap-2 text-sm text-ink-muted">
                      <span className="shrink-0">{t('superClinicas.changeRole')}</span>
                      <select
                        value={m.papel}
                        onChange={(e) => handleChangeRole(m, e.target.value as ClinicaPapel)}
                        className="input-field h-9 w-auto py-0 text-sm"
                      >
                        {PAPEIS.map((p) => (
                          <option key={p.value} value={p.value}>
                            {t(p.labelKey)}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTirar2fa(m)}
                    className="icon-btn shrink-0"
                    aria-label={`${t('superClinicas.remove2fa')}: ${m.nome}`}
                    title={t('superClinicas.remove2fa')}
                  >
                    <ShieldOff className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setToRemove(m)}
                    className="icon-btn shrink-0 text-status-error hover:text-status-error"
                    aria-label={`${t('superClinicas.unlinkTitle')}: ${m.nome}`}
                    title={t('superClinicas.unlinkTitle')}
                  >
                    <Trash2 className="h-5 w-5" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </SecaoForm>

      <AddMemberModal
        open={adding}
        onClose={() => setAdding(false)}
        clinicaId={clinicaId}
        onSaved={() => {
          setAdding(false);
          load();
        }}
      />

      <ConfirmDialog
        open={!!toRemove}
        onCancel={() => setToRemove(null)}
        onConfirm={handleRemove}
        title={t('superClinicas.unlinkConfirmTitle')}
        message={`${toRemove?.nome ?? ''} ${t('superClinicas.unlinkConfirmMsg')}`}
        confirmLabel={t('superClinicas.unlink')}
        variant="danger"
      />

      <ConfirmDialog
        open={!!tirar2fa}
        onCancel={() => setTirar2fa(null)}
        onConfirm={handleRemover2fa}
        title={t('superClinicas.remove2faTitle')}
        message={`${tirar2fa?.nome ?? ''} ${t('superClinicas.remove2faMsg')}`}
        confirmLabel={t('superClinicas.remove2fa')}
        variant="danger"
      />
    </>
  );
}

/* ====================== Modal: Adicionar Membro ====================== */

type Mode = 'existing' | 'new';

function AddMemberModal({
  open,
  onClose,
  clinicaId,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  clinicaId: string;
  onSaved: () => void;
}) {
  const t = useT();
  const [mode, setMode] = useState<Mode>('existing');
  const [saving, setSaving] = useState(false);

  // Modo "vincular existente"
  const [searchEmail, setSearchEmail] = useState('');
  const [searching, setSearching] = useState(false);
  const [found, setFound] = useState<Awaited<
    ReturnType<typeof clinicasRepo.findProfileByEmail>
  > | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [papelExisting, setPapelExisting] = useState<ClinicaPapel>('profissional');

  // Modo "criar novo"
  const [novoNome, setNovoNome] = useState('');
  const [novoEmail, setNovoEmail] = useState('');
  const [novoPassword, setNovoPassword] = useState('');
  const [novoTelefone, setNovoTelefone] = useState('');
  const [novoCargo, setNovoCargo] = useState('');
  const [novoPapel, setNovoPapel] = useState<ClinicaPapel>('profissional');

  useEffect(() => {
    if (!open) {
      // reset
      setMode('existing');
      setSearchEmail('');
      setFound(null);
      setSearchError(null);
      setPapelExisting('profissional');
      setNovoNome('');
      setNovoEmail('');
      setNovoPassword('');
      setNovoTelefone('');
      setNovoCargo('');
      setNovoPapel('profissional');
    }
  }, [open]);

  const search = async () => {
    if (!searchEmail.trim()) return;
    setSearching(true);
    setFound(null);
    setSearchError(null);
    try {
      const p = await clinicasRepo.findProfileByEmail(searchEmail);
      if (!p) {
        setSearchError(t('superClinicas.noUserEmail'));
      } else {
        setFound(p);
      }
    } catch (e) {
      setSearchError(humanizeError(e, t('superClinicas.searchError')));
    } finally {
      setSearching(false);
    }
  };

  const linkExisting = async () => {
    if (!found) return;
    setSaving(true);
    try {
      await clinicasRepo.linkProfessional({
        profissionalId: found.id,
        clinicaId,
        papel: papelExisting,
      });
      toast.success(`${found.nome} ${t('superClinicas.linkedSuffix')}`);
      onSaved();
    } catch (e) {
      toast.error(humanizeError(e, t('superClinicas.linkError')));
    } finally {
      setSaving(false);
    }
  };

  const createNew = async () => {
    if (!novoNome.trim() || !novoEmail.trim() || !novoPassword.trim()) {
      toast.error(t('superClinicas.nameEmailPwdRequired'));
      return;
    }
    if (novoPassword.length < 8) {
      toast.error(t('superClinicas.pwdMin'));
      return;
    }
    setSaving(true);
    try {
      await professionalsRepo.createWithAuth({
        clinicaId,
        nomeCompleto: novoNome.trim(),
        email: novoEmail.trim(),
        password: novoPassword,
        cargo: novoCargo.trim(),
        telefone: novoTelefone.trim(),
        tipo: novoPapel === 'admin' ? 'admin' : 'profissional',
        papel: novoPapel,
        comissaoAgendamentosPercentual: 0,
        comissaoProdutosPercentual: 0,
        ativo: true,
      });
      toast.success(`${novoNome} ${t('superClinicas.createdLinkedSuffix')}`);
      onSaved();
    } catch (e) {
      toast.error(humanizeError(e, t('superClinicas.createUserError')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('superClinicas.addMember')}
      subtitle={t('superClinicas.addMemberSub')}
      icon={<UserPlus className="h-5 w-5" />}
      size="lg"
      disableBackdropClose
    >
      <div className="concentric mb-4 flex border border-divider bg-bg">
        {(['existing', 'new'] as Mode[]).map((m) => (
          <button type="button"
            key={m}
            onClick={() => setMode(m)}
            className={cn(
              'flex-1 px-3 py-2 text-sm font-semibold transition',
              mode === m ? 'bg-bg-card text-primary shadow-card' : 'text-ink-muted'
            )}
          >
            {m === 'existing' ? t('superClinicas.linkExisting') : t('superClinicas.createNew')}
          </button>
        ))}
      </div>

      {mode === 'existing' ? (
        <div className="space-y-4">
          <div className="flex items-end gap-2">
            <Input
              label={t('superClinicas.userEmail')}
              type="email"
              value={searchEmail}
              onChange={(e) => setSearchEmail(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  search();
                }
              }}
              placeholder={t('superClinicas.userEmailPlaceholder')}
              className="flex-1"
            />
            <Button
              onClick={search}
              loading={searching}
              leftIcon={<Search className="h-4 w-4" />}
            >
              {t('appCliente.svcs.search')}
            </Button>
          </div>

          {searchError && (
            <p className="text-sm font-semibold text-status-error">{searchError}</p>
          )}

          {found && (
            <Card className="bg-bg">
              <div className="flex items-center gap-3">
                <Avatar src={found.avatarUrl} name={found.nome} size={48} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold text-primary">{found.nome}</p>
                  <p className="truncate text-xs text-ink-muted">{found.email}</p>
                  <p className="meta-label mt-1">
                    {t('superClinicas.currentType')} {found.tipo}
                  </p>
                </div>
              </div>
              <div className="mt-3">
                <label className="label">{t('superClinicas.roleInClinic')}</label>
                <select
                  value={papelExisting}
                  onChange={(e) => setPapelExisting(e.target.value as ClinicaPapel)}
                  className="input-field"
                >
                  {PAPEIS.map((p) => (
                    <option key={p.value} value={p.value}>
                      {t(p.labelKey)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="mt-4 flex justify-end gap-2">
                <Button variant="cancel" onClick={onClose} disabled={saving}>
                  {t('comum.cancelar')}
                </Button>
                <Button onClick={linkExisting} loading={saving}>
                  {t('superClinicas.link')}
                </Button>
              </div>
            </Card>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid gap-3 md:grid-cols-2">
            <Input
              label={t('superClinicas.fullName')}
              value={novoNome}
              onChange={(e) => setNovoNome(e.target.value)}
              className="md:col-span-2"
            />
            <Input
              label={t('superClinicas.email')}
              type="email"
              value={novoEmail}
              onChange={(e) => setNovoEmail(e.target.value)}
            />
            <Input
              label={t('superClinicas.pwdMinLabel')}
              type="password"
              value={novoPassword}
              onChange={(e) => setNovoPassword(e.target.value)}
            />
            <Input
              label={t('appCliente.perfil.fieldPhone')}
              value={novoTelefone}
              onChange={(e) => setNovoTelefone(e.target.value)}
            />
            <Input
              label={t('superClinicas.roleTitle')}
              value={novoCargo}
              onChange={(e) => setNovoCargo(e.target.value)}
              placeholder={t('superClinicas.roleTitlePlaceholder')}
            />
            <div className="md:col-span-2">
              <label className="label">{t('superClinicas.roleInClinic')}</label>
              <select
                value={novoPapel}
                onChange={(e) => setNovoPapel(e.target.value as ClinicaPapel)}
                className="input-field"
              >
                {PAPEIS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {t(p.labelKey)}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="cancel" onClick={onClose} disabled={saving}>
              {t('comum.cancelar')}
            </Button>
            <Button onClick={createNew} loading={saving}>
              {t('superClinicas.createAndLink')}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
