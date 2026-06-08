import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import {
  Plus,
  Search,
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
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';

type Member = Awaited<ReturnType<typeof clinicasRepo.listMembersOf>>[number];

const PAPEIS: { value: ClinicaPapel; labelKey: string; tone: 'success' | 'info' | 'warning' }[] = [
  { value: 'admin', labelKey: 'sup.roleAdmin', tone: 'success' },
  { value: 'profissional', labelKey: 'sup.roleProf', tone: 'info' },
  { value: 'parceiro', labelKey: 'sup.rolePartner', tone: 'warning' },
];

export function ClinicMembersSection({ clinicaId }: { clinicaId: string }) {
  const t = useT();
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [toRemove, setToRemove] = useState<Member | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const list = await clinicasRepo.listMembersOf(clinicaId);
      setMembers(list);
    } catch (e: any) {
      toast.error(e?.message ?? t('sup.membersLoadError'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clinicaId]);

  const handleChangeRole = async (m: Member, novoPapel: ClinicaPapel) => {
    if (m.papel === novoPapel) return;
    try {
      await clinicasRepo.linkProfessional({
        profissionalId: m.profissionalId,
        clinicaId,
        papel: novoPapel,
      });
      toast.success(t('sup.roleUpdated'));
      load();
    } catch (e: any) {
      toast.error(e?.message ?? t('sup.roleUpdateError'));
    }
  };

  const handleRemove = async () => {
    if (!toRemove) return;
    try {
      await clinicasRepo.unlinkProfessional(toRemove.profissionalId, clinicaId);
      toast.success(`${toRemove.nome} ${t('sup.unlinkedSuffix')}`);
      setToRemove(null);
      load();
    } catch (e: any) {
      toast.error(e?.message ?? t('sup.unlinkError'));
    }
  };

  return (
    <>
      <Card>
        <div className="mb-4 flex items-center justify-between">
          <h3 className="inline-flex items-center gap-2 font-display text-lg text-primary">
            <Users className="h-5 w-5" /> {t('sup.members')}
            <span className="ml-1 rounded-full bg-divider/30 px-2 py-0.5 text-xs font-bold text-ink-muted">
              {members.length}
            </span>
          </h3>
          <Button
            leftIcon={<Plus className="h-4 w-4" />}
            onClick={() => setAdding(true)}
            size="sm"
          >
            {t('sup.add')}
          </Button>
        </div>

        {loading ? (
          <Loading />
        ) : members.length === 0 ? (
          <EmptyState
            icon={<Users className="h-10 w-10" />}
            title={t('sup.noMembers')}
            description={t('sup.noMembersDesc')}
          />
        ) : (
          <ul className="divide-y divide-divider">
            {members.map((m) => {
              const papelMeta = PAPEIS.find((p) => p.value === m.papel) ?? PAPEIS[1];
              return (
                <li
                  key={m.profissionalId}
                  className="flex flex-wrap items-center gap-3 py-3"
                >
                  <Avatar src={m.avatarUrl} name={m.nome} size={40} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-primary">{m.nome}</p>
                    <p className="truncate text-xs text-ink-muted">{m.email}</p>
                  </div>
                  <Badge tone={papelMeta.tone}>{t(papelMeta.labelKey)}</Badge>
                  <select
                    value={m.papel}
                    onChange={(e) =>
                      handleChangeRole(m, e.target.value as ClinicaPapel)
                    }
                    className="input-field !w-auto !py-1.5 text-xs"
                    title={t('sup.changeRole')}
                  >
                    {PAPEIS.map((p) => (
                      <option key={p.value} value={p.value}>
                        {t(p.labelKey)}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={() => setToRemove(m)}
                    className="rounded-md p-2 text-ink-muted hover:bg-status-error-light hover:text-status-error"
                    title={t('sup.unlinkTitle')}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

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
        title={t('sup.unlinkConfirmTitle')}
        message={`${toRemove?.nome ?? ''} ${t('sup.unlinkConfirmMsg')}`}
        confirmLabel={t('sup.unlink')}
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
        setSearchError(t('sup.noUserEmail'));
      } else {
        setFound(p);
      }
    } catch (e: any) {
      setSearchError(e?.message ?? t('sup.searchError'));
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
      toast.success(`${found.nome} ${t('sup.linkedSuffix')}`);
      onSaved();
    } catch (e: any) {
      toast.error(e?.message ?? t('sup.linkError'));
    } finally {
      setSaving(false);
    }
  };

  const createNew = async () => {
    if (!novoNome.trim() || !novoEmail.trim() || !novoPassword.trim()) {
      toast.error(t('sup.nameEmailPwdRequired'));
      return;
    }
    if (novoPassword.length < 6) {
      toast.error(t('sup.pwdMin6'));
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
      toast.success(`${novoNome} ${t('sup.createdLinkedSuffix')}`);
      onSaved();
    } catch (e: any) {
      toast.error(e?.message ?? t('sup.createUserError'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('sup.addMember')}
      subtitle={t('sup.addMemberSub')}
      icon={<UserPlus className="h-5 w-5" />}
      size="lg"
      disableBackdropClose
    >
      <div className="mb-4 flex rounded-lg border border-divider bg-bg p-1">
        {(['existing', 'new'] as Mode[]).map((m) => (
          <button
            key={m}
            onClick={() => setMode(m)}
            className={cn(
              'flex-1 rounded-md px-3 py-2 text-sm font-semibold transition',
              mode === m ? 'bg-white text-primary shadow-card' : 'text-ink-muted'
            )}
          >
            {m === 'existing' ? t('sup.linkExisting') : t('sup.createNew')}
          </button>
        ))}
      </div>

      {mode === 'existing' ? (
        <div className="space-y-4">
          <div className="flex items-end gap-2">
            <Input
              label={t('sup.userEmail')}
              type="email"
              value={searchEmail}
              onChange={(e) => setSearchEmail(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  search();
                }
              }}
              placeholder={t('sup.userEmailPlaceholder')}
              className="flex-1"
            />
            <Button
              onClick={search}
              loading={searching}
              leftIcon={<Search className="h-4 w-4" />}
            >
              {t('cli.svcs.search')}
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
                  <p className="mt-1 text-[10px] font-bold uppercase tracking-widest text-accent">
                    {t('sup.currentType')} {found.tipo}
                  </p>
                </div>
              </div>
              <div className="mt-3">
                <label className="label">{t('sup.roleInClinic')}</label>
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
                <Button variant="text" onClick={onClose} disabled={saving}>
                  {t('common.cancelar')}
                </Button>
                <Button onClick={linkExisting} loading={saving}>
                  {t('sup.link')}
                </Button>
              </div>
            </Card>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid gap-3 md:grid-cols-2">
            <Input
              label={t('sup.fullName')}
              value={novoNome}
              onChange={(e) => setNovoNome(e.target.value)}
              className="md:col-span-2"
            />
            <Input
              label={t('sup.email')}
              type="email"
              value={novoEmail}
              onChange={(e) => setNovoEmail(e.target.value)}
            />
            <Input
              label={t('sup.pwdMin6Label')}
              type="password"
              value={novoPassword}
              onChange={(e) => setNovoPassword(e.target.value)}
            />
            <Input
              label={t('cli.perfil.fieldPhone')}
              value={novoTelefone}
              onChange={(e) => setNovoTelefone(e.target.value)}
            />
            <Input
              label={t('sup.roleTitle')}
              value={novoCargo}
              onChange={(e) => setNovoCargo(e.target.value)}
              placeholder={t('sup.roleTitlePlaceholder')}
            />
            <div className="md:col-span-2">
              <label className="label">{t('sup.roleInClinic')}</label>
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
            <Button variant="text" onClick={onClose} disabled={saving}>
              {t('common.cancelar')}
            </Button>
            <Button onClick={createNew} loading={saving}>
              {t('sup.createAndLink')}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
