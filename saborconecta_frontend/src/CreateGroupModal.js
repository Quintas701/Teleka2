// saborconecta_project/saborconecta_frontend/src/CreateGroupModal.js

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { apiService } from './services/api';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faTimes, faUserPlus, faUsers, faGlobe, faLock } from '@fortawesome/free-solid-svg-icons';
import LoadingSpinner from './components/LoadingSpinner';
import ErrorMessage from './components/ErrorMessage';
import PropTypes from 'prop-types';
import { parseErrorMessage } from './utils/errorParser';

function CreateGroupModal({ currentUser, onClose, onCreateGroup, showToast }) {
    const [groupName, setGroupName] = useState('');
    const [groupDescription, setGroupDescription] = useState('');
    const [rules, setRules] = useState('');
    const [isPrivate, setIsPrivate] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');
    const [searchResults, setSearchResults] = useState([]);
    
    // --- INÍCIO DA CORREÇÃO ---
    // Inicializa o estado diretamente com o currentUser para evitar duplicação e useEffect.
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
    // --- FIM DA CORREÇÃO ---

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const searchTimeoutRef = useRef(null);

    // O useEffect que adicionava o currentUser foi removido daqui para evitar o bug de chave duplicada.

    const handleSearchUsers = useCallback(async (query) => {
        if (!query.trim()) {
            setSearchResults([]);
            return;
        }
        setLoading(true);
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
            setLoading(false);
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
                    showToast("Você não pode se remover do grupo como criador.", "info");
                    return prev;
                }
                return prev.filter(m => m.id !== member.id);
            } else {
                return [...prev, member];
            }
        });
        setSearchTerm('');
        setSearchResults([]);
    }, [currentUser, showToast]);

    const handleSubmit = useCallback(async (e) => {
        e.preventDefault();
        if (!groupName.trim()) {
            showToast("O nome do grupo é obrigatório.", "info");
            return;
        }
        if (selectedMembers.length < 1) {
            showToast("Um grupo de comunidade precisa de pelo menos um membro (o criador).", "info");
            return;
        }

        setLoading(true);
        setError(null);

        const groupData = {
            name: groupName.trim(),
            description: groupDescription.trim(),
            rules: rules.trim(),
            tipo_grupo: 'comunidade',
            is_private: isPrivate,
            members_ids: selectedMembers.map(m => m.id),
        };

        try {
            await onCreateGroup(groupData);
            onClose();
            showToast("Grupo de comunidade criado com sucesso!", "success");
        } catch (err) {
            console.error("Erro durante a criação do grupo:", err);
            const errorMessage = parseErrorMessage(err);
            setError(errorMessage);
            showToast(`Não foi possível criar o grupo: ${errorMessage}`, "error");
        } finally {
            setLoading(false);
        }
    }, [groupName, groupDescription, rules, isPrivate, selectedMembers, onCreateGroup, onClose, showToast]);

    return (
        <div className="modal-overlay">
            <div className="modal-content add-member-modal">
                <button onClick={onClose} className="close-modal-button" aria-label="Fechar"><FontAwesomeIcon icon={faTimes} /></button>
                <h3>Criar Novo Grupo de Comunidade</h3>
                <form onSubmit={handleSubmit}>
                    <div className="form-group">
                        <label htmlFor="groupName">Nome do Grupo *</label>
                        <input
                            type="text"
                            id="groupName"
                            value={groupName}
                            onChange={(e) => setGroupName(e.target.value)}
                            placeholder="Nome do Grupo"
                            disabled={loading}
                            required
                        />
                    </div>

                    <div className="form-group">
                        <label htmlFor="groupDescription">Descrição do Grupo</label>
                        <textarea
                            id="groupDescription"
                            value={groupDescription}
                            onChange={(e) => setGroupDescription(e.target.value)}
                            placeholder="Uma breve descrição sobre o grupo..."
                            disabled={loading}
                        />
                    </div>

                    <div className="form-group">
                        <label htmlFor="groupRules">Regras do Grupo</label>
                        <textarea
                            id="groupRules"
                            value={rules}
                            onChange={(e) => setRules(e.target.value)}
                            placeholder="Regras de conduta e participação do grupo..."
                            disabled={loading}
                            rows="5"
                        />
                    </div>

                    <div className="form-group checkbox-group">
                        <input
                            type="checkbox"
                            id="isPrivate"
                            checked={isPrivate}
                            onChange={(e) => setIsPrivate(e.target.checked)}
                            disabled={loading}
                        />
                        <label htmlFor="isPrivate">Grupo Privado (requer aprovação para entrar)</label>
                    </div>

                    <p className="form-text-info">Este será um grupo de comunidade com publicações e chat.</p>

                    <div className="form-group">
                        <label>Adicionar Membros (Opcional)</label>
                        <input
                            type="text"
                            placeholder="Pesquisar usuários para adicionar..."
                            value={searchTerm}
                            onChange={(e) => {
                                setSearchTerm(e.target.value);
                            }}
                            disabled={loading}
                        />
                        {loading && searchTerm.length > 0 ? (
                            <LoadingSpinner text="A pesquisar..." />
                        ) : error ? (
                            <ErrorMessage title="Erro de pesquisa" message={error} onRetry={() => handleSearchUsers(searchTerm)} />
                        ) : searchResults.length === 0 && searchTerm.length > 0 ? (
                            <p className="search-status">Nenhum usuário encontrado que não seja membro ou você mesmo.</p>
                        ) : (
                            <ul className="search-results-list">
                                {searchResults.map(user => (
                                    <li key={user.id} onClick={() => toggleMemberSelection(user)} role="button" tabIndex="0" aria-label={`Adicionar ${user.nome_completo || user.username}`}>
                                        <img src={user.avatar_url || `https://placehold.co/30x30/cccccc/FFFFFF?text=${user.username.charAt(0).toUpperCase()}`} alt={user.username} className="avatar-small" />
                                        {user.nome_completo || user.username}
                                        <button type="button" className="add-member-btn" aria-label={`Adicionar ${user.username} ao grupo`}><FontAwesomeIcon icon={faUserPlus} /></button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>

                    {selectedMembers.length > 0 && (
                        <div className="selected-members-preview">
                            <h4>Membros Selecionados ({selectedMembers.length})</h4>
                            <ul className="selected-members-list">
                                {selectedMembers.map(member => (
                                    <li key={member.id} className="selected-member-item">
                                        <img src={member.avatar_url || `https://placehold.co/30x30/cccccc/FFFFFF?text=${member.username.charAt(0).toUpperCase()}`} alt={member.username} className="avatar-small" />
                                        {member.nome_completo || member.username}
                                        <button type="button" onClick={() => toggleMemberSelection(member)} className="remove-selected-member-btn" aria-label={`Remover ${member.username}`}>
                                            <FontAwesomeIcon icon={faTimes} />
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}

                    <button type="submit" disabled={loading || !groupName.trim() || selectedMembers.length < 1} className="primary-button submit-group-form-button">
                        {loading ? 'Criando Grupo...' : 'Criar Grupo'}
                    </button>
                    {error && <p className="error-message">{error}</p>}
                </form>
                <button onClick={onClose} className="secondary-button cancel-group-form-button">Fechar</button>
            </div>
        </div>
    );
}

CreateGroupModal.propTypes = {
    currentUser: PropTypes.object.isRequired,
    onClose: PropTypes.func.isRequired,
    onCreateGroup: PropTypes.func.isRequired,
    showToast: PropTypes.func.isRequired,
};

export default CreateGroupModal;