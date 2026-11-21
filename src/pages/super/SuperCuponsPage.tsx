import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Plus, Pencil, Power, Trash2, Ticket } from 'lucide-react';
import { couponsRepo, type CupomInput } from '@/repositories/coupons';
import type { CupomModel, CupomTipo } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { Button } from '@/components/ui/Button';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { currency, dateBR } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { confirmar } from '@/components/dialogs/ConfirmDialog';

type FormState = {
  id: string | null;
  codigo: string;
  tipo: CupomTipo;
  valor: string;
  descricao: string;
  validade: string;
  maxUsos: string;
  ativo: boolean;
};

const EMPTY: FormState = { id: null, codigo: '', tipo: 'percentual', valor: '', descricao: '', validade: '', maxUsos: '', ativo: true };

export default function SuperCuponsPage() {
  const t = useT();
  const [list, setList] = useState<CupomModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<FormState | null>(null);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      setList(await couponsRepo.list());
    } catch (e: any) {
      toast.error(e?.message ?? t('scp.saveError'));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openNew = () => setForm({ ...EMPTY });
  const openEdit = (c: CupomModel) =>
    setForm({
      id: c.id,
      codigo: c.codigo,
      tipo: c.tipo,
      valor: String(c.valor),
      descricao: c.descricao ?? '',
      validade: c.validade ? c.validade.slice(0, 10) : '',
      maxUsos: c.maxUsos != null ? String(c.maxUsos) : '',
      ativo: c.ativo,
    });

  const save = async () => {
    if (!form) return;
    const valorNum = Number(String(form.valor).replace(',', '.'));
    if (!form.codigo.trim() || !(valorNum > 0)) {
      toast.error(t('scp.codeRequired'));
      return;
    }
    const input: CupomInput = {
      codigo: form.codigo,
      tipo: form.tipo,
      valor: valorNum,
      descricao: form.descricao || null,
      ativo: form.ativo,
      validade: form.validade || null,
      maxUsos: form.maxUsos ? parseInt(form.maxUsos, 10) : null,
    };
    setSaving(true);
    try {
      if (form.id) await couponsRepo.update(form.id, input);
      else await couponsRepo.create(input);
      toast.success(t('scp.saved'));
      setForm(null);
      await load();
    } catch (e: any) {
      toast.error(e?.message ?? t('scp.saveError'));
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (c: CupomModel) => {
    try {
      await couponsRepo.update(c.id, { ativo: !c.ativo });
      await load();
    } catch (e: any) {
      toast.error(e?.message ?? t('scp.saveError'));
    }
  };

  const remove = async (c: CupomModel) => {
    const ok = await confirmar({
      variant: 'danger',
      title: t('scp.deleteConfirm'),
      message: t('scp.deleteDesc'),
      confirmLabel: t('common.excluir'),
    });
    if (!ok) return;
    try {
      await couponsRepo.remove(c.id);
      toast.success(t('scp.deleted'));
      await load();
    } catch (e: any) {
      toast.error(e?.message ?? t('scp.saveError'));
    }
  };

  const valorLabel = (c: CupomModel) => (c.tipo === 'percentual' ? `${c.valor}%` : currency(c.valor));


  return (
    <div>
      <PageHeader
        title={t('scp.title')}
        subtitle={t('scp.subtitle')}
        actions={<Button leftIcon={<Plus className="h-4 w-4" />} onClick={openNew}>{t('scp.new')}</Button>}
      />

      {form && (
        <Card className="mb-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-ink-muted">{t('scp.code')}</span>
              <input className="input-field" value={form.codigo} onChange={(e) => setForm({ ...form, codigo: e.target.value.toUpperCase() })} placeholder="BEMVINDO10" />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-ink-muted">{t('scp.type')}</span>
              <select className="input-field" value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value as CupomTipo })}>
                <option value="percentual">{t('scp.percent')}</option>
                <option value="reais">{t('scp.reais')}</option>
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-ink-muted">{t('scp.value')}</span>
              {form.tipo === 'reais' ? (
                <MoneyInput value={Number(form.valor) || null} onChange={(v) => setForm({ ...form, valor: v == null ? '' : v.toFixed(2) })} />
              ) : (
                <input className="input-field num" value={form.valor} onChange={(e) => setForm({ ...form, valor: e.target.value })} placeholder="10" inputMode="decimal" />
              )}
            </label>
            <label className="block sm:col-span-2 lg:col-span-1">
              <span className="mb-1 block text-xs font-semibold text-ink-muted">{t('scp.desc')}</span>
              <input className="input-field" value={form.descricao} onChange={(e) => setForm({ ...form, descricao: e.target.value })} />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-ink-muted">{t('scp.validity')}</span>
              <input type="date" className="input-field" value={form.validade} onChange={(e) => setForm({ ...form, validade: e.target.value })} />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-ink-muted">{t('scp.maxUses')}</span>
              <input className="input-field" value={form.maxUsos} onChange={(e) => setForm({ ...form, maxUsos: e.target.value.replace(/\D/g, '') })} placeholder="∞" inputMode="numeric" />
            </label>
          </div>
          <label className="mt-3 inline-flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.ativo} onChange={(e) => setForm({ ...form, ativo: e.target.checked })} />
            {t('scp.active')}
          </label>
          <div className="mt-4 flex gap-2">
            <Button onClick={save} disabled={saving}>{saving ? t('common.saving') : t('scp.save')}</Button>
            <Button variant="cancel" onClick={() => setForm(null)}>{t('scp.cancel')}</Button>
          </div>
        </Card>
      )}

      {loading ? (
        <Loading />
      ) : list.length === 0 ? (
        <EmptyState icon={<Ticket className="h-10 w-10" />} title={t('scp.empty')} action={<Button onClick={openNew}>{t('scp.new')}</Button>} />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {list.map((c) => (
            <Card key={c.id} className={cn(!c.ativo && 'opacity-60')}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="num text-lg font-bold text-primary">{c.codigo}</p>
                  <p className="text-sm font-semibold text-accent">{valorLabel(c)} {t('scp.off')}</p>
                  {c.descricao && <p className="mt-0.5 truncate text-xs text-ink-muted">{c.descricao}</p>}
                </div>
                <Badge tone={c.ativo ? 'success' : 'neutral'}>{c.ativo ? t('scp.activeBadge') : t('scp.inactiveBadge')}</Badge>
              </div>
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
                <span>{t('scp.validity')}: {c.validade ? dateBR(c.validade) : t('scp.noExpiry')}</span>
                <span>{t('scp.uses')}: {c.usos}{c.maxUsos != null ? ` / ${c.maxUsos}` : ` / ${t('scp.unlimited')}`}</span>
              </div>
              <div className="mt-3 flex items-center justify-end gap-1">
                <button onClick={() => openEdit(c)} className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-semibold text-primary hover:bg-bg">
                  <Pencil className="h-3.5 w-3.5" /> {t('scp.edit')}
                </button>
                <button onClick={() => toggle(c)} className={cn('inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-semibold hover:bg-bg', c.ativo ? 'text-status-warning' : 'text-status-success')}>
                  <Power className="h-3.5 w-3.5" /> {c.ativo ? t('scp.deactivate') : t('scp.activate')}
                </button>
                <button onClick={() => remove(c)} className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-semibold text-status-error hover:bg-status-error-light">
                  <Trash2 className="h-3.5 w-3.5" /> {t('scp.delete')}
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
