// saborconecta_project/saborconecta_frontend/src/LoginForm.js

import React, { useState } from 'react';
import { parseErrorMessage } from './utils/errorParser';
import PropTypes from 'prop-types';

function LoginForm({ onLoginSuccess, showToast }) {
    const [loginIdentifier, setLoginIdentifier] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState(null);
    const [loading, setLoading] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError(null);
        setLoading(true);
        try {
            await onLoginSuccess({ login_identifier: loginIdentifier, password });
        } catch (err) {
            const errorMessage = parseErrorMessage(err);
            setError(errorMessage);
            showToast(errorMessage, 'error');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="auth-form-container">
            <form onSubmit={handleSubmit} noValidate>
                <div>
                    <input
                        type="text"
                        id="login-identifier"
                        value={loginIdentifier}
                        onChange={(e) => setLoginIdentifier(e.target.value)}
                        placeholder="Nome de utilizador ou email"
                        autoFocus
                        autoComplete="username"
                        required
                    />
                </div>
                <div>
                    <input
                        type="password"
                        id="login-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Senha"
                        autoComplete="current-password"
                        required
                    />
                </div>
                <button type="submit" disabled={loading} className="primary-auth-button">
                    {loading ? 'A entrar...' : 'Entrar'}
                </button>
                {error && <p className="error-message">{error}</p>}
            </form>
        </div>
    );
}

LoginForm.propTypes = {
    onLoginSuccess: PropTypes.func.isRequired,
    showToast: PropTypes.func.isRequired,
};

export default LoginForm;