import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Printer, Save } from 'lucide-react';
import toast from 'react-hot-toast';
import { appointmentsRepo, clientsRepo, notificationsRepo, termosAssinadosRepo, termosModeloRepo } from '@/repositories';
import { useAuth } from '@/stores/auth';
import { useAppConfig } from '@/stores/appConfig';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import type { AppointmentModel, TermoAssinadoModel } from '@/types/models';
import { SignaturePad, type SignaturePadHandle } from '@/features/termos/components/SignaturePad';
import { TermoPrint } from '@/features/termos/components/TermoPrint';
import { dateTimeBR } from '@/utils/format';

export default function TermoAssinarPage() {
  const { id = '', termoId = '' } = useParams<{ id: string; termoId: string }>();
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

  const isNew = termoId === 'novo';
  const sigRef = useRef<SignaturePadHandle>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  // Modo criação
  const [titulo, setTitulo] = useState('');
  const [conteudo, setConteudo] = useState('');
  const [modeloId, setModeloId] = useState<string | null>(null);
  const [assinanteNome, setAssinanteNome] = useState('');
  const [appts, setAppts] = useState<AppointmentModel[]>([]);
  const [agendamentoId, setAgendamentoId] = useState(params.get('ag') ?? '');

  // Modo leitura (termo já assinado)
  const [termo, setTermo] = useState<TermoAssinadoModel | null>(null);

  useEffect(() => {
    let cancel = false;
    (async () => {
      setLoading(true);
      try {
        if (isNew) {
          const modeloParam = params.get('modelo');
          if (!modeloParam) { if (!cancel) setErro('Modelo não informado.'); return; }
          const [modelo, cliente] = await Promise.all([
            termosModeloRepo.getById(modeloParam),
            clientsRepo.getById(id),
          ]);
          if (!modelo) { if (!cancel) setErro('Modelo não encontrado.'); return; }
          if (clinicaAtivaId) {
            const list = await appointmentsRepo.listAll({ clinicaId: clinicaAtivaId, clienteId: id });
            if (!cancel) setAppts(list);
          }
          if (cancel) return;
          setTitulo(modelo.nome);
          setConteudo(modelo.conteudo);
          setModeloId(modelo.id);
          setAssinanteNome(cliente?.nomeCompleto ?? '');
        } else {
          const t = await termosAssinadosRepo.getById(termoId);
          if (!t) { if (!cancel) setErro('Termo não encontrado.'); return; }
          if (!cancel) setTermo(t);
        }
      } catch (e: any) {
        if (!cancel) toast.error(e?.message ?? 'Erro ao carregar.');
      } finally {
        if (!cancel) setLoading(false);
      }
    })();
    return () => { cancel = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, termoId]);

  const handleSave = async () => {
    if (!clinicaAtivaId) { toast.error('Selecione uma clínica.'); return; }
    if (!assinanteNome.trim()) { toast.error('Informe o nome de quem assina.'); return; }
    const assinatura = sigRef.current?.toDataURL();
    if (!assinatura) { toast.error('A assinatura é obrigatória.'); return; }
    setSaving(true);
    try {
      const created = await termosAssinadosRepo.create({
        clinicaId: clinicaAtivaId,
        clienteId: id,
        profissionalId: userId,
        agendamentoId: agendamentoId || null,
        modeloId,
        titulo,
        conteudoSnapshot: conteudo,
        assinanteNome: assinanteNome.trim(),
        assinaturaImagem: assinatura,
      });
      // Notifica o cliente (confirmação do que assinou) e a equipe da clínica.
      const quem = `${isProfRole ? 'Profissional' : 'Administrador'} ${userNome ?? ''}`.trim();
      const meta = { termoId: created.id, coletadoPor: userNome, papel: isProfRole ? 'profissional' : 'admin' };
      notificationsRepo
        .create({
          userId: id,
          clinicaId: clinicaAtivaId,
          titulo: 'Termo de consentimento assinado',
          mensagem: `Você assinou o termo "${titulo}". ${quem} coletou a assinatura.`,
          tipo: 'termo',
          metadata: meta,
        })
        .catch(() => { /* best-effort */ });
      notificationsRepo
        .notifyClinicAdmins(clinicaAtivaId, {
          titulo: 'Termo assinado',
          mensagem: `${assinanteNome.trim()} assinou o termo "${titulo}".`,
          tipo: 'termo',
        })
        .catch(() => { /* best-effort */ });
      toast.success('Termo assinado e salvo.');
      navigate(`${basePath}/termo/${created.id}`, { replace: true });
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao salvar.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loading />;
  if (erro) {
    return (
      <div className="mx-auto max-w-2xl">
        <EmptyState title={erro} />
        <div className="mt-3 text-center">
          <Button variant="text" onClick={() => navigate(basePath)}>Voltar</Button>
        </div>
      </div>
    );
  }

  // ----- Modo leitura (termo assinado) -----
  if (!isNew && termo) {
    return (
      <div className="mx-auto max-w-3xl">
        <PageHeader
          title={termo.titulo}
          subtitle={`Assinado por ${termo.assinanteNome} · ${dateTimeBR(termo.assinadoEm)}`}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="text" leftIcon={<ArrowLeft className="h-4 w-4" />} onClick={() => navigate(basePath)}>
                Voltar
              </Button>
              <Button variant="outline" leftIcon={<Printer className="h-4 w-4" />} onClick={() => window.print()}>
                Imprimir
              </Button>
            </div>
          }
        />
        <Card className="space-y-6">
          <div className="whitespace-pre-wrap text-sm leading-relaxed text-ink">{termo.conteudoSnapshot}</div>
          <div className="border-t border-divider pt-4">
            <img src={termo.assinaturaImagem} alt="Assinatura" className="h-24 object-contain" />
            <p className="mt-1 border-t border-ink/40 pt-1 text-sm text-ink" style={{ maxWidth: 280 }}>
              {termo.assinanteNome}
            </p>
          </div>
        </Card>
        <TermoPrint
          titulo={termo.titulo}
          conteudo={termo.conteudoSnapshot}
          assinanteNome={termo.assinanteNome}
          assinaturaImagem={termo.assinaturaImagem}
          clinicaNome={nomeComercial}
          logoUrl={logoUrl}
          assinadoEm={termo.assinadoEm}
        />
      </div>
    );
  }

  // ----- Modo criação (coletar assinatura) -----
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title={titulo}
        subtitle="Leia o termo, preencha o nome e assine"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="text" leftIcon={<ArrowLeft className="h-4 w-4" />} onClick={() => navigate(basePath)}>
              Voltar
            </Button>
            <Button leftIcon={<Save className="h-4 w-4" />} loading={saving} onClick={handleSave}>
              Salvar termo
            </Button>
          </div>
        }
      />

      <Card className="mb-4">
        <span className="label">Vincular a um atendimento (opcional)</span>
        <select className="input-field" value={agendamentoId} onChange={(e) => setAgendamentoId(e.target.value)}>
          <option value="">— Sem vínculo —</option>
          {appts.map((a) => (
            <option key={a.id} value={a.id}>{dateTimeBR(a.dataHora)} · {a.servicoNome ?? 'Atendimento'}</option>
          ))}
        </select>
      </Card>

      <Card className="mb-4">
        <h3 className="mb-2 font-display text-lg text-primary">{titulo}</h3>
        <div className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-lg border border-divider bg-bg/40 p-4 text-sm leading-relaxed text-ink">
          {conteudo}
        </div>
      </Card>

      <Card className="space-y-4">
        <Input label="Nome de quem assina" value={assinanteNome} onChange={(e) => setAssinanteNome(e.target.value)} />
        <div>
          <span className="label">Assinatura</span>
          <SignaturePad ref={sigRef} />
        </div>
      </Card>
    </div>
  );
}
