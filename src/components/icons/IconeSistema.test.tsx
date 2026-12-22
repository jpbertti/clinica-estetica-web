// Ícones ilustrados (DESIGN.md › Ícones ilustrados): todos do mesmo tamanho, sempre pela mesma peça.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ICONES_SISTEMA_USADOS, TAMANHO_ICONE_SISTEMA, caminhoIconeSistema, iconeSistema } from './IconeSistema';

const RAIZ = path.resolve(__dirname, '../../..');

/** Telas já trocadas e os ícones que o usuário escolheu para cada uma (DESIGN.md › Ícones ilustrados). */
const TELAS: Record<string, string[]> = {
  'src/components/layouts/AdminShell.tsx': [
    'dashboard', 'calendario', 'whatsapp', 'vazio-lista-espera', 'vazio-procedimentos', 'clientes', 'retorno-cliente',
    'aniversario', 'orcamentos', 'vazio-profissionais', 'produtos', 'caixa-registradora', 'link-pagamento', 'cupom',
    'financeiro', 'relatorios', 'planos-cobrancas', 'configuracoes', 'mais', 'sair',
  ],
  'src/pages/admin/configuracoes/AdminConfiguracoesPage.tsx': [
    'informacoes', 'relogio', 'ficha-anamnese', 'vazio-fichas-admin', 'antes-depois-fotos', 'orientacao-pos-atendimento',
    'planos-cobrancas', 'duas-etapas', 'trocar-senha', 'nfe', 'procedimentos-2', 'clinicas', 'financeiro',
    'promocao',
  ],
  'src/pages/admin/assinatura/AdminAssinaturaPage.tsx': ['cartao'],
  'src/pages/admin/configuracoes/AdminDetalhesPage.tsx': [
    'wifi', 'carro', 'acessibilidade', 'atendimento-crianca', 'pix', 'cartao', 'dinheiro', 'instagram', 'facebook', 'tiktok',
    'youtube', 'linkedin', 'relogio', 'localizacao',
  ],
  'src/pages/admin/relatorios/AdminRelatoriosPage.tsx': [
    'relatorio-financeiro', 'comissao-atendimentos', 'comissao-produtos', 'cupom', 'relogio', 'clientes', 'venda-produtos',
    'venda-servico', 'orcamentos',
  ],
};
const PASTA = path.join(RAIZ, 'public/icons/icones-sistema');

/** Largura e altura de um WebP (cabeçalhos VP8X, VP8L e VP8). */
function tamanhoWebp(arquivo: string): { w: number; h: number } {
  const b = readFileSync(arquivo);
  if (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WEBP') throw new Error('não é WebP');
  const tipo = b.toString('ascii', 12, 16);
  if (tipo === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
  if (tipo === 'VP8L') {
    const v = b.readUInt32LE(21);
    return { w: (v & 0x3fff) + 1, h: ((v >> 14) & 0x3fff) + 1 };
  }
  return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
}

function arquivosDo(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() ? arquivosDo(p) : [p];
  });
}

describe('ícones ilustrados: mesmo tamanho', () => {
  it('todo arquivo da biblioteca do sistema é WebP de 256×256 (saiu do padronizar-icone.sh)', () => {
    for (const nome of readdirSync(PASTA)) {
      expect(tamanhoWebp(path.join(PASTA, nome)), nome).toEqual({ w: 256, h: 256 });
      // Formato mais leve (qualidade 80, compressão máxima): nenhum passa de 30 KB.
      expect(statSync(path.join(PASTA, nome)).size, nome).toBeLessThan(30_000);
    }
  });

  it('a peça trava um tamanho só, mesmo que a tela peça outro', () => {
    const Icone = iconeSistema('clientes');
    for (const pedido of ['h-4 w-4', 'h-5 w-5', 'h-10 w-10', 'relative h-5 w-5 shrink-0']) {
      const { container, unmount } = render(<Icone className={pedido} />);
      const classes = container.querySelector('img')!.className.split(' ');
      for (const c of TAMANHO_ICONE_SISTEMA.split(' ')) expect(classes, pedido).toContain(c);
      expect(classes.filter((c) => /^(h|w|size)-/.test(c)), pedido).toEqual(['h-7', 'w-7']);
      unmount();
    }
  });

  it('ninguém usa a biblioteca do sistema sem a peça (nem <img> direto, nem tamanho próprio)', () => {
    const fora = arquivosDo(path.join(RAIZ, 'src'))
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f) && !f.endsWith(path.join('icons', 'IconeSistema.tsx')))
      .filter((f) => readFileSync(f, 'utf8').includes('icones-sistema/'))
      .map((f) => path.relative(RAIZ, f));
    expect(fora, 'use iconeSistema(...) de components/icons/IconeSistema').toEqual([]);
  });
});

describe('IconeSistema', () => {
  it('todo ícone usado existe em public/icons/icones-sistema', () => {
    for (const nome of ICONES_SISTEMA_USADOS) {
      expect(existsSync(path.join(RAIZ, 'public', caminhoIconeSistema(nome))), nome).toBe(true);
    }
  });

  it('desenha a imagem sem texto para leitor de tela', () => {
    const Icone = iconeSistema('clientes');
    const { container } = render(<Icone className="h-5 w-5" />);
    const img = container.querySelector('img');
    expect(img?.getAttribute('src')).toBe('/icons/icones-sistema/clientes.webp');
    expect(img?.getAttribute('alt')).toBe('');
    expect(img?.getAttribute('aria-hidden')).toBe('true');
  });

  it('menu lateral, "Mais" e barra de baixo do admin usam os ícones combinados', () => {
    const shell = readFileSync(path.join(RAIZ, 'src/components/layouts/AdminShell.tsx'), 'utf8');
    for (const nome of TELAS['src/components/layouts/AdminShell.tsx']) expect(shell, nome).toContain(`iconeSistema('${nome}')`);
    expect(shell).toContain('abas={[PAINEL, AGENDA, CLIENTES, CAIXA]}');
    expect(shell).not.toMatch(/LayoutDashboard|CalendarDays|DollarSign/);
  });

  it('cada tela trocada usa os ícones combinados com o usuário, e todo ícone usado está numa tela', () => {
    for (const [arquivo, nomes] of Object.entries(TELAS)) {
      const fonte = readFileSync(path.join(RAIZ, arquivo), 'utf8');
      for (const nome of nomes) expect(fonte, `${arquivo}: ${nome}`).toContain(`iconeSistema('${nome}')`);
    }
    const emAlgumaTela = new Set(Object.values(TELAS).flat());
    for (const nome of ICONES_SISTEMA_USADOS) expect(emAlgumaTela.has(nome), nome).toBe(true);
  });

  it('Configurações do admin: os 15 atalhos ilustrados, nenhum de traço', () => {
    const fonte = readFileSync(path.join(RAIZ, 'src/pages/admin/configuracoes/AdminConfiguracoesPage.tsx'), 'utf8');
    for (const tracoQueSai of ['Info', 'Clock', 'FileText', 'FileSignature', 'Images', 'HeartPulse', 'CreditCard', 'ShieldCheck', 'KeyRound', 'FileCheck2', 'Gift', 'Building2', 'DollarSign', 'Receipt', 'Tag']) {
      expect(fonte, tracoQueSai).not.toMatch(new RegExp(`<${tracoQueSai} />`));
    }
    expect(fonte).not.toMatch(/from 'lucide-react'/);
  });

  it('Assinatura do admin: o círculo da forma de pagamento usa o cartão ilustrado; Pix e boleto seguem como estão', () => {
    const fonte = readFileSync(path.join(RAIZ, 'src/pages/admin/assinatura/AdminAssinaturaPage.tsx'), 'utf8');
    expect(fonte).toMatch(/<PixIcon \/> : assinatura\?\.formaPagamento === 'boleto' \? <FileText \/> : <Cartao \/>/);
    expect(fonte).not.toMatch(/<CreditCard \/>/);
  });

  it('Relatórios do admin: 9 dos 10 relatórios ilustrados; Performance operacional e os cartões de resumo seguem de traço', () => {
    const fonte = readFileSync(path.join(RAIZ, 'src/pages/admin/relatorios/AdminRelatoriosPage.tsx'), 'utf8');
    const lista = fonte.slice(fonte.indexOf('const REPORTS'), fonte.indexOf('];', fonte.indexOf('const REPORTS')));
    for (const tracoQueSai of ['Wallet', 'PiggyBank', 'ShoppingBag', 'Ticket', 'Clock', 'Users', 'BarChart3', 'FileText']) {
      expect(lista, tracoQueSai).not.toMatch(new RegExp(`icon: ${tracoQueSai} }`));
    }
    expect(lista).toMatch(/icon: Activity }/);
  });

  it('Detalhes da clínica: comodidades, formas de pagamento, redes e atalhos ilustrados', () => {
    const fonte = readFileSync(path.join(RAIZ, 'src/pages/admin/configuracoes/AdminDetalhesPage.tsx'), 'utf8');
    for (const tracoQueSai of ['Wifi', 'Car', 'Accessibility', 'Baby', 'PixIcon', 'CreditCard', 'Banknote', 'Instagram', 'Facebook', 'Music2', 'Youtube', 'Linkedin', 'Clock', 'MapPin']) {
      expect(fonte, tracoQueSai).not.toMatch(new RegExp(`\\b${tracoQueSai}\\b`));
    }
  });

  it('na lista de atalhos o ícone ilustrado não estica: só a logo enche o círculo', () => {
    const lista = readFileSync(path.join(RAIZ, 'src/components/ui/MenuList.tsx'), 'utf8');
    expect(lista).not.toMatch(/\[&>img\]:h-full/);
    expect(lista).toContain('[&>img:not(.icone-sistema)]:h-full');
  });
});
