import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowLeft, Layers, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { packagesRepo } from '@/repositories/packages';
import { useAuth } from '@/stores/auth';
import type { PacoteTemplateModel } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { currency } from '@/utils/format';
import { cn } from '@/lib/cn';

export default function AdminGerenciadorPacotesPage() {
  const navigate = useNavigate();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const [items, setItems] = useState<PacoteTemplateModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<PacoteTemplateModel | null>(null);

  const load = async () => {
    if (!clinicaAtivaId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const list = await packagesRepo.listTemplates(clinicaAtivaId, false);
      setItems(list);
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao carregar pacotes.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (p) =>
        p.titulo.toLowerCase().includes(q) ||
        (p.descricao ?? '').toLowerCase().includes(q)
    );
  }, [items, search]);

  const handleToggleActive = async (p: PacoteTemplateModel) => {
    try {
      await packagesRepo.updateTemplate(p.id, { ativo: !p.ativo });
      await load();
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao alterar status.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await packagesRepo.cancelContract(deleteTarget.id).catch(() => {});
      await packagesRepo.updateTemplate(deleteTarget.id, { ativo: false });
      toast.success('Pacote desativado.');
      setDeleteTarget(null);
      await load();
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao desativar.');
    }
  };

  return (
    <div>
      <PageHeader
        title="Gerenciador de Pacotes"
        subtitle={`${items.length} pacotes cadastrados`}
        actions={
          <div className="flex gap-2">
            <Button
              variant="text"
              leftIcon={<ArrowLeft className="h-4 w-4" />}
              onClick={() => navigate('/admin/servicos')}
            >
              Voltar
            </Button>
            <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => navigate('/admin/servicos/pacotes/novo')}>
              Novo pacote
            </Button>
          </div>
        }
      />

      <Card className="mb-4">
        <Input
          leftIcon={<Search className="h-4 w-4" />}
          placeholder="Buscar pacote..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </Card>

      {loading ? (
        <Loading />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Layers className="h-10 w-10" />}
          title="Nenhum pacote cadastrado"
          action={
            <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => navigate('/admin/servicos/pacotes/novo')}>
              Cadastrar
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((p) => {
            const promo =
              p.precoPromocional != null && p.precoPromocional > 0 && p.precoPromocional < p.valorTotal;
            return (
              <Card key={p.id} className={cn(!p.ativo && 'opacity-60')}>
                <div className="flex items-start gap-3">
                  <div className="h-14 w-14 flex-shrink-0 overflow-hidden rounded-lg bg-soft-gold">
                    {p.imagemUrl ? (
                      <img src={p.imagemUrl} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-accent">
                        <Layers className="h-5 w-5" />
                      </div>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="truncate font-display text-base font-bold text-primary">{p.titulo}</p>
                    <p className="line-clamp-2 text-xs text-ink-muted">{p.descricao ?? '—'}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      {promo ? (
                        <>
                          <span className="text-sm font-bold text-accent">{currency(p.precoPromocional!)}</span>
                          <span className="text-xs text-ink-muted line-through">{currency(p.valorTotal)}</span>
                          <Badge tone="warning">OFERTA</Badge>
                        </>
                      ) : (
                        <span className="text-sm font-bold text-primary">{currency(p.valorTotal)}</span>
                      )}
                      <span className="text-[10px] text-ink-muted">· {p.quantidadeSessoes} sessões</span>
                    </div>
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between">
                  <label className="inline-flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={p.ativo}
                      onChange={() => handleToggleActive(p)}
                      className="h-4 w-4 accent-primary"
                    />
                    <span className="font-semibold text-primary">{p.ativo ? 'Ativo' : 'Inativo'}</span>
                  </label>
                  <div className="flex gap-1">
                    <button
                      onClick={() => navigate('/admin/servicos/pacotes/editar', { state: { pacote: p } })}
                      className="rounded-md p-1.5 text-ink-muted hover:bg-bg hover:text-primary"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => setDeleteTarget(p)}
                      className="rounded-md p-1.5 text-ink-muted hover:bg-bg hover:text-status-error"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        title="Desativar pacote?"
        message={`Deseja desativar "${deleteTarget?.titulo}"? Contratos ativos serão cancelados.`}
        variant="danger"
        confirmLabel="Desativar"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
