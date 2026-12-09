import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'Ocorreu um erro inesperado ao carregar a escala.',
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Schedule ErrorBoundary caught:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FDFBFC] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-[#E8D9E1] rounded-xl p-6 shadow-sm">
            <h2 className="text-lg font-semibold text-[#1F151A]">
              Erro ao processar operação da escala
            </h2>
            <p className="mt-2 text-sm text-[#6B5460] leading-relaxed">
              Não foi possível concluir a comunicação com o banco de dados. Você pode tentar
              recarregar a página para restaurar a sessão.
            </p>
            <div className="mt-4 p-3 rounded-lg bg-[#FAF5F7] border border-[#EFE4EA] text-xs font-mono text-[#7C224A] break-all max-h-36 overflow-auto">
              {this.state.message}
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 px-4 py-2 text-sm font-medium text-white bg-[#8E2955] hover:bg-[#7C224A] rounded-lg transition-colors whitespace-nowrap"
            >
              Recarregar página
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
