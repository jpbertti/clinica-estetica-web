import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useVoltarPara } from '@/hooks/useVoltarPara';
import { ImagePlus, Loader2, Printer, Save, Trash2 } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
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
import { ProntuarioRestrito } from '@/features/clientes/ProntuarioRestrito';
import { useVeProntuario } from '@/features/clientes/useVeProntuario';
import type { AppointmentModel, FotoArquivoModel, FotoMomento, FotoSessaoModel } from '@/types/models';
import { FotosPrint } from '@/features/fotos/components/FotosPrint';
import { dataBR, dataHoraBR } from '@/utils/format';
import { diaLocal } from '@/features/evolucao/evolucao';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';
import { useEvento } from '@/hooks/useEvento';
import { atualizarTelas } from '@/lib/queryClient';
import { useFalhaAoCarregar } from '@/hooks/useFalhaAoCarregar';

const Lapis = iconeSistema('lapis');

// Dia do aparelho: em UTC, depois das 21h no Brasil a sessão nascia com a data de amanhã.
const hoje = () => diaLocal(new Date().toISOString());

export default function FotoSessaoPage() {
  const { id = '', sessaoId = '' } = useParams<{ id: string; sessaoId: string }>();
  const t = useT();
  const falhou = useFalhaAoCarregar();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const isProf = location.pathname.startsWith('/profissional');
  const basePath = `${isProf ? '/profissional' : '/admin'}/clientes/${id}`;
  const voltarPara = useVoltarPara(`${basePath}?tab=fotos`);

  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const semProntuario = useVeProntuario(clinicaAtivaId, id) === false;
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

  const carregar = useEvento(() => {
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
          setTitulo(t('foto.defaultTitle'));
        } else {
          const s = await fotosAntesDepoisRepo.getById(sessaoId);
          if (!s) { if (!cancel) setErro(t('foto.notFound')); return; }
          if (!cancel) {
            setSessao(s);
            setTitulo(s.titulo);
            setRegiao(s.regiao ?? '');
            setDescricao(s.descricao ?? '');
            setDataSessao(s.dataSessao ?? hoje());
            setAgendamentoId(s.agendamentoId ?? '');
          }
        }
      } catch (e) {
        if (!cancel) falhou(e);
      } finally {
        if (!cancel) setLoading(false);
      }
    })();
    return () => { cancel = true; };
  });
  useEffect(() => carregar(), [id, sessaoId, carregar]);

  const handleCreate = async () => {
    if (!clinicaAtivaId) { toast.error(t('procedimentoForm.selectClinic')); return; }
    if (!titulo.trim()) { toast.error(t('foto.titleRequired')); return; }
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
      const quem = `${isProfRole ? t('comum.profissional') : t('papel.admin')} ${userNome ?? ''}`.trim();
      notificationsRepo
        .create({
          userId: id,
          clinicaId: clinicaAtivaId,
          titulo: t('foto.newPhotosTitle'),
          mensagem: `${quem} ${t('foto.notifAdded')} "${created.titulo}".`,
          tipo: 'foto',
          metadata: { sessaoId: created.id, adicionadoPor: userNome, papel: isProfRole ? 'profissional' : 'admin' },
        })
        .catch(() => { /* best-effort */ });
      toast.success(t('foto.sessionCreated'));
      navigate(`${basePath}/foto/${created.id}`, { replace: true });
    } catch (e) {
      toast.error(humanizeError(e, t('foto.createError')));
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
      void atualizarTelas();
      toast.success(files.length > 1 ? t('foto.photosAdded') : t('foto.photoAdded'));
    } catch (e) {
      toast.error(humanizeError(e, t('foto.uploadError')));
      // Num envio de várias, as que subiram antes da falha já aparecem (e não são reenviadas).
      await reload().catch(() => { /* a tela segue com o que tinha */ });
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
      toast.success(t('foto.photoRemoved'));
    } catch (e) {
      toast.error(humanizeError(e, t('profissional.config.removeError')));
    } finally {
      setRemoving(false);
    }
  };

  const handleSaveMeta = async () => {
    if (!sessao) return;
    if (!titulo.trim()) { toast.error(t('foto.titleRequired')); return; }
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
      toast.success(t('comum.updated'));
    } catch (e) {
      toast.error(humanizeError(e, t('comum.updateError')));
    }
  };

  if (loading) return <Loading />;
  if (semProntuario) return <ProntuarioRestrito onVoltar={() => navigate(voltarPara)} />;
  if (erro) {
    return (
      <div className="mx-auto w-full max-w-6xl">
        <EmptyState title={erro} />
        <div className="mt-3 text-center">
          <Button variant="text" onClick={() => navigate(voltarPara)}>{t('comum.voltar')}</Button>
        </div>
      </div>
    );
  }

  // ----- Modo criação -----
  if (isNew) {
    return (
      <div className="mx-auto w-full max-w-6xl">
        <PageHeader back={() => navigate(voltarPara)}
          title={t('foto.newTitle')}
          subtitle={t('foto.newSubtitle')}
        />
        <Card className="space-y-4">
          <Input label={t('promocoes.titleLabel')} value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder={t('foto.titlePlaceholder')} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label={t('foto.region')} value={regiao} onChange={(e) => setRegiao(e.target.value)} placeholder={t('foto.regionPlaceholder')} />
            <Input label={t('foto.sessionDate')} type="date" value={dataSessao} onChange={(e) => setDataSessao(e.target.value)} />
          </div>
          <Textarea label={t('listaEspera.obsOptional')} value={descricao} onChange={(e) => setDescricao(e.target.value)} />
          <div>
            <label className="label" htmlFor="foto-atendimento">{t('foto.linkAppt')}</label>
            <select id="foto-atendimento" className="input-field" value={agendamentoId} onChange={(e) => setAgendamentoId(e.target.value)}>
              <option value="">{t('foto.noLink')}</option>
              {appts.map((a) => (
                <option key={a.id} value={a.id}>{dataHoraBR(a.dataHora)} · {a.servicoNome ?? t('comum.atendimento')}</option>
              ))}
            </select>
          </div>
        </Card>
        {/* Ação do formulário no fim (DESIGN.md › Formulários do admin). */}
        <div className="mt-6 flex justify-end">
          <Button leftIcon={<Save className="h-4 w-4" />} loading={saving} onClick={handleCreate} className="w-full sm:w-auto">
            {t('foto.createSession')}
          </Button>
        </div>
      </div>
    );
  }

  // ----- Modo edição/visualização -----
  if (!sessao) return <EmptyState title={t('foto.notFound')} />;
  const arquivos = sessao.arquivos ?? [];
  const antes = arquivos.filter((a) => a.momento === 'antes');
  const depois = arquivos.filter((a) => a.momento === 'depois');

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader back={() => navigate(voltarPara)}
        title={sessao.titulo}
        subtitle={[
          sessao.regiao,
          sessao.dataSessao ? `${t('foto.sessionOn')} ${dataBR(sessao.dataSessao)}` : null,
          sessao.servicoNome ? `${t('comum.atendimento')}: ${sessao.servicoNome}` : null,
        ]
          .filter(Boolean)
          .join(' · ') || undefined}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {/* Celular: só ícone, para caber na linha do título */}
            <Button variant="outline" leftIcon={<Lapis className="h-4 w-4" />} onClick={() => setEditOpen(true)} aria-label={t('profissionaisAdmin.editData')}>
              <span className="hidden sm:inline">{t('profissionaisAdmin.editData')}</span>
            </Button>
            <Button variant="outline" leftIcon={<Printer className="h-4 w-4" />} onClick={() => window.print()} aria-label={t('foto.print')}>
              <span className="hidden sm:inline">{t('foto.print')}</span>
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
          titulo={t('foto.before')}
          fotos={antes}
          uploading={uploading === 'antes'}
          inputRef={antesInput}
          onPick={() => antesInput.current?.click()}
          onFiles={(files) => handleUpload('antes', files)}
          onRemove={setFotoToDelete}
        />
        <ColunaEditavel
          titulo={t('foto.after')}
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
        title={t('foto.editSessionTitle')}
        size="sm"
        disableBackdropClose
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="cancel" onClick={() => setEditOpen(false)}>
              {t('comum.cancelar')}
            </Button>
            <Button onClick={handleSaveMeta}>{t('comum.salvar')}</Button>
          </div>
        }
      >
        <div className="space-y-4">
          <Input label={t('promocoes.titleLabel')} value={titulo} onChange={(e) => setTitulo(e.target.value)} />
          <Input label={t('foto.region2')} value={regiao} onChange={(e) => setRegiao(e.target.value)} />
          <Input label={t('foto.sessionDate')} type="date" value={dataSessao} onChange={(e) => setDataSessao(e.target.value)} />
          <div>
            <span className="label">{t('foto.linkedAppt')}</span>
            <select className="input-field" value={agendamentoId} onChange={(e) => setAgendamentoId(e.target.value)}>
              <option value="">{t('foto.noLink')}</option>
              {appts.map((a) => (
                <option key={a.id} value={a.id}>{dataHoraBR(a.dataHora)} · {a.servicoNome ?? t('comum.atendimento')}</option>
              ))}
            </select>
          </div>
          <Textarea label={t('comum.observacoes')} value={descricao} onChange={(e) => setDescricao(e.target.value)} />
        </div>
      </Modal>

      {/* Confirmar remoção de foto */}
      <Modal
        open={!!fotoToDelete}
        onClose={() => setFotoToDelete(null)}
        title={t('foto.removePhotoTitle')}
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="cancel" onClick={() => setFotoToDelete(null)}>
              {t('comum.cancelar')}
            </Button>
            <Button variant="danger" loading={removing} onClick={confirmRemoveFoto}>
              {t('comum.remover')}
            </Button>
          </div>
        }
      >
        <p className="text-sm text-ink">{t('foto.removePhotoMsg')}</p>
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
  const t = useT();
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
          {uploading ? t('foto.sending') : t('comum.adicionar')}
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
        <button type="button"
          onClick={onPick}
          className="flex h-40 w-full flex-col items-center justify-center rounded-xl border border-dashed border-divider text-ink-muted transition hover:border-primary hover:text-primary"
        >
          <ImagePlus className="h-7 w-7" />
          <span className="mt-1 text-xs">{t('foto.addPhoto')} {titulo.toLowerCase()}</span>
        </button>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {fotos.map((f) => (
            <div key={f.id} className="group relative overflow-hidden rounded-xl bg-soft-green">
              {f.url ? (
                <img loading="lazy" decoding="async" src={f.url} alt={titulo} className="aspect-square w-full object-cover" />
              ) : (
                <div className="flex aspect-square w-full items-center justify-center text-primary">
                  <Loader2 className="h-5 w-5 animate-spin" />
                </div>
              )}
              <button type="button"
                onClick={() => onRemove(f)}
                className="absolute right-1 top-1 rounded-full bg-black/55 p-1.5 text-white opacity-0 transition focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                aria-label={t('foto.removePhotoTitle')}
                title={t('comum.remover')}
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
