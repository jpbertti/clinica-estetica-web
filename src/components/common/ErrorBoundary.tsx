import { Component, type ErrorInfo, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { AlertTriangle, Home, RefreshCw } from 'lucide-react';
import { captureError } from '@/lib/monitoring';

const COLOR_PRIMARY = '#2F5E46';
const COLOR_ACCENT = '#C7A36B';
const COLOR_ACCENT_INK = '#8A6A3B'; // dourado para texto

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
            ? 'flex min-h-[60vh] w-full flex-col items-center justify-center p-6 text-center'
            : 'flex min-h-screen w-full flex-col items-center justify-center p-6 text-center'
        }
        style={this.props.inline ? undefined : { backgroundColor: '#F6F4EF' }}
      >
        <span
          className="flex h-20 w-20 items-center justify-center rounded-full"
          style={{ backgroundColor: `${COLOR_ACCENT}1A`, color: COLOR_ACCENT_INK }}
        >
          <AlertTriangle className="h-10 w-10" />
        </span>
        <h1 className="mt-6 font-display text-2xl font-bold" style={{ color: COLOR_PRIMARY }}>
          Algo deu errado
        </h1>
        <p className="mt-2 max-w-md text-sm text-gray-600">
          Encontramos um erro inesperado nesta tela. Nossa equipe foi notificada.
          Tente novamente ou volte para o início.
        </p>
        {import.meta.env.DEV && this.state.error && (
          <pre className="mt-4 max-w-lg overflow-auto rounded-lg bg-black/5 p-3 text-left text-xs text-red-700">
            {this.state.error.message}
          </pre>
        )}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <button
            onClick={this.handleReload}
            className="inline-flex items-center gap-2 rounded-lg px-5 py-3 text-sm font-bold text-white shadow-card transition-opacity hover:opacity-90"
            style={{ backgroundColor: COLOR_PRIMARY }}
          >
            <RefreshCw className="h-4 w-4" />
            Recarregar
          </button>
          <button
            onClick={this.handleHome}
            className="inline-flex items-center gap-2 rounded-lg border px-5 py-3 text-sm font-bold transition-colors hover:bg-black/5"
            style={{ borderColor: `${COLOR_ACCENT}66`, color: COLOR_PRIMARY }}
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
