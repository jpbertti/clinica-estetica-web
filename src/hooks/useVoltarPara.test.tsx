// Telas abertas de mais de um lugar voltam para onde o usuário estava.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const RAIZ = path.resolve(__dirname, '../..');
const ler = (arquivo: string) => readFileSync(path.join(RAIZ, arquivo), 'utf8');

describe('voltar para a origem', () => {
  it('Detalhes da clínica abre Horários e Endereço e contato dizendo para voltar a ela', () => {
    const fonte = ler('src/pages/admin/configuracoes/AdminDetalhesPage.tsx');
    expect(fonte).toMatch(/navigate\('\/admin\/horarios', \{ state: \{ voltar: '\/admin\/configuracoes\/detalhes' \} \}\)/);
    expect(fonte).toMatch(/navigate\('\/admin\/configuracoes\/dados', \{ state: \{ voltar: '\/admin\/configuracoes\/detalhes', foco: 'endereco' \} \}\)/);
  });

  it('Endereço e contato usa a origem no voltar, no cancelar e depois de salvar', () => {
    const fonte = ler('src/pages/admin/configuracoes/AdminDadosClinicaPage.tsx');
    expect(fonte).toContain("useVoltarPara('/admin/configuracoes')");
    expect(fonte).not.toMatch(/navigate\('\/admin\/configuracoes'\)/);
    expect(fonte).not.toMatch(/back="\/admin\/configuracoes"/);
  });

  it('sessão de fotos aberta pela tela de fotos volta para ela (padrão: a aba Fotos do cliente)', () => {
    const fonte = ler('src/pages/admin/clientes/FotoSessaoPage.tsx');
    expect(fonte).toContain('useVoltarPara(`${basePath}?tab=fotos`)');
    expect(fonte).not.toContain('navigate(`${basePath}?tab=fotos`)');
  });
});
