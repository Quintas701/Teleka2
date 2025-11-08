// saborconecta_project/saborconecta_frontend/src/components/CreateEditShoppingListModal.js

import React, { useState, useEffect, useCallback, useRef } from 'react';
import PropTypes from 'prop-types';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faTimes, faSearch, faUsers, faLayerGroup, faPlus } from '@fortawesome/free-solid-svg-icons'; 

import LoadingSpinner from './LoadingSpinner';
import ErrorMessage from './ErrorMessage';
import { apiService } from '../services/api';
import { parseErrorMessage } from '../utils/errorParser';

function CreateEditShoppingListModal({ currentUser, shoppingList, onClose, onSave, showToast }) {
    const [name, setName] = useState(shoppingList?.name || '');
    const [description, setDescription] = useState(shoppingList?.description || '');
    const [isCollaborative, setIsCollaborative] = useState(shoppingList?.is_collaborative ?? false);
    
    // Para associação a grupo
    const [groupSearchTerm, setGroupSearchTerm] = useState('');
    const [groupSearchResults, setGroupSearchResults] = useState([]);
    const [selectedGroup, setSelectedGroup] = useState(shoppingList?.group_info || null); 

    // Para colaboradores diretos (apenas se não for de grupo e for colaborativa)
    const [collaboratorSearchTerm, setCollaboratorSearchTerm] = useState('');
    const [collaboratorSearchResults, setCollaboratorSearchResults] = useState([]);
    const [selectedCollaborators, setSelectedCollaborators] = useState(shoppingList?.members || []); 
    const [loadingCollaboratorSearch, setLoadingCollaboratorSearch] = useState(false);

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);

    const groupSearchTimeoutRef = useRef(null);
    const collaboratorSearchTimeoutRef = useRef(null);

    useEffect(() => {
        if (shoppingList) {
            setName(shoppingList.name || '');
            setDescription(shoppingList.description || '');
            setIsCollaborative(shoppingList.is_collaborative);
            setSelectedGroup(shoppingList.group_info || null);
            setSelectedCollaborators(shoppingList.members || []);
        }
    }, [shoppingList]);

    const handleGroupSearch = useCallback(async (query) => {
        if (!query.trim()) {
            setGroupSearchResults([]);
            return;
        }
        clearTimeout(groupSearchTimeoutRef.current);
        groupSearchTimeoutRef.current = setTimeout(async () => {
            try {
                const data = await apiService.search.searchContent(query, 'grupo', 'tipo_grupo=comunidade');
                setGroupSearchResults(data.results || []);
            } catch (err) {
                console.error("Erro ao buscar grupos:", err);
                setGroupSearchResults([]);
            }
        }, 300);
    }, []);

    const handleCollaboratorSearch = useCallback(async (query) => {
        if (!query.trim()) {
            setCollaboratorSearchResults([]);
            return;
        }
        setLoadingCollaboratorSearch(true);
        clearTimeout(collaboratorSearchTimeoutRef.current);
        collaboratorSearchTimeoutRef.current = setTimeout(async () => {
            try {
                const data = await apiService.search.searchContent(query, 'user');
                const filteredResults = (data.results || []).filter(user => 
                    user.id !== currentUser.id && !selectedCollaborators.some(col => col.id === user.id)
                );
                setCollaboratorSearchResults(filteredResults);
            } catch (err) {
                console.error("Erro ao buscar colaboradores:", err);
                setCollaboratorSearchResults([]);
            } finally {
                setLoadingCollaboratorSearch(false);
            }
        }, 300);
    }, [currentUser, selectedCollaborators]);

    const toggleCollaboratorSelection = useCallback((user) => {
        setSelectedCollaborators(prev => {
            if (prev.some(col => col.id === user.id)) {
                return prev.filter(col => col.id !== user.id);
            } else {
                return [...prev, user];
            }
        });
    }, []);

    const handleSubmit = useCallback(async (e) => {
        e.preventDefault();
        setLoading(true);
        setError(null);

        const listData = {
            name,
            description,
            is_collaborative: isCollaborative,
        };

        if (selectedGroup) {
            listData.group = selectedGroup.id;
        } else {
            listData.group = null; 
        }

        if (isCollaborative && !selectedGroup) {
            listData.collaborators_ids = selectedCollaborators.map(col => col.id);
        } else {
            listData.collaborators_ids = []; 
        }
        
        try {
            await onSave(listData);
        } catch (err) {
            const errorMessage = parseErrorMessage(err);
            setError(errorMessage);
            showToast(`Erro ao salvar lista de compras: ${errorMessage}`, "error");
            console.error("Erro ao salvar lista de compras:", err);
        } finally {
            setLoading(false);
        }
    }, [name, description, isCollaborative, selectedGroup, selectedCollaborators, onSave, showToast]);

    useEffect(() => {
        if (!groupSearchTerm.trim()) {
            setGroupSearchResults([]);
            return;
        }
        const handler = setTimeout(() => {
            handleGroupSearch(groupSearchTerm);
        }, 500);
        return () => clearTimeout(handler);
    }, [groupSearchTerm, handleGroupSearch]);

    useEffect(() => {
        if (!collaboratorSearchTerm.trim()) {
            setCollaboratorSearchResults([]);
            return;
        }
        const handler = setTimeout(() => {
            handleCollaboratorSearch(collaboratorSearchTerm);
        }, 500);
        return () => clearTimeout(handler);
    }, [collaboratorSearchTerm, handleCollaboratorSearch]);

    // Determine se o campo de busca de colaboradores deve ser mostrado
    const showCollaboratorSearch = isCollaborative && !selectedGroup;


    return (
        <div className="modal-overlay">
            <div className="create-edit-shopping-list-modal">
                <h3>{shoppingList ? 'Editar Lista de Compras' : 'Criar Nova Lista de Compras'}</h3>
                <button onClick={onClose} className="close-modal-button" aria-label="Fechar modal"><FontAwesomeIcon icon={faTimes} /></button>
                <form onSubmit={handleSubmit}>
                    <div className="form-group">
                        <label htmlFor="name">Nome da Lista</label>
                        <input
                            type="text"
                            id="name"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            required
                            disabled={loading}
                        />
                    </div>
                    <div className="form-group">
                        <label htmlFor="description">Descrição (Opcional)</label>
                        <textarea
                            id="description"
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                            disabled={loading}
                            rows="3"
                        ></textarea>
                    </div>

                    <div className="form-group checkbox-group">
                        <input
                            type="checkbox"
                            id="isCollaborative"
                            checked={isCollaborative}
                            onChange={(e) => setIsCollaborative(e.target.checked)}
                            disabled={loading}
                        />
                        <label htmlFor="isCollaborative">É Colaborativa?</label>
                        <FontAwesomeIcon icon={faUsers} title="Colaborativo: Outros usuários podem adicionar/remover itens (se não for de grupo)." style={{ marginLeft: '10px', color: 'var(--color--gray)' }} />
                    </div>

                    {/* Associação a Grupo */}
                    <div className="form-group">
                        <label htmlFor="groupSearch">Associar a um Grupo (Opcional)</label>
                        <input
                            type="text"
                            id="groupSearch"
                            value={selectedGroup ? selectedGroup.name : groupSearchTerm}
                            onChange={(e) => setGroupSearchTerm(e.target.value)}
                            placeholder="Pesquisar grupos..."
                            disabled={loading || (selectedGroup && !groupSearchTerm)} 
                        />
                        {groupSearchTerm && groupSearchResults.length > 0 && (
                            <ul className="search-results-list">
                                {groupSearchResults.map(group => (
                                    <li key={group.id} onClick={() => {
                                        setSelectedGroup(group);
                                        setGroupSearchTerm(group.name); 
                                        setGroupSearchResults([]);
                                    }}>
                                        <img src={group.photo_url || `https://placehold.co/30x30/cccccc/FFFFFF?text=${group.name.charAt(0).toUpperCase()}`} alt={group.name} className="avatar-small" />
                                        <span className="group-name">{group.name}</span>
                                        <FontAwesomeIcon icon={group.is_private ? faLock : faGlobe} />
                                    </li>
                                ))}
                            </ul>
                        )}
                        {selectedGroup && (
                            <div className="selected-group-info">
                                <p>Grupo selecionado: <strong>{selectedGroup.name}</strong> 
                                    <button type="button" onClick={() => { setSelectedGroup(null); setGroupSearchTerm(''); }} className="remove-selected-button">
                                        <FontAwesomeIcon icon={faTimes} /> Remover
                                    </button>
                                </p>
                            </div>
                        )}
                    </div>
                    
                    {/* Seleção de Colaboradores (apenas se for colaborativo E NÃO for associado a grupo) */}
                    {showCollaboratorSearch && (
                        <div className="form-group">
                            <label htmlFor="collaboratorSearch">Adicionar Colaboradores (Opcional)</label>
                            <input
                                type="text"
                                id="collaboratorSearch"
                                value={collaboratorSearchTerm}
                                onChange={(e) => setCollaboratorSearchTerm(e.target.value)}
                                placeholder="Pesquisar usuários para adicionar como colaboradores..."
                                disabled={loading}
                            />
                            {loadingCollaboratorSearch && <LoadingSpinner text="Buscando usuários..." small />}
                            {collaboratorSearchTerm && collaboratorSearchResults.length > 0 && (
                                <ul className="search-results-list">
                                    {collaboratorSearchResults.map(user => (
                                        <li key={user.id} onClick={() => {
                                            toggleCollaboratorSelection(user);
                                            setCollaboratorSearchTerm(''); 
                                            setCollaboratorSearchResults([]);
                                        }}>
                                            <img src={user.avatar_url || `https://placehold.co/30x30/cccccc/FFFFFF?text=${user.username.charAt(0).toUpperCase()}`} alt={user.username} className="avatar-small" />
                                            <span className="user-name">{user.nome_completo || user.username}</span>
                                            {selectedCollaborators.some(col => col.id === user.id) ? (
                                                <FontAwesomeIcon icon={faCheckCircle} style={{ color: 'var(--color--success)' }} />
                                            ) : (
                                                <FontAwesomeIcon icon={faPlus} style={{ color: 'var(--color--gray)' }} />
                                            )}
                                        </li>
                                    ))}
                                </ul>
                            )}
                            {selectedCollaborators.length > 0 && (
                                <div className="selected-collaborators-preview">
                                    <h4>Colaboradores Selecionados:</h4>
                                    <ul className="selected-members-list">
                                        {selectedCollaborators.map(member => (
                                            <li key={member.id}>
                                                <img src={member.avatar_url || `https://placehold.co/25x25/cccccc/FFFFFF?text=${member.username.charAt(0).toUpperCase()}`} alt={member.username} className="avatar-small" />
                                                {member.nome_completo || member.username}
                                                <button type="button" onClick={() => toggleCollaboratorSelection(member)} className="remove-selected-member-btn">
                                                    <FontAwesomeIcon icon={faTimes} />
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            )}
                        </div>
                    )}


                    <button type="submit" disabled={loading || !name.trim()} className="primary-button submit-shopping-list-form-button">
                        {loading ? 'Salvando Lista...' : (shoppingList ? 'Atualizar Lista' : 'Criar Lista')}
                    </button>
                    {error && <p className="error-message">{error}</p>}
                </form>
                <button onClick={onClose} className="secondary-button cancel-shopping-list-form-button">Cancelar</button>
            </div>
        </div>
    );
}

CreateEditShoppingListModal.propTypes = {
    currentUser: PropTypes.object.isRequired,
    shoppingList: PropTypes.object, // Pode ser nulo para criação
    onClose: PropTypes.func.isRequired,
    onSave: PropTypes.func.isRequired,
    showToast: PropTypes.func.isRequired,
};

export default CreateEditShoppingListModal;