// saborconecta_project/saborconecta_frontend/src/CreateChatGroupModal.js

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { apiService } from './services/api';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faTimes, faUserPlus } from '@fortawesome/free-solid-svg-icons';
import LoadingSpinner from './components/LoadingSpinner';
import ErrorMessage from './components/ErrorMessage';
import PropTypes from 'prop-types';
import { parseErrorMessage } from './utils/errorParser';

function CreateChatGroupModal({ currentUser, onClose, onCreateGroup, showToast }) {
    const [groupName, setGroupName] = useState('');
    const [searchTerm, setSearchTerm] = useState('');
    const [searchResults, setSearchResults] = useState([]);
    const [loadingSearch, setLoadingSearch] = useState(false); // Estado de loading específico para a busca
    
    // Inicializa o estado de forma segura e limpa, já incluindo o usuário atual.
    const [selectedMembers, setSelectedMembers] = useState(() => {
        if (currentUser) {
            return [{
                id: currentUser.id,
                username: currentUser.username,
                nome_completo: currentUser.first_name ? `${currentUser.first_name} ${currentUser.last_name}`.trim() : currentUser.username,
                avatar_url: currentUser.avatar_url
            }];
        }
        return [];
    });
    
    const [loadingSubmit, setLoadingSubmit] = useState(false); // Estado de loading para a submissão do formulário
    const [error, setError] = useState(null);
    const searchTimeoutRef = useRef(null);

    const handleSearchUsers = useCallback(async (query) => {
        if (!query.trim()) {
            setSearchResults([]);
            return;
        }
        setLoadingSearch(true);
        setError(null);
        try {
            const response = await apiService.users.searchUsers(query);
            const users = response.results || [];

            setSearchResults(users.filter(u =>
                u.id !== currentUser.id &&
                !selectedMembers.some(member => member.id === u.id)
            ));
        } catch (err) {
            console.error("Search users error:", err);
            const errorMessage = parseErrorMessage(err);
            setError(`Erro ao buscar usuários: ${errorMessage}`);
            showToast("Erro ao buscar usuários.", "error");
        } finally {
            setLoadingSearch(false);
        }
    }, [currentUser, selectedMembers, showToast]);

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

    const toggleMemberSelection = useCallback((member) => {
        setSelectedMembers(prev => {
            const isSelected = prev.some(m => m.id === member.id);
            if (isSelected) {
                if (member.id === currentUser.id) {
                    showToast("Você não pode se remover do chat como criador.", "info");
                    return prev;
                }
                return prev.filter(m => m.id !== member.id);
            } else {
                return [...prev, member];
            }
        });
    }, [currentUser, showToast]);

    const handleSubmit = useCallback(async (e) => {
        e.preventDefault();
        if (!groupName.trim()) {
            showToast("O nome do chat é obrigatório.", "info");
            return;
        }
        if (selectedMembers.length < 2) {
            showToast("Um chat em grupo precisa de pelo menos dois participantes (incluindo você).", "info");
            return;
        }

        setLoadingSubmit(true);
        setError(null);

        const chatData = {
            name: groupName.trim(),
            is_group: true,
            participants_ids: selectedMembers.map(m => m.id),
        };

        try {
            await onCreateGroup(chatData);
            // O componente pai (MessagingPage) agora é responsável por fechar o modal e mostrar o toast de sucesso.
        } catch (err) {
            const errorMessage = parseErrorMessage(err);
            setError(errorMessage);
            // O componente pai também já mostra o toast de erro.
        } finally {
            setLoadingSubmit(false);
        }
    }, [groupName, selectedMembers, onCreateGroup, showToast]);


    return (
        <div className="modal-overlay">
            <div className="modal-content add-member-modal">
                <button onClick={onClose} className="close-modal-button" aria-label="Fechar"><FontAwesomeIcon icon={faTimes} /></button>
                <h3>Criar Novo Chat em Grupo</h3>
                <form onSubmit={handleSubmit}>
                    <div className="form-group">
                        <label htmlFor="groupName">Nome do Chat *</label>
                        <input
                            type="text"
                            id="groupName"
                            value={groupName}
                            onChange={(e) => setGroupName(e.target.value)}
                            placeholder="Nome do Chat"
                            disabled={loadingSubmit}
                            required
                        />
                    </div>

                    <div className="form-group">
                        <label htmlFor="searchMembers">Adicionar Membros</label>
                        <input
                            type="text"
                            id="searchMembers"
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            placeholder="Pesquisar usuários para adicionar..."
                            disabled={loadingSubmit}
                        />
                    </div>

                    {loadingSearch ? (
                        <LoadingSpinner text="A pesquisar usuários..." />
                    ) : error ? (
                        <ErrorMessage title="Erro de pesquisa" message={error} onRetry={() => handleSearchUsers(searchTerm)} />
                    ) : searchResults.length === 0 && searchTerm.length > 0 ? (
                        <p className="search-status">Nenhum usuário encontrado.</p>
                    ) : (
                        <ul className="search-results-list">
                            {searchResults.map(user => (
                                <li key={user.id} onClick={() => toggleMemberSelection(user)} role="button" tabIndex="0" aria-label={`Adicionar ${user.nome_completo || user.username}`}>
                                    <img src={user.avatar_url || `https://placehold.co/30x30/cccccc/FFFFFF?text=${user.username.charAt(0).toUpperCase()}`} alt={user.username} className="avatar-small" />
                                    <span className="user-name">{user.nome_completo || user.username}</span>
                                    <button type="button" className="add-member-btn" onClick={() => toggleMemberSelection(user)} aria-label={`Adicionar ${user.username} ao chat`}>
                                        <FontAwesomeIcon icon={faUserPlus} />
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}

                    {selectedMembers.length > 0 && (
                        <div className="selected-members-preview">
                            <h4>Membros Selecionados ({selectedMembers.length})</h4>
                            <ul className="selected-members-list">
                                {selectedMembers.map(member => (
                                    <li key={member.id}>
                                        <img src={member.avatar_url || `https://placehold.co/25x25/cccccc/FFFFFF?text=${member.username.charAt(0).toUpperCase()}`} alt={member.username} className="avatar-small" />
                                        {member.nome_completo || member.username}
                                        <button type="button" onClick={() => toggleMemberSelection(member)} className="remove-selected-member-btn" aria-label={`Remover ${member.username}`}>
                                            <FontAwesomeIcon icon={faTimes} />
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}

                    <button type="submit" disabled={loadingSubmit || !groupName.trim() || selectedMembers.length < 2} className="primary-button submit-group-form-button">
                        {loadingSubmit ? 'Criando Chat...' : 'Criar Chat'}
                    </button>
                    {error && <p className="error-message">{error}</p>}
                </form>
                <button onClick={onClose} className="secondary-button cancel-group-form-button">Fechar</button>
            </div>
        </div>
    );
}

CreateChatGroupModal.propTypes = {
    currentUser: PropTypes.object.isRequired,
    onClose: PropTypes.func.isRequired,
    onCreateGroup: PropTypes.func.isRequired,
    showToast: PropTypes.func.isRequired,
};

export default CreateChatGroupModal;