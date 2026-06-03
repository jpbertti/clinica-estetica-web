import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Save } from 'lucide-react';
import toast from 'react-hot-toast';
import { termosModeloRepo } from '@/repositories';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';

export default function ModeloTermoEditorPage() {
  const { modeloId = '' } = useParams<{ modeloId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const isProf = location.pathname.startsWith('/profissional');
  const base = isProf ? '/profissional/modelos-termo' : '/admin/modelos-termo';
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);

  const isNew = modeloId === 'novo';
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [nome, setNome] = useState('');
  const [descricao, setDescricao] = useState('');
  const [conteudo, setConteudo] = useState('');
  // Novo: admin compartilha (modelo da clínica); profissional nasce privado.
  const [compartilhado, setCompartilhado] = useState(!isProf);

  useEffect(() => {
    if (isNew) return;
    let cancel = false;
    (async () => {
      setLoading(true);
      try {
        const m = await termosModeloRepo.getById(modeloId);
        if (m && !cancel) {
          setNome(m.nome);
          setDescricao(m.descricao ?? '');
          setConteudo(m.conteudo);
          setCompartilhado(m.compartilhado ?? true);
        }
      } catch (e: any) {
        if (!cancel) toast.error(e?.message ?? 'Erro ao carregar modelo.');
      } finally {
        if (!cancel) setLoading(false);
      }
    })();
    return () => { cancel = true; };
  }, [modeloId, isNew]);

  const handleSave = async () => {
    if (!clinicaAtivaId) { toast.error('Selecione uma clínica.'); return; }
    if (!nome.trim()) { toast.error('Dê um nome ao modelo.'); return; }
    if (!conteudo.trim()) { toast.error('O texto do termo não pode ficar vazio.'); return; }
    setSaving(true);
    try {
      if (isNew) {
        const created = await termosModeloRepo.create({
          clinicaId: clinicaAtivaId, nome: nome.trim(), descricao: descricao.trim() || null, conteudo, compartilhado,
        });
        toast.success('Modelo criado.');
        navigate(`${base}/${created.id}`, { replace: true });
      } else {
        await termosModeloRepo.update(modeloId, { nome: nome.trim(), descricao: descricao.trim() || null, conteudo, compartilhado });
        toast.success('Modelo salvo.');
      }
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao salvar.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loading />;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title={isNew ? 'Novo modelo de termo' : 'Editar modelo de termo'}
        subtitle="Texto do termo de consentimento"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="text" leftIcon={<ArrowLeft className="h-4 w-4" />} onClick={() => navigate(base)}>
              Voltar
            </Button>
            <Button leftIcon={<Save className="h-4 w-4" />} loading={saving} onClick={handleSave}>
              Salvar
            </Button>
          </div>
        }
      />

      <Card className="space-y-4">
        <div className="grid gap-4 md:grid-cols-2">
          <Input label="Nome do modelo" placeholder="Ex: Termo geral, Peeling químico" value={nome} onChange={(e) => setNome(e.target.value)} />
          <Input label="Descrição (opcional)" value={descricao} onChange={(e) => setDescricao(e.target.value)} />
        </div>
        <Textarea
          label="Texto do termo"
          rows={18}
          value={conteudo}
          onChange={(e) => setConteudo(e.target.value)}
          placeholder="Escreva o texto completo do termo de consentimento…"
        />
        <p className="text-xs text-ink-muted">
          As quebras de linha são preservadas na impressão. O cliente assina abaixo deste texto.
        </p>
        <label className="flex items-start gap-3 rounded-lg border border-divider bg-bg p-3">
          <input
            type="checkbox"
            checked={compartilhado}
            onChange={(e) => setCompartilhado(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-primary"
          />
          <span className="text-sm">
            <span className="font-semibold text-ink">Compartilhar com a equipe</span>
            <span className="block text-xs text-ink-muted">
              Quando marcado, todos os profissionais e administradores da clínica veem este
              modelo. Desmarcado, fica visível apenas para você.
            </span>
          </span>
        </label>
      </Card>
    </div>
  );
}
