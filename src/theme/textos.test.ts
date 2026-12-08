/**
 * Guarda das regras de escrita achadas no passe visual (6.20):
 * - Plural de verdade, nunca "(s)": "1 ficha registrada", "3 fichas registradas".
 * - Sem `capitalize` do CSS: ele põe "Dos", "De" e "Feira" em maiúscula.
 * - Rótulos e títulos curtos em caixa de frase ("Alterar senha", não "Alterar Senha").
 *   Ficam livres nomes próprios, siglas, nomes de documento e de tela citados.
 * - A cor do status de agendamento vem de utils/statusAgendamento (um mapa só).
 * - "Pix", não "PIX" (grafia do Banco Central).
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { ptBR } from '@/i18n/translations';

const SRC = path.resolve(__dirname, '..');
const rel = (p: string) => path.relative(SRC, p).split(path.sep).join('/');

function arquivos(dir: string): string[] {
  return readdirSync(dir).flatMap((nome) => {
    const p = path.join(dir, nome);
    if (statSync(p).isDirectory()) return arquivos(p);
    return /\.tsx?$/.test(p) && !/\.test\.tsx?$/.test(p) ? [p] : [];
  });
}

/** Palavras que podem vir em maiúscula no meio do rótulo. */
const LIVRES = new Set(
  (
    'Vellora WhatsApp Asaas Pix Google Agenda Maps QR Code PDF CSV Excel NFS-e NF-e LGPD DPO Super Admin ' +
    'Edge Functions Política Privacidade Termos Uso Acordo Tratamento Dados Clínica Clínicas Detalhes ' +
    'Agendamentos Perfil Encaixar Editar Configurações Pagamentos Assinatura Esqueci Cidade UF ' +
    'Supabase Chrome Safari Plataforma'
  ).split(' '),
);

/** Rótulos que são nome de documento ou de produto, e ficam como estão. */
const ROTULOS_LIVRES = new Set([
  'legal.privacy',
  'legal.terms',
  'legal.privacyTitle',
  'legal.termsTitle',
  'cookies.policy',
  'cadastroClinica.acceptClinicTerms',
  'cadastroClinica.acceptDpa',
  'status.comp.edge',
  'assinar.pixQr',
  'sucesso.resch.addGoogle',
  'appCliente.svcs.openMaps',
  'profissionalForm.namePlaceholder',
  'landingNova.virada.who',
]);

describe('regras de escrita', () => {
  const lista = arquivos(SRC);

  it('plural de verdade, sem "(s)"', () => {
    const erros: string[] = [];
    for (const f of lista) {
      readFileSync(f, 'utf8').split('\n').forEach((linha, i) => {
        // Só em texto: "ficha(s) registrada", "vinculado(s)'". Em código, (s) vem antes de ; , ) } ou =>.
        if (/[a-zà-ú]{3}\((s|es|ões|is)\)(?=\s+[a-zà-ú]|['"`.])/.test(linha) && !/http\(s\)|^\s*(\/\/|\/?\*)/.test(linha)) {
          erros.push(`${rel(f)}:${i + 1}  ${linha.trim().slice(0, 90)}`);
        }
      });
    }
    expect(erros, erros.join('\n')).toEqual([]);
  });

  it('sem capitalize do CSS', () => {
    const erros: string[] = [];
    for (const f of lista.filter((p) => p.endsWith('.tsx'))) {
      readFileSync(f, 'utf8').split('\n').forEach((linha, i) => {
        if (/className=.*\bcapitalize\b/.test(linha)) erros.push(`${rel(f)}:${i + 1}`);
      });
    }
    expect(erros, erros.join('\n')).toEqual([]);
  });

  it('rótulos e títulos curtos em caixa de frase', () => {
    const erros: string[] = [];
    for (const [chave, texto] of Object.entries(ptBR)) {
      if (ROTULOS_LIVRES.has(chave) || texto.length > 45 || /[.:;?!"“]\s/.test(texto) || chave.startsWith('landing.tst.')) continue;
      const palavras = texto.split(/[\s/]+/).slice(1);
      const errada = palavras.find((p) => {
        const limpa = p.replace(/[()!?.,✨…]/g, '');
        return /^[A-ZÀ-Ú][a-zà-ú]/.test(limpa) && !LIVRES.has(limpa);
      });
      if (errada) erros.push(`${chave}: ${texto}`);
    }
    expect(erros, erros.join('\n')).toEqual([]);
  });

  it('cor de status de agendamento vem do mapa único', () => {
    const erros: string[] = [];
    for (const f of lista) {
      if (rel(f) === 'utils/statusAgendamento.ts') continue;
      const s = readFileSync(f, 'utf8');
      if (/\b(confirmado|concluido):\s*['{][^\n]*(success|info|status-success|status-info)/.test(s)) erros.push(rel(f));
    }
    expect(erros, erros.join('\n')).toEqual([]);
  });

  it('Pix, não PIX, nos textos da tela', () => {
    const erros = Object.entries(ptBR).filter(([, v]) => /\bPIX\b/.test(v)).map(([k, v]) => `${k}: ${v}`);
    expect(erros, erros.join('\n')).toEqual([]);
  });
});
