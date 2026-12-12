// Passo "Para quem" do novo agendamento: cliente de outra clínica aparece só
// com o nome abreviado (o banco já manda assim) e o pedido de vínculo.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { NovoAgendamentoForm, type ClienteOpcao } from './NovoAgendamentoForm';

const daCasa: ClienteOpcao = {
  id: 'c1', nomeCompleto: 'Bruna Da Casa', email: 'bruna@exemplo.test', telefone: '11977770202',
  tipo: 'cliente', vinculado: true,
};
const deFora: ClienteOpcao = {
  id: 'c2', nomeCompleto: 'Mariana V.', email: '', telefone: null, tipo: 'cliente', vinculado: false,
};

function montar(clients: ClienteOpcao[]) {
  const onRequestLink = vi.fn().mockResolvedValue(undefined);
  render(
    <MemoryRouter>
      <NovoAgendamentoForm
        step="client" onStepChange={vi.fn()} onCancel={vi.fn()} onNext={vi.fn()}
        loadingProcedures={false} totalProcedures={0} procedureSearch="" onProcedureSearch={vi.fn()}
        services={[]} packages={[]} selectedService={null} selectedPackage={null}
        onPickService={vi.fn()} onPickPackage={vi.fn()} emptyProceduresText=""
        loadingClients={false} clientSearch="" onClientSearch={vi.fn()} clients={clients}
        selectedClient={null} onPickClient={vi.fn()} onRequestLink={onRequestLink}
      />
    </MemoryRouter>,
  );
  return { onRequestLink, user: userEvent.setup() };
}

describe('novo agendamento: cliente de outra clínica', () => {
  it('mostra o nome abreviado e "já tem conta", sem contato', () => {
    montar([daCasa, deFora]);
    expect(screen.getByText('Mariana V.')).toBeInTheDocument();
    expect(screen.getByText('Já tem conta no Lembrê')).toBeInTheDocument();
    // A cliente da clínica continua com o telefone.
    expect(screen.getByText('(11) 97777-0202')).toBeInTheDocument();
  });

  it('pedir vínculo continua funcionando', async () => {
    const { onRequestLink, user } = montar([deFora]);
    await user.click(screen.getByRole('button', { name: 'Pedir permissão' }));
    expect(onRequestLink).toHaveBeenCalledWith(deFora);
    expect(await screen.findByText('Pedido enviado')).toBeInTheDocument();
  });
});
