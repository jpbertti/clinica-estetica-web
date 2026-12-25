// Topo do app (pedido do usuário, 20/12): duas pílulas cinza, uma com a
// bandeira redonda e a setinha, outra com as iniciais e a setinha. Sem o
// código do idioma nem o nome no botão; o menu aberto continua igual.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
vi.mock('@/stores/auth', () => ({
  useAuth: () => ({ userNome: 'João Pedro', userEmail: 'joao.pedro@exemplo.com', userAvatarUrl: null }),
}));

import { AccountMenu } from './AccountMenu';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';

describe('topo: idioma e conta', () => {
  it('o idioma mostra só a bandeira redonda e a setinha, e o menu continua com as opções', async () => {
    render(<LanguageSwitcher />);
    const botao = screen.getByRole('button', { name: 'Idioma' });
    expect(botao).toHaveClass('rounded-full');
    expect(botao).not.toHaveTextContent('BR');
    await userEvent.click(botao);
    expect(screen.getByRole('option', { name: /BR/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /EN/ })).toBeInTheDocument();
  });

  it('a conta mostra as iniciais (JP) e a setinha, sem o nome; o menu mostra nome e e-mail', async () => {
    render(
      <MemoryRouter>
        <AccountMenu items={[]} onSair={() => {}} />
      </MemoryRouter>,
    );
    const botao = screen.getByRole('button', { name: /conta/i });
    expect(botao).toHaveAccessibleName('Menu da conta');
    expect(botao).toHaveClass('rounded-full');
    expect(botao).toHaveTextContent(/JP$/);
    await userEvent.click(botao);
    expect(screen.getByText('João Pedro')).toBeInTheDocument();
    expect(screen.getByText('joao.pedro@exemplo.com')).toBeInTheDocument();
  });
});
