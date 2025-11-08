import React from 'react';
import PropTypes from 'prop-types';
import { Navigate, useLocation } from 'react-router-dom';
// Se preferir evitar dependência visual, pode remover o LoadingSpinner e retornar null
import LoadingSpinner from './LoadingSpinner';

function ProtectedRoute({ authUser, loadingAuth, showToast, children }) {
  const location = useLocation();

  // Enquanto valida a auth (ex.: buscando /auth/me/)
  if (loadingAuth) {
    return (
      <div className="main-middle">
        <LoadingSpinner text="A validar sessão..." />
      </div>
    );
  }

  // Sem utilizador autenticado → redireciona para login
  if (!authUser) {
    try {
      showToast?.('Faça login para continuar.', 'info');
    } catch {}
    // Guarda a rota de origem para voltar depois do login
    return <Navigate to="/auth" replace state={{ from: location }} />;
  }

  // Autenticado → renderiza o conteúdo protegido
  return children;
}

ProtectedRoute.propTypes = {
  authUser: PropTypes.object,          // usuário autenticado (ou null/undefined)
  loadingAuth: PropTypes.bool,         // flag de carregamento enquanto verifica auth
  showToast: PropTypes.func,           // função opcional para toasts
  children: PropTypes.node.isRequired, // conteúdo protegido
};

ProtectedRoute.defaultProps = {
  authUser: null,
  loadingAuth: false,
  showToast: undefined,
};

export default ProtectedRoute;
