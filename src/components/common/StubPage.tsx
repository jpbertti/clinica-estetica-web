import { Construction } from 'lucide-react';
import { PageHeader } from './PageHeader';

export function StubPage({
  title,
  description,
  flutterRef,
}: {
  title: string;
  description?: string;
  flutterRef?: string;
}) {
  return (
    <div>
      <PageHeader title={title} subtitle={description ?? 'Migração para web pendente.'} />
      <div className="card">
        <div className="flex items-start gap-4">
          <div className="rounded-full bg-soft-gold p-3 text-accent">
            <Construction className="h-6 w-6" />
          </div>
          <div className="flex-1">
            <p className="font-semibold text-ink">Tela pronta para implementação</p>
            <p className="mt-1 text-sm text-ink-muted">
              A rota, o shell e a guarda de permissão já estão funcionando. A camada de dados
              (repositórios) já está disponível em <code className="rounded bg-bg px-1">src/repositories</code>.
              Basta consumir o repositório correspondente e renderizar a UI seguindo o padrão
              das telas já migradas.
            </p>
            {flutterRef && (
              <p className="mt-3 text-xs text-ink-muted">
                Referência Flutter:{' '}
                <code className="rounded bg-bg px-1 py-0.5">{flutterRef}</code>
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
