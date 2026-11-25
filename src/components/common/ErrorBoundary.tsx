import { Component, type ErrorInfo, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { AlertTriangle, Home, RefreshCw } from 'lucide-react';
import { captureError } from '@/lib/monitoring';
import { COLOR_BG } from '@/theme/tokens';


interface Props {
  children: ReactNode;
  /** Fallback customizado; se ausente, usa a tela padrão. */
  fallback?: ReactNode;
  /** Variante contida (ocupa a área de conteúdo, não a viewport toda). */
  inline?: boolean;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

/**
 * Captura erros de render em qualquer subárvore e mostra uma tela amigável
 * em vez do "white screen of death". Reporta ao Sentry via `captureError`.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    captureError(error, { componentStack: info.componentStack });
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleHome = () => {
    window.location.href = '/';
  };

  render(): ReactNode {
    if (!this.state.hasError) return this.props.children;
    if (this.props.fallback) return this.props.fallback;

    return (
      <div
        className={
          this.props.inline
            ? 'flex min-h-[60dvh] w-full flex-col items-center justify-center p-6 text-center'
            : 'flex min-h-dvh w-full flex-col items-center justify-center p-6 text-center'
        }
        style={this.props.inline ? undefined : { backgroundColor: COLOR_BG }}
      >
        <span
          className="flex h-20 w-20 items-center justify-center rounded-full bg-accent/10 text-accent"
        >
          <AlertTriangle className="h-10 w-10" />
        </span>
        <h1 className="mt-6 font-display text-2xl font-bold text-primary">
          Algo deu errado
        </h1>
        <p className="mt-2 max-w-md text-sm text-ink-light">
          Encontramos um erro inesperado nesta tela. Nossa equipe foi notificada.
          Tente novamente ou volte para o início.
        </p>
        {import.meta.env.DEV && this.state.error && (
          <pre className="mt-4 max-w-lg overflow-auto rounded-lg bg-black/5 p-3 text-left text-xs text-status-error">
            {this.state.error.message}
          </pre>
        )}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <button type="button"
            onClick={this.handleReload}
            className="inline-flex items-center gap-2 rounded-lg px-5 py-3 text-sm font-bold text-white shadow-card transition-opacity hover:opacity-90 bg-primary"
          >
            <RefreshCw className="h-4 w-4" />
            Recarregar
          </button>
          <button type="button"
            onClick={this.handleHome}
            className="inline-flex items-center gap-2 rounded-lg border px-5 py-3 text-sm font-bold transition-colors hover:bg-black/5 border-accent/40 text-primary"
          >
            <Home className="h-4 w-4" />
            Ir para o início
          </button>
        </div>
      </div>
    );
  }
}

/**
 * ErrorBoundary com escopo de rota: isola erros de uma tela (o shell/menu
 * continua funcionando) e se reseta automaticamente ao navegar (key = pathname).
 */
export function RouteErrorBoundary({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  return (
    <ErrorBoundary key={pathname} inline>
      {children}
    </ErrorBoundary>
  );
}
