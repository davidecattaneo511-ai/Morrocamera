import { Component, StrictMode, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';

interface ErrorBoundaryState {
  error: Error | null;
}

class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[Pellicola Segreta] Errore UI:', error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-dvh bg-[#0d0d0d] text-neutral-100 flex items-center justify-center p-6 font-mono">
          <div className="max-w-md w-full bg-[#161616] border border-neutral-800 rounded-2xl p-5 space-y-3">
            <p className="text-xs uppercase tracking-widest text-[#ff7800]">
              Errore Applicazione
            </p>
            <p className="text-sm text-neutral-200">{this.state.error.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-xl bg-[#ff7800] text-black text-xs font-bold uppercase tracking-wider"
            >
              Ricarica
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
);
