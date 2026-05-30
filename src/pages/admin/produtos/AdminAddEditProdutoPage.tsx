import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  AlertTriangle,
  Barcode,
  Camera,
  CalendarDays,
  DollarSign,
  Save,
  ShoppingBag,
} from 'lucide-react';
import { productsRepo } from '@/repositories/products';
import { useAuth } from '@/stores/auth';
import type { ProductModel } from '@/types/models';

/** Máscara monetária "0,00" — digitação da direita para a esquerda (em centavos). */
function parseCurrency(formatted: string): number {
  const digits = formatted.replace(/\D/g, '');
  return digits ? parseInt(digits, 10) / 100 : 0;
}
function numberToCurrency(value: number): string {
  return value.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';

interface LocationState {
  product?: ProductModel;
}

export default function AdminAddEditProdutoPage() {
  const navigate = useNavigate();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const { state } = useLocation() as { state: LocationState | null };
  const initial = state?.product ?? null;
  const isEdit = !!initial;
  const fileRef = useRef<HTMLInputElement>(null);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [nome, setNome] = useState(initial?.nome ?? '');
  const [descricao, setDescricao] = useState(initial?.descricao ?? '');
  const [precoVenda, setPrecoVenda] = useState<number>(initial?.precoVenda ?? 0);
  const [precoCusto, setPrecoCusto] = useState<number | null>(initial?.precoCusto ?? null);
  const [codigoBarras, setCodigoBarras] = useState<string>(initial?.codigoBarras ?? '');
  const [estoqueAtual, setEstoqueAtual] = useState<number>(initial?.estoqueAtual ?? 0);
  const [estoqueMinimo, setEstoqueMinimo] = useState<number>(initial?.estoqueMinimo ?? 1);
  const [dataVencimento, setDataVencimento] = useState<string>(
    initial?.dataVencimento?.slice(0, 10) ?? ''
  );
  const [ativo, setAtivo] = useState<boolean>(initial?.ativo ?? true);
  const [imagemUrl, setImagemUrl] = useState<string | null>(initial?.imagemUrl ?? null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [errors, setErrors] = useState<{ nome?: string; precoVenda?: string }>({});

  useEffect(() => {
    if (!isEdit) return;
    if (!initial) {
      toast.error('Produto não encontrado.');
      navigate('/admin/produtos');
    }
  }, [isEdit, initial]);

  const onImageFile = (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Imagem inválida.');
      return;
    }
    setImageFile(file);
    const r = new FileReader();
    r.onload = (e) => setImagePreview(e.target?.result as string);
    r.readAsDataURL(file);
  };

  const handleSave = async () => {
    const newErrors: { nome?: string; precoVenda?: string } = {};
    if (!nome.trim()) newErrors.nome = 'Este campo é obrigatório';
    if (precoVenda <= 0) newErrors.precoVenda = 'Este campo é obrigatório';
    if (newErrors.nome || newErrors.precoVenda) {
      setErrors(newErrors);
      return;
    }
    setSaving(true);
    try {
      let imagem = imagemUrl;
      if (imageFile) {
        imagem = await productsRepo.uploadProductImage(imageFile);
      }
      if (!clinicaAtivaId) {
        toast.error('Nenhuma clínica ativa.');
        return;
      }
      await productsRepo.upsert(clinicaAtivaId, {
        id: initial?.id,
        nome: nome.trim(),
        descricao: descricao.trim() || null,
        precoVenda,
        precoCusto,
        comissaoPercentual: 0,
        codigoBarras: codigoBarras.trim() || null,
        estoqueAtual,
        estoqueMinimo,
        imagemUrl: imagem,
        ativo,
        dataVencimento: dataVencimento || null,
      });
      toast.success(isEdit ? 'Produto atualizado.' : 'Produto cadastrado.');
      navigate('/admin/produtos');
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao salvar.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loading />;

  return (
    <div>
      <PageHeader
        title={isEdit ? 'Editar Produto' : 'Novo Produto'}
        subtitle={isEdit ? nome : 'Cadastre um novo item no estoque'}
      />

      <div className="grid gap-6 md:grid-cols-3">
        <Card className="flex flex-col items-center md:col-span-1">
          <div className="relative">
            <div className="h-32 w-32 overflow-hidden rounded-2xl border-4 border-white shadow-elev">
              {imagePreview || imagemUrl ? (
                <img src={imagePreview ?? imagemUrl ?? ''} alt="" className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-soft-green">
                  <ShoppingBag className="h-12 w-12 text-primary" />
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="absolute bottom-0 right-0 flex h-10 w-10 items-center justify-center rounded-full border-4 border-white bg-accent text-white shadow-card hover:opacity-90"
            >
              <Camera className="h-4 w-4" />
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => onImageFile(e.target.files?.[0] ?? null)}
            />
          </div>
          <p className="mt-4 text-center text-xs text-ink-muted">Foto do produto (opcional).</p>

          <div className="mt-6 w-full rounded-lg bg-bg px-4 py-3">
            <label className="flex items-center justify-between text-sm">
              <span className="font-semibold text-primary">Produto ativo</span>
              <input
                type="checkbox"
                checked={ativo}
                onChange={(e) => setAtivo(e.target.checked)}
                className="h-5 w-5 accent-primary"
              />
            </label>
            <p className="mt-1 text-[11px] text-ink-muted">Produtos inativos não aparecem para venda.</p>
          </div>

          {estoqueAtual <= estoqueMinimo && (
            <div className="mt-3 w-full rounded-lg bg-status-warning-light p-3 text-xs text-status-warning">
              <AlertTriangle className="mr-1 inline h-3 w-3" />
              Estoque atual abaixo ou igual ao mínimo.
            </div>
          )}
        </Card>

        <div className="space-y-4 md:col-span-2">
          <Card>
            <h3 className="mb-3 font-display text-lg text-primary">Identificação</h3>
            <div className="space-y-3">
              <Input
                label="Nome *"
                value={nome}
                error={errors.nome}
                onChange={(e) => {
                  setNome(e.target.value);
                  if (errors.nome) setErrors((p) => ({ ...p, nome: undefined }));
                }}
                leftIcon={<ShoppingBag className="h-4 w-4" />}
              />
              <div>
                <label className="label">Descrição</label>
                <textarea
                  value={descricao}
                  onChange={(e) => setDescricao(e.target.value)}
                  rows={3}
                  className="input-field resize-none"
                />
              </div>
            </div>
          </Card>

          <Card>
            <h3 className="mb-3 font-display text-lg text-primary">Preços e código de barras</h3>
            <div className="grid gap-3 md:grid-cols-3">
              <Input
                label="Preço de venda *"
                type="text"
                inputMode="numeric"
                value={precoVenda ? numberToCurrency(precoVenda) : ''}
                error={errors.precoVenda}
                onChange={(e) => {
                  setPrecoVenda(parseCurrency(e.target.value));
                  if (errors.precoVenda) setErrors((p) => ({ ...p, precoVenda: undefined }));
                }}
                placeholder="0,00"
                leftIcon={<DollarSign className="h-4 w-4" />}
              />
              <Input
                label="Preço de custo"
                type="text"
                inputMode="numeric"
                value={precoCusto != null && precoCusto > 0 ? numberToCurrency(precoCusto) : ''}
                onChange={(e) => {
                  const d = e.target.value.replace(/\D/g, '');
                  setPrecoCusto(d ? parseCurrency(e.target.value) : null);
                }}
                placeholder="0,00"
                leftIcon={<DollarSign className="h-4 w-4" />}
                hint="Opcional"
              />
              <Input
                label="Código de barras (opcional)"
                value={codigoBarras}
                onChange={(e) => setCodigoBarras(e.target.value)}
                placeholder="789..."
                leftIcon={<Barcode className="h-4 w-4" />}
              />
            </div>
          </Card>

          <Card>
            <h3 className="mb-3 font-display text-lg text-primary">Estoque e validade</h3>
            <div className="grid gap-3 md:grid-cols-3">
              <Input
                label="Estoque atual"
                type="number"
                min="0"
                step="1"
                value={estoqueAtual}
                onChange={(e) => setEstoqueAtual(parseInt(e.target.value || '0', 10))}
              />
              <Input
                label="Estoque mínimo"
                type="number"
                min="0"
                step="1"
                value={estoqueMinimo}
                onChange={(e) => setEstoqueMinimo(parseInt(e.target.value || '0', 10))}
                hint="Para alerta"
              />
              <Input
                label="Validade"
                type="date"
                value={dataVencimento}
                onChange={(e) => setDataVencimento(e.target.value)}
                leftIcon={<CalendarDays className="h-4 w-4" />}
                hint="Opcional"
              />
            </div>
          </Card>
        </div>
      </div>

      <div className="mt-6 flex justify-end gap-3">
        <Button
          variant="text"
          onClick={() => navigate('/admin/produtos')}
          disabled={saving}
          className="text-accent hover:bg-accent/10"
        >
          Cancelar
        </Button>
        <Button onClick={handleSave} loading={saving} leftIcon={<Save className="h-4 w-4" />}>
          {isEdit ? 'Salvar alterações' : 'Cadastrar produto'}
        </Button>
      </div>
    </div>
  );
}
