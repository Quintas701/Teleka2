// saborconecta_frontend/src/hooks/useAuth.js

import React, { useState, useEffect, useCallback, createContext, useContext, useMemo } from 'react';
import { apiService } from '../services/api';
import { websocketService } from '../services/websocketService';
import { parseErrorMessage } from '../utils/errorParser';

const TOKEN_KEY = 'authToken';
const AuthContext = createContext(undefined);

export const useAuth = () => {
    const context = useContext(AuthContext);
    if (context === undefined) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
};

export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(undefined);
    const [loadingAuth, setLoadingAuth] = useState(true);

    const handleLogout = useCallback(() => {
        console.log("DEBUG useAuth: Performing logout.");
        localStorage.removeItem(TOKEN_KEY);
        apiService.setAuthToken(null);
        websocketService.disconnect();
        setUser(null);
    }, []);

    const setStableUser = useCallback((newUserData) => {
        setUser(prevUser => {
            if (JSON.stringify(prevUser) === JSON.stringify(newUserData)) {
                return prevUser;
            }
            return newUserData;
        });
    }, []);

    const initializeAuth = useCallback(async () => {
        setLoadingAuth(true);
        const token = localStorage.getItem(TOKEN_KEY);

        if (token) {
            apiService.setAuthToken(token);
            try {
                const userData = await apiService.auth.getCurrentUser();
                setStableUser({ ...userData, token, is_authenticated: true });
                // websocketService.connect();  // conexão global removida
            } catch (e) {
                console.error("DEBUG useAuth: Token inválido ou expirado.", e);
                handleLogout();
            }
        } else {
            setStableUser(null);
        }
        setLoadingAuth(false);
    }, [handleLogout, setStableUser]);

    const login = useCallback(async (credentials) => {
        try {
            const { token, user: userDataResponse } = await apiService.auth.login(credentials);
            localStorage.setItem(TOKEN_KEY, token);
            apiService.setAuthToken(token);
            setStableUser({ ...userDataResponse, token, is_authenticated: true });
            return userDataResponse;
        } catch (error) {
            throw new Error(parseErrorMessage(error) || 'Falha no login.');
        }
    }, [setStableUser]);

    const register = useCallback(async (userData) => {
        try {
            await apiService.auth.register(userData);
        } catch (error) {
            throw new Error(parseErrorMessage(error) || 'Falha no registro.');
        }
    }, []);

    const updateUserProfile = useCallback(async () => {
        try {
            const updatedUserData = await apiService.auth.getCurrentUser();
            const token = localStorage.getItem(TOKEN_KEY);
            setStableUser({ ...updatedUserData, token, is_authenticated: true });
            return updatedUserData;
        } catch (error) {
            console.error("Falha ao atualizar o perfil do utilizador:", error);
            handleLogout();
        }
    }, [setStableUser, handleLogout]);

    // ⚡ Aqui garantimos que a autenticação roda ao iniciar
    useEffect(() => {
        initializeAuth();
    }, [initializeAuth]);

    const authContextValue = useMemo(() => ({
        user,
        loadingAuth,
        login,
        register,
        logout: handleLogout,
        updateUserProfile,
    }), [user, loadingAuth, login, register, handleLogout, updateUserProfile]);

    return (
        <AuthContext.Provider value={authContextValue}>
            {children}
        </AuthContext.Provider>
    );
};
