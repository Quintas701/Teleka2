// saborconecta_project/saborconecta_frontend/src/components/ErrorBoundary.js

import React from 'react';

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error) {
    // Atualiza o estado para que a próxima renderização mostre a UI de fallback.
    return { hasError: true };
  }

  componentDidCatch(error, errorInfo) {
    // Você também pode registrar o erro em um serviço de relatórios de erros
    console.error("Uncaught error in component:", error, errorInfo);
    this.setState({ error, errorInfo });
  }

  render() {
    if (this.state.hasError) {
      // Você pode renderizar qualquer UI de fallback personalizada
      return (
        <div style={{ padding: '20px', textAlign: 'center', border: '1px solid #ff4d4f', borderRadius: '8px', margin: '20px auto', maxWidth: '600px', backgroundColor: '#fff0f0' }}>
          <h1 style={{ color: '#ff4d4f' }}>Oops! Algo deu errado.</h1>
          <p style={{ color: '#555' }}>
            Pedimos desculpas pelo inconveniente. Por favor, tente recarregar a página.
          </p>
          {this.state.error && (
            <details style={{ whiteSpace: 'pre-wrap', textAlign: 'left', marginTop: '20px', borderTop: '1px solid #ffccc7', paddingTop: '10px' }}>
              <summary style={{ cursor: 'pointer', fontWeight: 'bold' }}>Detalhes do Erro</summary>
              <p style={{ fontSize: '0.8em', color: '#888' }}>
                {this.state.error.toString()}
                <br />
                {this.state.errorInfo?.componentStack}
              </p>
            </details>
          )}
          <button 
            onClick={() => window.location.reload()} 
            style={{ marginTop: '20px', padding: '10px 20px', backgroundColor: '#40a9ff', color: 'white', border: 'none', borderRadius: '5px', cursor: 'pointer' }}
          >
            Recarregar Página
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;