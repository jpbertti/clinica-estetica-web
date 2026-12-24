// Importar clientes por planilha (fase 5, item 5.4). Três passos: escolher o
// CSV, conferir as colunas e a prévia, importar em lotes de 50 e baixar o
// relatório. Só o admin (o banco confere em importar_clientes).
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { queryClient } from '@/lib/queryClient';
import { Download, FileSpreadsheet, Upload } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import toast from 'react-hot-toast';
import { clientsRepo, type ResultadoImportacao } from '@/repositories/clients';
import { useAuth } from '@/stores/auth';
import {
  CAMPOS,
  adivinharColunas,
  decodificar,
  lerCsv,
  linhasParaImportar,
  modeloCsv,
  relatorioCsv,
  validarLinhas,
  type Campo,
  type MapaColunas,
} from '@/features/importacao/planilhaClientes';
import { PageHeader } from '@/components/common/PageHeader';
import { SecaoForm } from '@/components/common/SecaoForm';
import { Button } from '@/components/ui/Button';
import { humanizeError } from '@/lib/errors';
import { mascaraTelefone } from '@/utils/format';
import { useT } from '@/i18n';

const Informacoes = iconeSistema('informacoes');

const LOTE = 50;
const MAX_LINHAS = 5000;
/** Linhas prontas mostradas na prévia (as com problema aparecem todas). */
const PREVIA_PRONTAS = 20;

type Situacao = ResultadoImportacao['resultado'] | 'ficouDeFora';
type ItemRelatorio = { linha: number; nome: string; situacao: Situacao; motivo: string };

function baixar(nome: string, texto: string) {
  const url = URL.createObjectURL(new Blob([String.fromCharCode(0xfeff) + texto], { type: 'text/csv;charset=utf-8;' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function lerArquivo(arquivo: File): Promise<ArrayBuffer> {
  return new Promise((ok, falhou) => {
    const leitor = new FileReader();
    leitor.onload = () => ok(leitor.result as ArrayBuffer);
    leitor.onerror = () => falhou(leitor.error);
    leitor.readAsArrayBuffer(arquivo);
  });
}

export default function AdminImportarClientesPage() {
  const t = useT();
  const navigate = useNavigate();
  const clinicaId = useAuth((s) => s.clinicaAtivaId);

  const [nomeArquivo, setNomeArquivo] = useState('');
  const [linhas, setLinhas] = useState<string[][] | null>(null);
  const [mapa, setMapa] = useState<MapaColunas | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [progresso, setProgresso] = useState<{ feito: number; total: number } | null>(null);
  const [relatorio, setRelatorio] = useState<ItemRelatorio[] | null>(null);

  const conferidas = useMemo(() => (linhas && mapa ? validarLinhas(linhas, mapa) : []), [linhas, mapa]);
  const prontas = useMemo(() => linhasParaImportar(conferidas), [conferidas]);
  const comErro = conferidas.filter((l) => l.erros.length);
  const repetidas = conferidas.filter((l) => !l.erros.length && l.repetidaDe != null);
  const previa = useMemo(() => {
    const problemas = conferidas.filter((l) => l.erros.length || l.repetidaDe != null);
    const boas = conferidas.filter((l) => !l.erros.length && l.repetidaDe == null).slice(0, PREVIA_PRONTAS);
    return [...problemas, ...boas].sort((a, b) => a.linha - b.linha);
  }, [conferidas]);

  const recomecar = () => {
    setNomeArquivo('');
    setLinhas(null);
    setMapa(null);
    setAviso(null);
    setRelatorio(null);
    setProgresso(null);
  };

  const escolher = async (arquivo: File | undefined) => {
    if (!arquivo) return;
    recomecar();
    setNomeArquivo(arquivo.name);
    try {
      const tabela = lerCsv(decodificar(await lerArquivo(arquivo)));
      if (tabela.length < 2) {
        setAviso(t('importarClientes.vazio'));
        return;
      }
      if (tabela.length - 1 > MAX_LINHAS) {
        setAviso(t('importarClientes.muitoGrande', { n: MAX_LINHAS }));
        return;
      }
      setLinhas(tabela);
      setMapa(adivinharColunas(tabela[0]));
    } catch {
      setAviso(t('importarClientes.erroLeitura'));
    }
  };

  const importar = async () => {
    if (!clinicaId || !prontas.length) return;
    const itens: ItemRelatorio[] = [];
    const porLinha = new Map(conferidas.map((l) => [l.linha, l]));
    let falhou: unknown = null;
    setProgresso({ feito: 0, total: prontas.length });
    for (let i = 0; i < prontas.length; i += LOTE) {
      const lote = prontas.slice(i, i + LOTE);
      try {
        const res = await clientsRepo.importar(clinicaId, lote);
        for (const r of res) {
          itens.push({
            linha: r.linha,
            nome: porLinha.get(r.linha)?.nome ?? '',
            situacao: r.resultado,
            motivo: r.motivo ?? '',
          });
        }
      } catch (e) {
        // Um lote que falhou não para os outros: vira erro no relatório.
        falhou ??= e;
        const motivo = humanizeError(e, t('importarClientes.erroLeitura'));
        for (const l of lote) itens.push({ linha: l.linha, nome: l.nome, situacao: 'erro', motivo });
      }
      setProgresso({ feito: Math.min(i + LOTE, prontas.length), total: prontas.length });
    }
    // O que ficou de fora na prévia também entra no relatório.
    for (const l of conferidas) {
      if (l.erros.length) {
        itens.push({ linha: l.linha, nome: l.nome, situacao: 'ficouDeFora', motivo: l.erros.map((k) => t(k)).join('; ') });
      } else if (l.repetidaDe != null) {
        itens.push({ linha: l.linha, nome: l.nome, situacao: 'ficouDeFora', motivo: t('importarClientes.repetidaDe', { n: l.repetidaDe }) });
      }
    }
    itens.sort((a, b) => a.linha - b.linha);
    if (falhou) toast.error(t('importarClientes.erroLote', { msg: humanizeError(falhou, '') }));
    setRelatorio(itens);
    setProgresso(null);
    queryClient.invalidateQueries({ queryKey: ['admin', 'clientes'] }).catch(() => {});
  };

  const baixarRelatorio = () => {
    if (!relatorio) return;
    baixar(
      'relatorio-importacao.csv',
      relatorioCsv(relatorio.map((i) => ({ linha: i.linha, nome: i.nome, resultado: t(`importarClientes.res.${i.situacao}`), motivo: i.motivo }))),
    );
  };

  const mudarColuna = (campo: Campo, valor: string) =>
    setMapa((m) => (m ? { ...m, [campo]: valor === '' ? null : Number(valor) } : m));

  const totais = useMemo(() => {
    const conta = new Map<Situacao, number>();
    for (const i of relatorio ?? []) conta.set(i.situacao, (conta.get(i.situacao) ?? 0) + 1);
    return (['criado', 'ja_cliente', 'pedido_enviado', 'erro', 'ficouDeFora'] as Situacao[])
      .filter((s) => conta.get(s))
      .map((s) => ({ situacao: s, n: conta.get(s)! }));
  }, [relatorio]);

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader back={() => navigate('/admin/clientes')} title={t('importarClientes.title')} subtitle={t('importarClientes.subtitle')} />

      <div className="flex flex-col gap-8">
        {relatorio ? (
          <SecaoForm eyebrow={t('importarClientes.resumo')} titulo={t('importarClientes.concluido')}>
            <ul aria-label={t('importarClientes.resumo')} className="divide-y divide-divider rounded-2xl bg-bg-card px-4 shadow-card">
              {totais.map((x) => (
                <li key={x.situacao} className="flex items-center justify-between py-3 text-sm">
                  <span className="text-ink">{t(`importarClientes.res.${x.situacao}`)}</span>
                  <span className="num font-semibold text-primary">{x.n}</span>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button leftIcon={<Download className="h-4 w-4" />} onClick={baixarRelatorio}>
                {t('importarClientes.baixarRelatorio')}
              </Button>
              <Button variant="outline" onClick={recomecar}>
                {t('importarClientes.outroArquivo')}
              </Button>
              <Button variant="outline" onClick={() => navigate('/admin/clientes')}>
                {t('importarClientes.verClientes')}
              </Button>
            </div>
          </SecaoForm>
        ) : (
          <>
            <SecaoForm
              eyebrow={t('importarClientes.passoArquivo')}
              titulo={t('importarClientes.arquivo')}
              apoio={t('importarClientes.ajuda')}
              acao={
                <Button variant="outline" leftIcon={<FileSpreadsheet className="h-4 w-4" />} onClick={() => baixar('modelo-clientes.csv', modeloCsv())}>
                  {t('importarClientes.baixarModelo')}
                </Button>
              }
            >
              <label className="flex cursor-pointer items-center gap-3 rounded-2xl border border-dashed border-divider bg-bg-card p-4 text-sm text-ink shadow-card hover:bg-bg">
                <Upload className="h-5 w-5 shrink-0 text-accent" />
                <span className="min-w-0 flex-1">
                  {t('importarClientes.arquivo')}
                  {nomeArquivo && <span className="block truncate text-xs text-ink-muted">{nomeArquivo}</span>}
                </span>
                <input
                  type="file"
                  accept=".csv,text/csv,text/plain"
                  className="sr-only"
                  disabled={!!progresso}
                  onChange={(e) => {
                    void escolher(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
              <p className="mt-3 flex items-start gap-2 text-xs text-ink-muted">
                <Informacoes className="mt-0.5 h-4 w-4 shrink-0" />
                {t('importarClientes.aviso')}
              </p>
              {aviso && <p className="mt-3 text-sm text-status-error">{aviso}</p>}
            </SecaoForm>

            {linhas && mapa && (
              <>
                <SecaoForm eyebrow={t('importarClientes.passo2')} titulo={t('importarClientes.passoColunas')}>
                  <div className="grid gap-4 rounded-2xl bg-bg-card p-4 shadow-card sm:grid-cols-2">
                    {CAMPOS.map((campo) => (
                      <div key={campo}>
                        <label className="label" htmlFor={`imp-col-${campo}`}>
                          {t(`importarClientes.col.${campo}`)}
                        </label>
                        <select
                          id={`imp-col-${campo}`}
                          className="input-field"
                          value={mapa[campo] == null ? '' : String(mapa[campo])}
                          onChange={(e) => mudarColuna(campo, e.target.value)}
                          disabled={!!progresso}
                        >
                          <option value="">{t('importarClientes.naoUsar')}</option>
                          {linhas[0].map((c, i) => (
                            <option key={i} value={String(i)}>
                              {c || `#${i + 1}`}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                </SecaoForm>

                <SecaoForm
                  eyebrow={t('importarClientes.passoPrevia')}
                  titulo={t('importarClientes.prontas', { n: prontas.length })}
                  apoio={conferidas.length > previa.length ? t('importarClientes.mostrandoProblemas', { n: PREVIA_PRONTAS }) : undefined}
                >
                  <div className="mb-3 flex flex-col gap-1 text-sm">
                    {comErro.length > 0 && <p className="text-status-error">{t('importarClientes.comErro', { n: comErro.length })}</p>}
                    {repetidas.length > 0 && <p className="text-ink-muted">{t('importarClientes.repetidas', { n: repetidas.length })}</p>}
                  </div>
                  <ul className="divide-y divide-divider rounded-2xl bg-bg-card px-4 shadow-card">
                    {previa.map((l) => (
                      <li key={l.linha} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-3 text-sm">
                        <span className="num w-16 shrink-0 text-ink-muted">
                          {t('importarClientes.linha')} {l.linha}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold text-ink">{l.nome || t('comum.naoInformado')}</span>
                          <span className="num block truncate text-ink-muted">
                            {[l.telefone && mascaraTelefone(l.telefone), l.email].filter(Boolean).join(' · ')}
                          </span>
                        </span>
                        <span className="w-full sm:w-auto">
                          {l.erros.length ? (
                            <span className="text-status-error">{l.erros.map((k) => t(k)).join('; ')}</span>
                          ) : l.repetidaDe != null ? (
                            <span className="text-ink-muted">{t('importarClientes.repetidaDe', { n: l.repetidaDe })}</span>
                          ) : (
                            <span className="text-status-success">{t('importarClientes.ok')}</span>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-4 flex items-center gap-3">
                    <Button onClick={importar} loading={!!progresso} disabled={!prontas.length || !!progresso}>
                      {t('importarClientes.importar', { n: prontas.length })}
                    </Button>
                    {progresso && (
                      <span className="text-sm text-ink-muted" role="status">
                        {t('importarClientes.importando', { feito: progresso.feito, total: progresso.total })}
                      </span>
                    )}
                  </div>
                </SecaoForm>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
