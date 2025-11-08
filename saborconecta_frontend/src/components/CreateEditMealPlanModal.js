// saborconecta_project/saborconecta_frontend/src/components/CreateEditMealPlanModal.js

import React, { useState, useEffect, useCallback, useRef } from 'react';
import PropTypes from 'prop-types';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faTimes, faCalendarCheck, faMapMarkerAlt, faInfoCircle, faUsers, faGlobe, faLock, faLayerGroup, faPlus } from '@fortawesome/free-solid-svg-icons'; // Adicionado faUsers, faGlobe, faLock, faLayerGroup
import LoadingSpinner from './LoadingSpinner';
import ErrorMessage from './ErrorMessage';
import { apiService } from '../services/api';
import { parseErrorMessage } from '../utils/errorParser';

function CreateEditMealPlanModal({ currentUser, mealPlan, onClose, onSave, showToast }) {
    const [name, setName] = useState(mealPlan?.name || '');
    const [description, setDescription] = useState(mealPlan?.description || '');
    const [isPublic, setIsPublic] = useState(mealPlan?.is_public ?? true); // Padrão para true se não definido
    const [isCollaborative, setIsCollaborative] = useState(mealPlan?.is_collaborative ?? false);

    // Para associação a grupo
    const [groupSearchTerm, setGroupSearchTerm] = useState('');
    const [groupSearchResults, setGroupSearchResults] = useState([]);
    const [selectedGroup, setSelectedGroup] = useState(mealPlan?.group_info || null); // group_info para edição

    // Para colaboradores diretos (apenas se não for de grupo e for colaborativa)
    const [collaboratorSearchTerm, setCollaboratorSearchTerm] = useState('');
    const [collaboratorSearchResults, setCollaboratorSearchResults] = useState([]);
    const [selectedCollaborators, setSelectedCollaborators] = useState(mealPlan?.members || []); // mealPlan.members para edição
    const [loadingCollaboratorSearch, setLoadingCollaboratorSearch] = useState(false);

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);

    const groupSearchTimeoutRef = useRef(null);
    const collaboratorSearchTimeoutRef = useRef(null);

    // Efeito para preencher o formulário se estiver editando um plano existente
    useEffect(() => {
        if (mealPlan) {
            setName(mealPlan.name || '');
            setDescription(mealPlan.description || '');
            setIsPublic(mealPlan.is_public);
            setIsCollaborative(mealPlan.is_collaborative);
            setSelectedGroup(mealPlan.group_info || null);
            setSelectedCollaborators(mealPlan.members || []);
        }
    }, [mealPlan]);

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
                // Filtra para não incluir o usuário atual (criador) se já estiver na lista, ou membros do grupo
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

        const planData = {
            name,
            description,
            is_public: isPublic,
            is_collaborative: isCollaborative,
        };

        if (selectedGroup) {
            planData.group = selectedGroup.id;
        } else {
            planData.group = null; // Garante que o grupo é null se não selecionado
        }

        // Adiciona colaboradores apenas se o plano for colaborativo E não for associado a grupo
        if (isCollaborative && !selectedGroup) {
            planData.collaborators_ids = selectedCollaborators.map(col => col.id);
        } else {
            planData.collaborators_ids = []; // Garante que não envia colaboradores se não for o caso
        }
        
        try {
            await onSave(planData);
        } catch (err) {
            const errorMessage = parseErrorMessage(err);
            setError(errorMessage);
            showToast(`Erro ao salvar plano: ${errorMessage}`, "error");
            console.error("Erro ao salvar plano de refeição:", err);
        } finally {
            setLoading(false);
        }
    }, [name, description, isPublic, isCollaborative, selectedGroup, selectedCollaborators, onSave, showToast]);

    // Efeitos para busca de grupos e colaboradores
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

    // Determine o ícone de visibilidade para o plano
    const getVisibilityIcon = useCallback(() => {
        if (isPublic) return faGlobe;
        if (selectedGroup) return faUsers; // Plano de grupo privado
        return faLock; // Plano pessoal privado
    }, [isPublic, selectedGroup]);

    // Determina se o campo de busca de colaboradores deve ser mostrado
    const showCollaboratorSearch = isCollaborative && !selectedGroup;


    return (
        <div className="modal-overlay">
            <div className="create-edit-meal-plan-modal">
                <h3>{mealPlan ? 'Editar Plano de Refeição' : 'Criar Novo Plano de Refeição'}</h3>
                <button onClick={onClose} className="close-modal-button" aria-label="Fechar modal"><FontAwesomeIcon icon={faTimes} /></button>
                <form onSubmit={handleSubmit}>
                    <div className="form-group">
                        <label htmlFor="name">Nome do Plano</label>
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
                            id="isPublic"
                            checked={isPublic}
                            onChange={(e) => setIsPublic(e.target.checked)}
                            disabled={loading}
                        />
                        <label htmlFor="isPublic">Tornar Público</label>
                        <FontAwesomeIcon icon={getVisibilityIcon()} title={isPublic ? "Público: Visível para todos." : (selectedGroup ? "Grupo: Visível apenas para membros do grupo." : "Privado: Visível apenas para você e colaboradores.")} style={{ marginLeft: '10px', color: 'var(--color--gray)' }} />
                    </div>

                    <div className="form-group checkbox-group">
                        <input
                            type="checkbox"
                            id="isCollaborative"
                            checked={isCollaborative}
                            onChange={(e) => setIsCollaborative(e.target.checked)}
                            disabled={loading}
                        />
                        <label htmlFor="isCollaborative">É Colaborativo?</label>
                        <FontAwesomeIcon icon={faUsers} title="Colaborativo: Outros usuários podem adicionar receitas (se não for de grupo)." style={{ marginLeft: '10px', color: 'var(--color--gray)' }} />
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
                            disabled={loading || (selectedGroup && !groupSearchTerm)} // Desabilita se já selecionado e não está buscando outro
                        />
                        {groupSearchTerm && groupSearchResults.length > 0 && (
                            <ul className="search-results-list">
                                {groupSearchResults.map(group => (
                                    <li key={group.id} onClick={() => {
                                        setSelectedGroup(group);
                                        setGroupSearchTerm(group.name); // Exibe o nome do grupo selecionado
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
                                            setCollaboratorSearchTerm(''); // Limpa busca após selecionar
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


                    <button type="submit" disabled={loading || !name.trim()} className="primary-button submit-meal-plan-form-button">
                        {loading ? 'Salvando Plano...' : (mealPlan ? 'Atualizar Plano' : 'Criar Plano')}
                    </button>
                    {error && <p className="error-message">{error}</p>}
                </form>
                <button onClick={onClose} className="secondary-button cancel-meal-plan-form-button">Cancelar</button>
            </div>
        </div>
    );
}

CreateEditMealPlanModal.propTypes = {
    currentUser: PropTypes.object.isRequired,
    mealPlan: PropTypes.object, // Pode ser nulo para criação
    onClose: PropTypes.func.isRequired,
    onSave: PropTypes.func.isRequired,
    showToast: PropTypes.func.isRequired,
};

export default CreateEditMealPlanModal;