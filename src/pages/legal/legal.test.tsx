// Fase 4, itens 4.2 e 4.3: as páginas dos documentos legais abrem completas.
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
import TermosClinicaPage from './TermosClinicaPage';
import AcordoDadosPage from './AcordoDadosPage';
import PoliticaPrivacidadePage from './PoliticaPrivacidadePage';

const abrir = (el: React.ReactElement) => render(<MemoryRouter>{el}</MemoryRouter>);

describe('documentos legais', () => {
  it('termos para clínicas: título, versão, cláusulas e link para o DPA', () => {
    abrir(<TermosClinicaPage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Termos de Uso para clínicas' })).toBeInTheDocument();
    expect(screen.getByText('Versão 2026-12-05')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '5. Cancelamento e fim do contrato' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '6. Disponibilidade e suporte' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Acordo de Tratamento de Dados' })).toHaveAttribute('href', '/dpa');
  });

  it('DPA: suboperadores e encarregado', () => {
    abrir(<AcordoDadosPage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Acordo de Tratamento de Dados (DPA)' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '6. Suboperadores' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '11. Encarregado (DPO)' })).toBeInTheDocument();
  });

  it('privacidade: prazos de guarda e, sem DPO configurado, o canal de suporte', () => {
    abrir(<PoliticaPrivacidadePage />);
    expect(screen.getByText(/Registro de quem da equipe acessou o prontuário: 5 anos/)).toBeInTheDocument();
    expect(screen.getByText(/canal de suporte da Plataforma/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Termos de Uso para clínicas' })).toHaveAttribute('href', '/termos-clinica');
  });
});
