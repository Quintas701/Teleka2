
// Para: src/pages/ShoppingListsPage.js
import React, { useState, useEffect, useCallback } from 'react';
import { apiService } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import LoadingSpinner from '../components/LoadingSpinner';
import ErrorMessage from '../components/ErrorMessage';
import EmptyState from '../components/EmptyState';
import CreateEditShoppingListModal from '../components/CreateEditShoppingListModal';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faPlus, faShoppingCart, faUsers, faGlobe, faLock, faEdit, faTrashAlt, faUtensils, faListAlt, faUser, faLayerGroup } from '@fortawesome/free-solid-svg-icons';
import PropTypes from 'prop-types';
import { parseErrorMessage } from '../utils/errorParser';
import { useInteraction } from '../context/InteractionContext';
function ShoppingListsPage({ currentUser }) {
    const { user: authUser } = useAuth();
    const { showToast, onNavigateToGroup, onNavigateToProfile, onNavigateToShoppingList } = useInteraction(); // onNavigateToProfile, onNavigateToGroup, onNavigateToShoppingList para links de listas

    const [shoppingLists, setShoppingLists] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [showCreateEditModal, setShowCreateEditModal] = useState(false);
    const [editingShoppingList, setEditingShoppingList] = useState(null); // Para edição

    const fetchShoppingLists = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const data = await apiService.shoppingLists.fetchList();
            setShoppingLists(data.results || []);
        } catch (err) {
            const errorMessage = parseErrorMessage(err);
            setError(`Não foi possível carregar as listas de compras: ${errorMessage}`);
            console.error("Erro ao carregar listas de compras:", err);
            showToast("Não foi possível carregar as listas de compras.", "error");
        } finally {
            setLoading(false);
        }
    }, [showToast]);

    const handleCreateUpdateShoppingList = useCallback(async (listData) => {
        setLoading(true);
        setError(null);
        try {
            if (editingShoppingList) {
                await apiService.shoppingLists.update(editingShoppingList.id, listData);
                showToast("Lista de compras atualizada com sucesso!", "success");
            } else {
                await apiService.shoppingLists.create(listData);
                showToast("Lista de compras criada com sucesso!", "success");
            }
            setShowCreateEditModal(false);
            setEditingShoppingList(null);
            fetchShoppingLists(); // Recarrega a lista
        } catch (err) {
            const errorMessage = parseErrorMessage(err);
            setError(errorMessage);
            showToast(`Erro ao salvar lista de compras: ${errorMessage}`, "error");
            console.error("Erro ao salvar lista de compras:", err);
        } finally {
            setLoading(false);
        }
    }, [editingShoppingList, fetchShoppingLists, showToast]);

    const handleDeleteShoppingList = useCallback(async (listId) => {
        if (!window.confirm("Tem certeza que deseja excluir esta lista de compras?")) {
            return;
        }
        setLoading(true);
        setError(null);
        try {
            await apiService.shoppingLists.delete(listId);
            showToast("Lista de compras excluída com sucesso!", "success");
            fetchShoppingLists(); // Recarrega a lista
        } catch (err) {
            const errorMessage = parseErrorMessage(err);
            setError(errorMessage);
            showToast(`Erro ao excluir lista de compras: ${errorMessage}`, "error");
            console.error("Erro ao excluir lista de compras:", err);
        } finally {
            setLoading(false);
        }
    }, [fetchShoppingLists, showToast]);

    useEffect(() => {
        if (currentUser) {
            fetchShoppingLists();
        }
    }, [currentUser, fetchShoppingLists]);

    // Função auxiliar para obter o ícone de visibilidade da lista
    const getVisibilityIcon = useCallback((isPublic, isGroup) => { // isPublic não existe em ShoppingList
        // ShoppingList só tem is_collaborative e group. Não tem is_public.
        // Se for de grupo, não é "privada" no sentido de "só você", mas sim "restrita ao grupo".
        if (isGroup) return faUsers; // Se associada a grupo
        if (isPublic === false) return faLock; // Se marcada como "não pública" (para consistência, embora o campo não exista no modelo)
        return faGlobe; // Padrão se não for de grupo
    }, []);

    // Função auxiliar para obter informações do proprietário/grupo para exibição
    const getListOwnerInfo = (list) => {
        if (list.creator) {
            return (
                <span onClick={() => onNavigateToProfile(list.creator.id)} style={{ cursor: 'pointer', textDecoration: 'underline' }}>
                    <FontAwesomeIcon icon={faUser} /> Por: {list.creator.nome_completo || list.creator.username}
                </span>
            );
        }
        if (list.group_info) {
            return (
                <span onClick={() => onNavigateToGroup(list.group_info.id)} style={{ cursor: 'pointer', textDecoration: 'underline' }}>
                    <FontAwesomeIcon icon={faLayerGroup} /> Grupo: {list.group_info.name}
                </span>
            );
        }
        return null;
    };


    if (!currentUser) {
        return (
            <div className="main-middle">
                <EmptyState
                    icon={faShoppingCart}
                    title="Acesso Restrito"
                    message="Faça login para visualizar e gerenciar suas listas de compras."
                />
            </div>
        );
    }

    return (
        <div className="main-container-single-column">
            <div className="shopping-lists-page-container">
                <div className="shopping-lists-header">
                    <h2>Minhas Listas de Compras <FontAwesomeIcon icon={faShoppingCart} /></h2>
                    <button onClick={() => { setShowCreateEditModal(true); setEditingShoppingList(null); }} className="create-shopping-list-button">
                        <FontAwesomeIcon icon={faPlus} /> Nova Lista
                    </button>
                </div>

                {loading ? (
                    <LoadingSpinner text="Carregando listas..." />
                ) : error ? (
                    <ErrorMessage title="Erro ao Carregar Listas" message={error} onRetry={fetchShoppingLists} />
                ) : shoppingLists.length === 0 ? (
                    <EmptyState
                        icon={faShoppingCart}
                        title="Nenhuma Lista de Compras"
                        message="Crie sua primeira lista para organizar suas compras!"
                        actionText="Criar Minha Primeira Lista"
                        onAction={() => { setShowCreateEditModal(true); setEditingShoppingList(null); }}
                    />
                ) : (
                    <ul className="shopping-list-list">
                        {shoppingLists.map(list => (
                            <li key={list.id} className="shopping-list-list-item">
                                <div className="list-summary-header">
                                    <h3>{list.name}</h3>
                                    <div className="list-actions">
                                        <button onClick={(e) => { e.stopPropagation(); setEditingShoppingList(list); setShowCreateEditModal(true); }} className="edit-button" aria-label="Editar Lista">
                                            <FontAwesomeIcon icon={faEdit} />
                                        </button>
                                        <button onClick={(e) => { e.stopPropagation(); handleDeleteShoppingList(list.id); }} className="delete-button" aria-label="Excluir Lista">
                                            <FontAwesomeIcon icon={faTrashAlt} />
                                        </button>
                                    </div>
                                </div>
                                <p className="list-description">{list.description || "Sem descrição."}</p>
                                <div className="list-meta">
                                    {getListOwnerInfo(list)}
                                    {list.is_collaborative && <span><FontAwesomeIcon icon={faUsers} /> Colaborativa</span>}
                                    {list.from_meal_plan_info && (
                                        <span onClick={() => onNavigateToMealPlan(list.from_meal_plan_info.id)} style={{ cursor: 'pointer', textDecoration: 'underline' }}>
                                            <FontAwesomeIcon icon={faUtensils} /> Do Plano: {list.from_meal_plan_info.name}
                                        </span>
                                    )}
                                    <span>Itens: {list.items_count || 0}</span>
                                </div>
                                <button className="primary-button view-details-button" onClick={() => onNavigateToShoppingList(list.id)}>Ver Detalhes</button>
                            </li>
                        ))}
                    </ul>
                )}

                {showCreateEditModal && (
                    <CreateEditShoppingListModal
                        currentUser={currentUser}
                        shoppingList={editingShoppingList}
                        onClose={() => { setShowCreateEditModal(false); setEditingShoppingList(null); }}
                        onSave={handleCreateUpdateShoppingList}
                        showToast={showToast}
                    />
                )}
            </div>
        </div>
    );
}

ShoppingListsPage.propTypes = {
    currentUser: PropTypes.object,
};

export default ShoppingListsPage;