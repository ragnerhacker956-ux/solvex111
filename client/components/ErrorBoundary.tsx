import React from 'react';
import { formatReadableError } from '../lib/validation';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: formatReadableError(error),
    };
  }

  componentDidCatch(error: Error): void {
    console.error('Solvex ErrorBoundary:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="container-xl py-5">
          <div className="sx-card mx-auto" style={{ maxWidth: 560 }}>
            <div className="sx-card-header text-danger">
              <i className="fa fa-shield-halved me-2" />
              Erro de Execução ou Permissão
            </div>
            <div className="sx-card-body">
              <p className="text-secondary small mb-3">{this.state.message}</p>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  this.setState({ hasError: false, message: '' });
                  window.location.href = '/';
                }}
              >
                Recarregar Aplicação
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
