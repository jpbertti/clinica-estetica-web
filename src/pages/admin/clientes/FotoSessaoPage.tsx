import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ImagePlus, Loader2, Pencil, Printer, Save, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { appointmentsRepo, fotosAntesDepoisRepo, notificationsRepo } from '@/repositories';
import { useAuth } from '@/stores/auth';
import { useAppConfig } from '@/stores/appConfig';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/dialogs/Modal';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import type { AppointmentModel, FotoArquivoModel, FotoMomento, FotoSessaoModel } from '@/types/models';
import { FotosPrint } from '@/features/fotos/components/FotosPrint';
import { dateBR, dateTimeBR } from '@/utils/format';

const hoje = () => new Date().toISOString().slice(0, 10);

export default function FotoSessaoPage() {
  const { id = '', sessaoId = '' } = useParams<{ id: string; sessaoId: string }>();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const isProf = location.pathname.startsWith('/profissional');
  const basePath = `${isProf ? '/profissional' : '/admin'}/clientes/${id}`;

  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const userId = useAuth((s) => s.userId);
  const userNome = useAuth((s) => s.userNome);
  const isProfRole = useAuth((s) => s.isProfissional());
  const { nomeComercial, logoUrl } = useAppConfig();

  const isNew = sessaoId === 'nova';

  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  // Criação
  const [titulo, setTitulo] = useState('');
  const [regiao, setRegiao] = useState('');
  const [descricao, setDescricao] = useState('');
  const [dataSessao, setDataSessao] = useState(hoje());
  const [appts, setAppts] = useState<AppointmentModel[]>([]);
  const [agendamentoId, setAgendamentoId] = useState(params.get('ag') ?? '');
  const [saving, setSaving] = useState(false);

  // Edição/visualização
  const [sessao, setSessao] = useState<FotoSessaoModel | null>(null);
  const [uploading, setUploading] = useState<FotoMomento | null>(null);
  const [fotoToDelete, setFotoToDelete] = useState<FotoArquivoModel | null>(null);
  const [removing, setRemoving] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const antesInput = useRef<HTMLInputElement>(null);
  const depoisInput = useRef<HTMLInputElement>(null);

  const reload = async () => {
    const s = await fotosAntesDepoisRepo.getById(sessaoId);
    setSessao(s);
    return s;
  };

  useEffect(() => {
    let cancel = false;
    (async () => {
      setLoading(true);
      setErro(null);
      try {
        // Atendimentos do cliente — usados tanto ao criar quanto ao editar o vínculo.
        if (clinicaAtivaId) {
          const list = await appointmentsRepo.listAll({ clinicaId: clinicaAtivaId, clienteId: id });
          if (!cancel) setAppts(list);
        }
        if (isNew) {
          if (cancel) return;
          setTitulo('Registro fotográfico');
        } else {
          const s = await fotosAntesDepoisRepo.getById(sessaoId);
          if (!s) { if (!cancel) setErro('Sessão não encontrada.'); return; }
          if (!cancel) {
            setSessao(s);
            setTitulo(s.titulo);
            setRegiao(s.regiao ?? '');
            setDescricao(s.descricao ?? '');
            setDataSessao(s.dataSessao ?? hoje());
            setAgendamentoId(s.agendamentoId ?? '');
          }
        }
      } catch (e: any) {
        if (!cancel) toast.error(e?.message ?? 'Erro ao carregar.');
      } finally {
        if (!cancel) setLoading(false);
      }
    })();
    return () => { cancel = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, sessaoId]);

  const handleCreate = async () => {
    if (!clinicaAtivaId) { toast.error('Selecione uma clínica.'); return; }
    if (!titulo.trim()) { toast.error('Informe um título.'); return; }
    setSaving(true);
    try {
      const created = await fotosAntesDepoisRepo.createSessao({
        clinicaId: clinicaAtivaId,
        clienteId: id,
        profissionalId: userId,
        agendamentoId: agendamentoId || null,
        titulo: titulo.trim(),
        regiao: regiao.trim() || null,
        descricao: descricao.trim() || null,
        dataSessao: dataSessao || null,
      });
      // Notifica o cliente que há um novo registro de fotos.
      const quem = `${isProfRole ? 'Profissional' : 'Administrador'} ${userNome ?? ''}`.trim();
      notificationsRepo
        .create({
          userId: id,
          clinicaId: clinicaAtivaId,
          titulo: 'Novas fotos de evolução',
          mensagem: `${quem} adicionou o registro de fotos "${created.titulo}".`,
          tipo: 'foto',
          metadata: { sessaoId: created.id, adicionadoPor: userNome, papel: isProfRole ? 'profissional' : 'admin' },
        })
        .catch(() => { /* best-effort */ });
      toast.success('Sessão criada. Agora adicione as fotos.');
      navigate(`${basePath}/foto/${created.id}`, { replace: true });
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao criar a sessão.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpload = async (momento: FotoMomento, files: FileList | null) => {
    if (!sessao || !files || files.length === 0) return;
    setUploading(momento);
    try {
      const base = (sessao.arquivos ?? []).filter((a) => a.momento === momento).length;
      let i = 0;
      for (const file of Array.from(files)) {
        await fotosAntesDepoisRepo.uploadFoto({ sessao, file, momento, ordem: base + i });
        i += 1;
      }
      await reload();
      toast.success(files.length > 1 ? 'Fotos adicionadas.' : 'Foto adicionada.');
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao enviar a foto.');
    } finally {
      setUploading(null);
      if (antesInput.current) antesInput.current.value = '';
      if (depoisInput.current) depoisInput.current.value = '';
    }
  };

  const confirmRemoveFoto = async () => {
    if (!fotoToDelete) return;
    setRemoving(true);
    try {
      await fotosAntesDepoisRepo.removeFoto(fotoToDelete);
      setFotoToDelete(null);
      await reload();
      toast.success('Foto removida.');
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao remover.');
    } finally {
      setRemoving(false);
    }
  };

  const handleSaveMeta = async () => {
    if (!sessao) return;
    if (!titulo.trim()) { toast.error('Informe um título.'); return; }
    try {
      await fotosAntesDepoisRepo.updateSessao(sessao.id, {
        titulo: titulo.trim(),
        regiao: regiao.trim() || null,
        descricao: descricao.trim() || null,
        dataSessao: dataSessao || null,
        agendamentoId: agendamentoId || null,
      });
      setEditOpen(false);
      await reload();
      toast.success('Dados atualizados.');
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao atualizar.');
    }
  };

  if (loading) return <Loading />;
  if (erro) {
    return (
      <div className="mx-auto max-w-2xl">
        <EmptyState title={erro} />
        <div className="mt-3 text-center">
          <Button variant="text" onClick={() => navigate(`${basePath}?tab=fotos`)}>Voltar</Button>
        </div>
      </div>
    );
  }

  // ----- Modo criação -----
  if (isNew) {
    return (
      <div className="mx-auto max-w-2xl">
        <PageHeader
          title="Nova sessão de fotos"
          subtitle="Dados da sessão — depois você adiciona as fotos antes/depois"
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="text" leftIcon={<ArrowLeft className="h-4 w-4" />} onClick={() => navigate(`${basePath}?tab=fotos`)}>
                Voltar
              </Button>
              <Button leftIcon={<Save className="h-4 w-4" />} loading={saving} onClick={handleCreate}>
                Criar sessão
              </Button>
            </div>
          }
        />
        <Card className="space-y-4">
          <Input label="Título" value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ex.: Tratamento facial" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Região (opcional)" value={regiao} onChange={(e) => setRegiao(e.target.value)} placeholder="Ex.: Rosto, Abdômen" />
            <Input label="Data da sessão" type="date" value={dataSessao} onChange={(e) => setDataSessao(e.target.value)} />
          </div>
          <Textarea label="Observações (opcional)" value={descricao} onChange={(e) => setDescricao(e.target.value)} />
          <div>
            <span className="label">Vincular a um atendimento (opcional)</span>
            <select className="input-field" value={agendamentoId} onChange={(e) => setAgendamentoId(e.target.value)}>
              <option value="">— Sem vínculo —</option>
              {appts.map((a) => (
                <option key={a.id} value={a.id}>{dateTimeBR(a.dataHora)} · {a.servicoNome ?? 'Atendimento'}</option>
              ))}
            </select>
          </div>
        </Card>
      </div>
    );
  }

  // ----- Modo edição/visualização -----
  if (!sessao) return <EmptyState title="Sessão não encontrada." />;
  const arquivos = sessao.arquivos ?? [];
  const antes = arquivos.filter((a) => a.momento === 'antes');
  const depois = arquivos.filter((a) => a.momento === 'depois');

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title={sessao.titulo}
        subtitle={[
          sessao.regiao,
          sessao.dataSessao ? `Sessão em ${dateBR(sessao.dataSessao)}` : null,
          sessao.servicoNome ? `Atendimento: ${sessao.servicoNome}` : null,
        ]
          .filter(Boolean)
          .join(' · ') || undefined}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="text" leftIcon={<ArrowLeft className="h-4 w-4" />} onClick={() => navigate(`${basePath}?tab=fotos`)}>
              Voltar
            </Button>
            <Button variant="outline" leftIcon={<Pencil className="h-4 w-4" />} onClick={() => setEditOpen(true)}>
              Editar dados
            </Button>
            <Button variant="outline" leftIcon={<Printer className="h-4 w-4" />} onClick={() => window.print()}>
              Imprimir
            </Button>
          </div>
        }
      />

      {sessao.descricao && (
        <Card className="mb-4">
          <p className="whitespace-pre-line text-sm text-ink">{sessao.descricao}</p>
        </Card>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <ColunaEditavel
          titulo="Antes"
          fotos={antes}
          uploading={uploading === 'antes'}
          inputRef={antesInput}
          onPick={() => antesInput.current?.click()}
          onFiles={(files) => handleUpload('antes', files)}
          onRemove={setFotoToDelete}
        />
        <ColunaEditavel
          titulo="Depois"
          fotos={depois}
          uploading={uploading === 'depois'}
          inputRef={depoisInput}
          onPick={() => depoisInput.current?.click()}
          onFiles={(files) => handleUpload('depois', files)}
          onRemove={setFotoToDelete}
        />
      </div>

      <FotosPrint
        titulo={sessao.titulo}
        regiao={sessao.regiao}
        dataSessao={sessao.dataSessao}
        antes={antes}
        depois={depois}
        clinicaNome={nomeComercial}
        logoUrl={logoUrl}
        criadoEm={sessao.criadoEm}
      />

      {/* Editar dados */}
      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Editar dados da sessão"
        size="sm"
        disableBackdropClose
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="text" className="text-accent hover:bg-accent/10" onClick={() => setEditOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={handleSaveMeta}>Salvar</Button>
          </div>
        }
      >
        <div className="space-y-4">
          <Input label="Título" value={titulo} onChange={(e) => setTitulo(e.target.value)} />
          <Input label="Região" value={regiao} onChange={(e) => setRegiao(e.target.value)} />
          <Input label="Data da sessão" type="date" value={dataSessao} onChange={(e) => setDataSessao(e.target.value)} />
          <div>
            <span className="label">Atendimento vinculado</span>
            <select className="input-field" value={agendamentoId} onChange={(e) => setAgendamentoId(e.target.value)}>
              <option value="">— Sem vínculo —</option>
              {appts.map((a) => (
                <option key={a.id} value={a.id}>{dateTimeBR(a.dataHora)} · {a.servicoNome ?? 'Atendimento'}</option>
              ))}
            </select>
          </div>
          <Textarea label="Observações" value={descricao} onChange={(e) => setDescricao(e.target.value)} />
        </div>
      </Modal>

      {/* Confirmar remoção de foto */}
      <Modal
        open={!!fotoToDelete}
        onClose={() => setFotoToDelete(null)}
        title="Remover foto?"
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="text" className="text-accent hover:bg-accent/10" onClick={() => setFotoToDelete(null)}>
              Cancelar
            </Button>
            <Button variant="danger" loading={removing} onClick={confirmRemoveFoto}>
              Remover
            </Button>
          </div>
        }
      >
        <p className="text-sm text-ink">Esta foto será removida permanentemente.</p>
      </Modal>
    </div>
  );
}

function ColunaEditavel({
  titulo,
  fotos,
  uploading,
  inputRef,
  onPick,
  onFiles,
  onRemove,
}: {
  titulo: string;
  fotos: FotoArquivoModel[];
  uploading: boolean;
  inputRef: React.RefObject<HTMLInputElement>;
  onPick: () => void;
  onFiles: (files: FileList | null) => void;
  onRemove: (foto: FotoArquivoModel) => void;
}) {
  return (
    <Card>
      <div className="mb-3 flex items-center justify-between">
        <h3 className="font-display text-lg text-primary">{titulo}</h3>
        <Button
          variant="outline"
          size="sm"
          leftIcon={uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
          disabled={uploading}
          onClick={onPick}
        >
          {uploading ? 'Enviando…' : 'Adicionar'}
        </Button>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => onFiles(e.target.files)}
        />
      </div>
      {fotos.length === 0 ? (
        <button
          onClick={onPick}
          className="flex h-40 w-full flex-col items-center justify-center rounded-xl border border-dashed border-divider text-ink-muted transition hover:border-primary hover:text-primary"
        >
          <ImagePlus className="h-7 w-7" />
          <span className="mt-1 text-xs">Adicionar foto {titulo.toLowerCase()}</span>
        </button>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {fotos.map((f) => (
            <div key={f.id} className="group relative overflow-hidden rounded-xl bg-soft-green">
              {f.url ? (
                <img src={f.url} alt={titulo} className="aspect-square w-full object-cover" />
              ) : (
                <div className="flex aspect-square w-full items-center justify-center text-primary">
                  <Loader2 className="h-5 w-5 animate-spin" />
                </div>
              )}
              <button
                onClick={() => onRemove(f)}
                className="absolute right-1 top-1 rounded-full bg-black/55 p-1.5 text-white opacity-0 transition group-hover:opacity-100"
                title="Remover"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
