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

type Member = Awaited<ReturnType<typeof clinicasRepo.listMembersOf>>[number];

const PAPEIS: { value: ClinicaPapel; label: string; tone: 'success' | 'info' | 'warning' }[] = [
  { value: 'admin', label: 'Admin', tone: 'success' },
  { value: 'profissional', label: 'Profissional', tone: 'info' },
  { value: 'parceiro', label: 'Parceiro', tone: 'warning' },
];

export function ClinicMembersSection({ clinicaId }: { clinicaId: string }) {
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
      toast.error(e?.message ?? 'Erro ao carregar membros.');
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
      toast.success('Papel atualizado.');
      load();
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao atualizar papel.');
    }
  };

  const handleRemove = async () => {
    if (!toRemove) return;
    try {
      await clinicasRepo.unlinkProfessional(toRemove.profissionalId, clinicaId);
      toast.success(`${toRemove.nome} desvinculado da clínica.`);
      setToRemove(null);
      load();
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao desvincular.');
    }
  };

  return (
    <>
      <Card>
        <div className="mb-4 flex items-center justify-between">
          <h3 className="inline-flex items-center gap-2 font-display text-lg text-primary">
            <Users className="h-5 w-5" /> Membros
            <span className="ml-1 rounded-full bg-divider/30 px-2 py-0.5 text-xs font-bold text-ink-muted">
              {members.length}
            </span>
          </h3>
          <Button
            leftIcon={<Plus className="h-4 w-4" />}
            onClick={() => setAdding(true)}
            size="sm"
          >
            Adicionar
          </Button>
        </div>

        {loading ? (
          <Loading />
        ) : members.length === 0 ? (
          <EmptyState
            icon={<Users className="h-10 w-10" />}
            title="Nenhum membro vinculado"
            description="Adicione um admin ou profissional para começar a operar esta clínica."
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
                  <Badge tone={papelMeta.tone}>{papelMeta.label}</Badge>
                  <select
                    value={m.papel}
                    onChange={(e) =>
                      handleChangeRole(m, e.target.value as ClinicaPapel)
                    }
                    className="input-field !w-auto !py-1.5 text-xs"
                    title="Alterar papel"
                  >
                    {PAPEIS.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={() => setToRemove(m)}
                    className="rounded-md p-2 text-ink-muted hover:bg-status-error-light hover:text-status-error"
                    title="Desvincular da clínica"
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
        title="Desvincular membro?"
        message={`${toRemove?.nome ?? ''} perderá acesso a esta clínica. O usuário continua existindo na plataforma.`}
        confirmLabel="Desvincular"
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
        setSearchError('Nenhum usuário com esse e-mail. Use a aba "Criar novo" abaixo.');
      } else {
        setFound(p);
      }
    } catch (e: any) {
      setSearchError(e?.message ?? 'Erro ao buscar.');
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
      toast.success(`${found.nome} vinculado à clínica.`);
      onSaved();
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao vincular.');
    } finally {
      setSaving(false);
    }
  };

  const createNew = async () => {
    if (!novoNome.trim() || !novoEmail.trim() || !novoPassword.trim()) {
      toast.error('Nome, e-mail e senha são obrigatórios.');
      return;
    }
    if (novoPassword.length < 6) {
      toast.error('Senha precisa ter pelo menos 6 caracteres.');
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
      toast.success(`${novoNome} criado e vinculado à clínica.`);
      onSaved();
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao criar usuário.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Adicionar membro"
      subtitle="Vincule um usuário existente ou crie um novo para esta clínica"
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
            {m === 'existing' ? 'Vincular existente' : 'Criar novo'}
          </button>
        ))}
      </div>

      {mode === 'existing' ? (
        <div className="space-y-4">
          <div className="flex items-end gap-2">
            <Input
              label="E-mail do usuário"
              type="email"
              value={searchEmail}
              onChange={(e) => setSearchEmail(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  search();
                }
              }}
              placeholder="profissional@exemplo.com"
              className="flex-1"
            />
            <Button
              onClick={search}
              loading={searching}
              leftIcon={<Search className="h-4 w-4" />}
            >
              Buscar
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
                    Tipo atual: {found.tipo}
                  </p>
                </div>
              </div>
              <div className="mt-3">
                <label className="label">Papel nesta clínica</label>
                <select
                  value={papelExisting}
                  onChange={(e) => setPapelExisting(e.target.value as ClinicaPapel)}
                  className="input-field"
                >
                  {PAPEIS.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="mt-4 flex justify-end gap-2">
                <Button variant="text" onClick={onClose} disabled={saving}>
                  Cancelar
                </Button>
                <Button onClick={linkExisting} loading={saving}>
                  Vincular
                </Button>
              </div>
            </Card>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid gap-3 md:grid-cols-2">
            <Input
              label="Nome completo"
              value={novoNome}
              onChange={(e) => setNovoNome(e.target.value)}
              className="md:col-span-2"
            />
            <Input
              label="E-mail"
              type="email"
              value={novoEmail}
              onChange={(e) => setNovoEmail(e.target.value)}
            />
            <Input
              label="Senha (mín. 6)"
              type="password"
              value={novoPassword}
              onChange={(e) => setNovoPassword(e.target.value)}
            />
            <Input
              label="Telefone"
              value={novoTelefone}
              onChange={(e) => setNovoTelefone(e.target.value)}
            />
            <Input
              label="Cargo / título"
              value={novoCargo}
              onChange={(e) => setNovoCargo(e.target.value)}
              placeholder="Esteticista, Dermatologista..."
            />
            <div className="md:col-span-2">
              <label className="label">Papel nesta clínica</label>
              <select
                value={novoPapel}
                onChange={(e) => setNovoPapel(e.target.value as ClinicaPapel)}
                className="input-field"
              >
                {PAPEIS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="text" onClick={onClose} disabled={saving}>
              Cancelar
            </Button>
            <Button onClick={createNew} loading={saving}>
              Criar e vincular
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
