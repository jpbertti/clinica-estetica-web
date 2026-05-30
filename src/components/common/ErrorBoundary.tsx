import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { captureError } from '@/lib/monitoring';

const COLOR_PRIMARY = '#2F5E46';
const COLOR_ACCENT = '#C7A36B';

interface Props {
  children: ReactNode;
  /** Fallback customizado; se ausente, usa a tela padrão. */
  fallback?: ReactNode;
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

  render(): ReactNode {
    if (!this.state.hasError) return this.props.children;
    if (this.props.fallback) return this.props.fallback;

    return (
      <div
        className="flex min-h-screen w-full flex-col items-center justify-center p-6 text-center"
        style={{ backgroundColor: '#F6F4EF' }}
      >
        <span
          className="flex h-20 w-20 items-center justify-center rounded-full"
          style={{ backgroundColor: `${COLOR_ACCENT}1A`, color: COLOR_ACCENT }}
        >
          <AlertTriangle className="h-10 w-10" />
        </span>
        <h1 className="mt-6 font-display text-2xl font-bold" style={{ color: COLOR_PRIMARY }}>
          Algo deu errado
        </h1>
        <p className="mt-2 max-w-md text-sm text-gray-600">
          Encontramos um erro inesperado nesta tela. Nossa equipe foi notificada.
          Tente recarregar a página.
        </p>
        {import.meta.env.DEV && this.state.error && (
          <pre className="mt-4 max-w-lg overflow-auto rounded-lg bg-black/5 p-3 text-left text-xs text-red-700">
            {this.state.error.message}
          </pre>
        )}
        <button
          onClick={this.handleReload}
          className="mt-6 inline-flex items-center gap-2 rounded-lg px-5 py-3 text-sm font-bold text-white shadow-card transition-opacity hover:opacity-90"
          style={{ backgroundColor: COLOR_PRIMARY }}
        >
          <RefreshCw className="h-4 w-4" />
          Recarregar
        </button>
      </div>
    );
  }
}
