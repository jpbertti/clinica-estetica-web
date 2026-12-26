import { Component, useEffect, type ErrorInfo, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { CloudAlert, WifiOff } from 'lucide-react';
import { EmptyState } from './EmptyState';
import { Button } from '@/components/ui/Button';
import { useOnline } from '@/hooks/useOnline';
import { ehFalhaAoCarregar, semConexao } from '@/lib/falhaAoCarregar';
import { captureError } from '@/lib/monitoring';
import { useT } from '@/i18n';

/** "Você está sem conexão" ou "Não foi possível carregar", com "Tentar de novo". */
export function AvisoDeFalha({ erro, onTentar, variant }: { erro: unknown; onTentar: () => void; variant?: 'page' | 'compact' }) {
  const t = useT();
  const online = useOnline();
  // Quando a internet volta, a tela tenta sozinha.
  useEffect(() => {
    window.addEventListener('online', onTentar);
    return () => window.removeEventListener('online', onTentar);
  }, [onTentar]);
  const conexao = !online || semConexao(erro);
  return (
    <div role="alert">
      <EmptyState
        variant={variant}
        icon={conexao ? <WifiOff /> : <CloudAlert />}
        title={t(conexao ? 'erro.telaSemConexao' : 'erro.telaNaoCarregou')}
        description={t(conexao ? 'erro.telaSemConexaoTexto' : 'erro.telaNaoCarregouTexto')}
        action={<Button onClick={onTentar}>{t('erro.tentarDeNovo')}</Button>}
      />
    </div>
  );
}

interface Props {
  children: ReactNode;
  consultas: QueryClient;
  /** Endereço atual: mudou de tela, o aviso some. */
  onde: string;
}

class Limite extends Component<Props, { erro: unknown; vez: number }> {
  state = { erro: null as unknown, vez: 0 };

  static getDerivedStateFromError(erro: unknown) {
    return { erro };
  }

  componentDidUpdate(antes: Props): void {
    if (antes.onde !== this.props.onde && this.state.erro !== null) this.tentar();
  }

  componentDidCatch(erro: unknown, info: ErrorInfo): void {
    // Defeito da tela segue para o ErrorBoundary, que registra. A queda da internet não é defeito.
    if (ehFalhaAoCarregar(erro) && !semConexao(erro)) captureError(erro, { componentStack: info.componentStack });
  }

  private tentar = () => {
    // As consultas que falharam voltam ao começo: sem isso, a tela lançaria o mesmo erro sem buscar de novo.
    void this.props.consultas.resetQueries({ predicate: (q) => q.state.status === 'error' && q.state.data === undefined });
    this.setState(({ vez }) => ({ erro: null, vez: vez + 1 }));
  };

  render(): ReactNode {
    const { erro, vez } = this.state;
    if (erro === null) return <Passar key={vez}>{this.props.children}</Passar>;
    if (!ehFalhaAoCarregar(erro)) throw erro;
    return <AvisoDeFalha erro={erro} onTentar={this.tentar} />;
  }
}

/** Só carrega a `key`: tentar de novo monta a tela do zero. */
const Passar = ({ children }: { children: ReactNode }) => <>{children}</>;

/**
 * Em volta de cada tela: quando a leitura falha, o menu continua e o meio mostra
 * o motivo com "Tentar de novo" (T-07 e T-19). Volta ao normal ao trocar de tela.
 */
export function LimiteDaPagina({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const consultas = useQueryClient();
  return (
    <Limite onde={pathname} consultas={consultas}>
      {children}
    </Limite>
  );
}
