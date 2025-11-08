// saborconecta_project/saborconecta_frontend/src/AddGroupMemberModal.js

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { apiService } from './services/api';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faTimes, faUserPlus } from '@fortawesome/free-solid-svg-icons';
import LoadingSpinner from './components/LoadingSpinner';
import ErrorMessage from './components/ErrorMessage';
import EmptyState from './components/EmptyState';
import PropTypes from 'prop-types';
import { parseErrorMessage } from './utils/errorParser';
import { useInteraction } from './App'; // Caminho corrigido

function AddGroupMemberModal({ currentUser, groupId, onClose, onAddMember, showToast }) {
    const [searchTerm, setSearchTerm] = useState('');
    const [searchResults, setSearchResults] = useState([]);
    const [loadingSearch, setLoadingSearch] = useState(false);
    const [error, setError] = useState(null);
    const [currentGroupMembers, setCurrentGroupMembers] = useState([]);

    const searchTimeoutRef = useRef(null);

    const fetchGroupMembers = useCallback(async () => {
        if (!groupId) return;
        try {
            const groupDetails = await apiService.groups.fetchDetail(groupId); // CORRIGIDO: Usando fetchDetail
            setCurrentGroupMembers(groupDetails.group_members.map(m => m.user.id));
        } catch (err) {
            console.error("Erro ao carregar membros do grupo:", err);
            setError("Não foi possível carregar membros do grupo.");
            showToast("Não foi possível carregar membros do grupo.", "error");
        }
    }, [groupId, showToast]);

    useEffect(() => {
        fetchGroupMembers();
    }, [fetchGroupMembers]);

    const handleSearchUsers = useCallback(async (query) => {
        if (!query.trim()) {
            setSearchResults([]);
            setLoadingSearch(false);
            return;
        }
        setLoadingSearch(true);
        setError(null);
        try {
            const users = await apiService.users.searchUsers(query); // CORRIGIDO: Usando apiService.users.searchUsers
            setSearchResults(users.results.filter(u => // 'results' porque searchUsers retorna paginado
                u.id !== currentUser.id &&
                !currentGroupMembers.includes(u.id)
            ));
        } catch (err) {
            console.error("Search users error:", err);
            setError("Erro ao buscar usuários.");
            showToast("Erro ao buscar usuários para adicionar.", "error");
        } finally {
            setLoadingSearch(false);
        }
    }, [currentUser, currentGroupMembers, showToast]);

    useEffect(() => {
        if (searchTimeoutRef.current) {
            clearTimeout(searchTimeoutRef.current);
        }
        searchTimeoutRef.current = setTimeout(() => {
            handleSearchUsers(searchTerm);
        }, 300);
        return () => {
            if (searchTimeoutRef.current) {
                clearTimeout(searchTimeoutRef.current);
            }
        };
    }, [searchTerm, handleSearchUsers]);

    const handleAddUser = async (memberId) => {
        await onAddMember(groupId, memberId);
        fetchGroupMembers();
        setSearchTerm('');
        setSearchResults([]);
    };

    return (
        <div className="modal-overlay">
            <div className="modal-content add-member-modal">
                <button onClick={onClose} className="close-modal-button" aria-label="Fechar"><FontAwesomeIcon icon={faTimes} /></button>
                <h3>Adicionar Membros ao Grupo</h3>
                <div className="form-group">
                    <input
                        type="text"
                        placeholder="Pesquisar usuários para adicionar..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        aria-label="Campo de pesquisa de usuários"
                    />
                    {loadingSearch ? (
                        <LoadingSpinner text="A pesquisar..." />
                    ) : error ? (
                        <ErrorMessage title="Erro de pesquisa" message={error} onRetry={() => handleSearchUsers(searchTerm)} />
                    ) : searchResults.length === 0 && searchTerm.length > 0 ? (
                        <p className="search-status">Nenhum usuário encontrado que não seja membro ou você mesmo.</p>
                    ) : (
                        <ul className="search-results-list">
                            {searchResults.map(user => (
                                <li key={user.id} onClick={() => handleAddUser(user.id)} role="button" tabIndex="0" aria-label={`Adicionar ${user.nome_completo || user.username}`}>
                                    <img src={user.avatar_url || `https://placehold.co/30x30/cccccc/FFFFFF?text=${user.username.charAt(0).toUpperCase()}`} alt={user.username} className="avatar-small" />
                                    <span className="user-name">{user.nome_completo || user.username}</span>
                                    <button type="button" className="add-member-btn" onClick={() => handleAddUser(user.id)} aria-label={`Adicionar ${user.username} ao grupo`}><FontAwesomeIcon icon={faUserPlus} /></button>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
                <button onClick={onClose} className="secondary-button">Fechar</button>
            </div>
        </div>
    );
}

AddGroupMemberModal.propTypes = {
    currentUser: PropTypes.object.isRequired,
    groupId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
    onClose: PropTypes.func.isRequired,
    onAddMember: PropTypes.func.isRequired,
    showToast: PropTypes.func.isRequired,
};

export default AddGroupMemberModal;