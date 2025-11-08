// saborconecta_project/saborconecta_frontend/src/UserListPage.js

import React, { useState, useEffect, useCallback } from 'react';
import { apiService } from './services/api';
import LoadingSpinner from './components/LoadingSpinner';
import ErrorMessage from './components/ErrorMessage';
import EmptyState from './components/EmptyState';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faUser, faUserPlus } from '@fortawesome/free-solid-svg-icons';
import PropTypes from 'prop-types';
import { parseErrorMessage } from './utils/errorParser';
import { useInteraction } from './context/InteractionContext'; // CORRIGIDO

function UserListPage({ currentUser }) {
    const { onNavigateToProfile, onFollowToggle, showToast } = useInteraction();

    const [users, setUsers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [searchTerm, setSearchTerm] = useState('');

    const fetchUsers = useCallback(async (query = '') => {
        setLoading(true);
        setError(null);
        try {
            const data = await apiService.users.searchUsers(query);
            const fetchedUsers = Array.isArray(data.results) ? data.results : [];
            setUsers(fetchedUsers);
        } catch (err) {
            console.error("Erro ao carregar lista de usuários:", err);
            const errorMessage = parseErrorMessage(err);
            setError(`Não foi possível carregar a lista de usuários: ${errorMessage}`);
            showToast(`Não foi possível carregar a lista de usuários: ${errorMessage}`, "error");
        } finally {
            setLoading(false);
        }
    }, [showToast]);

    useEffect(() => {
        fetchUsers(searchTerm);
    }, [searchTerm, fetchUsers]);


    if (!currentUser) {
        return (
            <div className="main-middle">
                <EmptyState
                    icon={faUser}
                    title="Acesso Restrito"
                    message="Faça login para ver a lista de usuários."
                />
            </div>
        );
    }

    return (
        <div className="main-container-single-column">
            <div className="user-list-page-container">
                <h2>Pessoas no Teleka</h2>
                <div className="search-input-container">
                    <input
                        type="text"
                        placeholder="Pesquisar usuários..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="search-input-full-width"
                    />
                </div>

                {loading ? (
                    <LoadingSpinner text="Carregando usuários..." />
                ) : error ? (
                    <ErrorMessage title="Erro ao carregar usuários" message={error} onRetry={() => fetchUsers(searchTerm)} />
                ) : users.length === 0 && searchTerm.length === 0 ? (
                    <EmptyState
                        icon={faUser}
                        title="Nenhum usuário encontrado"
                        message="Não há usuários registrados ou que correspondam à sua pesquisa."
                    />
                ) : (
                    <div className="user-list-grid">
                        {users.map(userItem => {
                            const isMyProfile = currentUser?.id === userItem.id;
                            const isFollowing = userItem.is_following;

                            return (
                                <div key={userItem.id} className="user-card">
                                    <img
                                        src={userItem.avatar_url || `https://placehold.co/90x90/cccccc/FFFFFF?text=${userItem.username.charAt(0).toUpperCase()}`}
                                        alt={userItem.username}
                                        className="user-avatar-large"
                                        onClick={() => onNavigateToProfile(userItem.id)}
                                    />
                                    <div className="user-info-display">
                                        <span
                                            className="user-display-name"
                                            onClick={() => onNavigateToProfile(userItem.id)}
                                        >
                                            {userItem.nome_completo || userItem.username}
                                        </span>
                                        {userItem.nome_completo && <span className="user-fullname">@{userItem.username}</span>}
                                    </div>
                                    {!isMyProfile && currentUser && (
                                        <button
                                            className={`follow-button ${isFollowing ? 'following' : 'follow'}`}
                                            onClick={() => onFollowToggle(userItem.id, isFollowing)}
                                            aria-label={isFollowing ? `Deixar de seguir ${userItem.username}` : `Seguir ${userItem.username}`}
                                        >
                                            <FontAwesomeIcon icon={faUserPlus} /> {isFollowing ? 'Seguindo' : 'Seguir'}
                                        </button>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}

UserListPage.propTypes = {
    currentUser: PropTypes.object,
};

export default UserListPage;
