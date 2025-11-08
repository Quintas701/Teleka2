// saborconecta_project/saborconecta_frontend/src/AuthPage.js

import React, { useState } from 'react';
import LoginForm from './LoginForm';
import RegisterForm from './RegisterForm';
import PropTypes from 'prop-types';

function AuthPage({ onLogin, onRegister, showToast }) {
    const [authMode, setAuthMode] = useState('login');

    const handleLoginSuccess = (user) => {
        onLogin(user);
    };

    const handlePersonalRegisterSuccess = async (userData) => {
        try {
            await onRegister(userData);
            setAuthMode('login');
        } catch (error) {
            throw error;
        }
    };

    const renderAuthForm = () => {
        switch (authMode) {
            case 'login':
                return <LoginForm onLoginSuccess={handleLoginSuccess} showToast={showToast} />;
            case 'personal_register':
                return <RegisterForm onRegisterSuccess={handlePersonalRegisterSuccess} showToast={showToast} />;
            default:
                return <LoginForm onLoginSuccess={handleLoginSuccess} showToast={showToast} />;
        }
    };

    return (
        <div className="auth-page-container">
            <div className="auth-form-wrapper">
                <h1 className="auth-logo">Teleka</h1>

                {renderAuthForm()}

                <div className="auth-switch-box">
                    {authMode === 'login' && (
                        <p>
                            Não tem uma conta?
                            <button
                                className="auth-switch-button"
                                onClick={() => setAuthMode('personal_register')}
                            >
                                Cadastre-se
                            </button>
                        </p>
                    )}
                    {authMode === 'personal_register' && (
                        <p>
                            Já tem uma conta?
                            <button
                                className="auth-switch-button"
                                onClick={() => setAuthMode('login')}
                            >
                                Entrar
                            </button>
                        </p>
                    )}
                </div>
                <div className="get-app-links">
                  <p>Baixe o aplicativo.</p>
                  <div className="app-buttons">
                      <a href="#" className="app-download-button">
                          <img src="./img/google-play-badge.png" alt="Google Play" />
                      </a>
                      <a href="#" className="app-download-button">
                          <img src="./img/app-store-badge.png" alt="App Store" />
                      </a>
                  </div>
              </div>
            </div>
        </div>
    );
}

AuthPage.propTypes = {
    onLogin: PropTypes.func.isRequired,
    onRegister: PropTypes.func.isRequired,
    showToast: PropTypes.func.isRequired,
};

export default AuthPage;