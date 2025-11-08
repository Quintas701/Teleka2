
// Para: src/pages/ShoppingListDetailPage.js
import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { apiService } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import LoadingSpinner from '../components/LoadingSpinner';
import ErrorMessage from '../components/ErrorMessage';
import EmptyState from '../components/EmptyState';
import ShoppingListItemComponent from '../components/ShoppingListItemComponent';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { 
    faShoppingCart, faPlus, faUsers, faShareAlt, faPrint, faEdit, faTrashAlt, 
    faCalendarDays, faUser, faLayerGroup
} from '@fortawesome/free-solid-svg-icons';
import PropTypes from 'prop-types';
import { parseErrorMessage } from '../utils/errorParser';
import { useInteraction } from '../context/InteractionContext';

// ========================================================================
function ShoppingListDetailPage({ currentUser }) { 
    const { listId } = useParams();
    const navigate = useNavigate();
    const { user: authUser } = useAuth();
    const { showToast, onNavigateToGroup, onNavigateToProfile, onNavigateToMealPlan, onNavigateToShoppingList } = useInteraction();

    const [shoppingList, setShoppingList] = useState(null);
    const [itemsInList, setItemsInList] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [newItemName, setNewItemName] = useState('');
    const [newItemQuantity, setNewItemQuantity] = useState('');
    const [newItemUnit, setNewItemUnit] = useState('');

    const fetchShoppingListDetails = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const data = await apiService.shoppingLists.fetchDetail(listId);
            setShoppingList(data);
            setItemsInList(data.items || []);
        } catch (err) {
            const errorMessage = parseErrorMessage(err);
            setError(`Não foi possível carregar os detalhes da lista de compras: ${errorMessage}`);
            console.error("Erro ao carregar detalhes da lista:", err);
            showToast("Não foi possível carregar a lista de compras.", "error");
        } finally {
            setLoading(false);
        }
    }, [listId, showToast]);

    const handleAddItem = useCallback(async (e) => {
        e.preventDefault();
        if (!newItemName.trim()) {
            showToast("O nome do item é obrigatório.", "error");
            return;
        }
        if (!shoppingList?.id) return;

        setLoading(true);
        try {
            const itemData = {
                item_name: newItemName,
                quantity: newItemQuantity ? Number(newItemQuantity) : null,
                unit: newItemUnit,
            };
            await apiService.shoppingLists.addItemToList(shoppingList.id, itemData);
            showToast("Item adicionado com sucesso!", "success");
            setNewItemName('');
            setNewItemQuantity('');
            setNewItemUnit('');
            fetchShoppingListDetails(); 
        } catch (err) {
            const errorMessage = parseErrorMessage(err);
            showToast(`Erro ao adicionar item: ${errorMessage}`, "error");
            console.error("Erro ao adicionar item à lista:", err);
        } finally {
            setLoading(false);
        }
    }, [shoppingList, newItemName, newItemQuantity, newItemUnit, showToast, fetchShoppingListDetails]);

    const handleUpdateItem = useCallback(async (itemId, updatedData) => {
        if (!shoppingList?.id || !itemId) return;
        setLoading(true);
        try {
            await apiService.shoppingLists.updateItemInList(shoppingList.id, itemId, updatedData);
            showToast("Item atualizado!", "success");
            fetchShoppingListDetails(); 
        } catch (err) {
            const errorMessage = parseErrorMessage(err);
            showToast(`Erro ao atualizar item: ${errorMessage}`, "error");
            console.error("Erro ao atualizar item na lista:", err);
        } finally {
            setLoading(false);
        }
    }, [shoppingList, showToast, fetchShoppingListDetails]);

    const handleRemoveItem = useCallback(async (itemId) => {
        if (!shoppingList?.id || !itemId) return;
        if (!window.confirm("Tem certeza que deseja remover este item da lista?")) {
            return;
        }
        setLoading(true);
        try {
            await apiService.shoppingLists.removeItemFromList(shoppingList.id, itemId);
            showToast("Item removido!", "success");
            fetchShoppingListDetails(); 
        } catch (err) {
            const errorMessage = parseErrorMessage(err);
            showToast(`Erro ao remover item: ${errorMessage}`, "error");
            console.error("Erro ao remover item da lista:", err);
        } finally {
            setLoading(false);
        }
    }, [shoppingList, showToast, fetchShoppingListDetails]);

    const handleDeleteShoppingList = useCallback(async (listId) => {
        if (!window.confirm("Tem certeza que deseja excluir esta lista de compras?")) {
            return;
        }
        setLoading(true);
        setError(null);
        try {
            await apiService.shoppingLists.delete(listId);
            showToast("Lista de compras excluída com sucesso!", "success");
            navigate('/shopping-lists'); 
        } catch (err) {
            const errorMessage = parseErrorMessage(err);
            setError(errorMessage);
            showToast(`Erro ao excluir lista de compras: ${errorMessage}`, "error");
            console.error("Erro ao excluir lista de compras:", err);
        } finally {
            setLoading(false);
        }
    }, [navigate, showToast]);


    useEffect(() => {
        if (currentUser) {
            fetchShoppingListDetails();
        }
    }, [currentUser, fetchShoppingListDetails]);

    // Lógica para determinar permissão de edição
    const canEdit = shoppingList && (
        shoppingList.creator?.id === authUser?.id || 
        authUser?.is_superuser ||
        (shoppingList.is_collaborative && shoppingList.members?.some(member => member.id === authUser?.id)) ||
        (shoppingList.group_info && shoppingList.group_info.current_user_membership?.some(m => m.role === 'admin' || m.role === 'creator'))
    );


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
                    message="Faça login para visualizar listas de compras."
                />
            </div>
        );
    }

    if (loading) {
        return <div className="main-middle"><LoadingSpinner text="Carregando lista de compras..." /></div>;
    }
    if (error) {
        return <div className="main-middle"><ErrorMessage title="Erro na Lista de Compras" message={error} onRetry={fetchShoppingListDetails} /></div>;
    }
    if (!shoppingList) {
        return (
            <div className="main-middle">
                <EmptyState title="Lista de compras não encontrada" message="A lista solicitada não existe ou você não tem permissão para vê-la." icon={faShoppingCart} />
            </div>
        );
    }

    return (
        <div className="main-container-single-column">
            <div className="shopping-list-detail-page-container">
                {/* Header da Lista de Compras */}
                <div className="list-detail-header-section">
                    <FontAwesomeIcon icon={faShoppingCart} size="4x" className="list-main-icon" />
                    <h1>{shoppingList.name}</h1>
                    <p className="list-description-full">{shoppingList.description || "Sem descrição."}</p>
                    <div className="list-detail-meta">
                        {getListOwnerInfo(shoppingList)}
                        {shoppingList.is_collaborative && <span><FontAwesomeIcon icon={faUsers} /> Colaborativa</span>}
                        {shoppingList.from_meal_plan_info && (
                            <span onClick={() => onNavigateToMealPlan(shoppingList.from_meal_plan_info.id)} style={{ cursor: 'pointer', textDecoration: 'underline' }}>
                                <FontAwesomeIcon icon={faCalendarDays} /> Gerada de: {shoppingList.from_meal_plan_info.name}
                            </span>
                        )}
                        <span>Itens: {itemsInList.length || 0}</span>
                    </div>

                    {/* Botões de Ação da Lista */}
                    <div className="list-detail-actions">
                        {canEdit && (
                            <>
                                <button className="primary-button" onClick={() => navigate(`/shopping-lists/${listId}/edit`)}> {/* Botão de Edição */}
                                    <FontAwesomeIcon icon={faEdit} /> Editar Lista
                                </button>
                                <button className="delete-button" onClick={() => handleDeleteShoppingList(listId)}>
                                    <FontAwesomeIcon icon={faTrashAlt} /> Excluir Lista
                                </button>
                            </>
                        )}
                        {/* Botão de impressão/compartilhamento (funcionalidade futura) */}
                        <button className="secondary-button" disabled><FontAwesomeIcon icon={faPrint} /> Imprimir</button>
                        <button className="secondary-button" disabled><FontAwesomeIcon icon={faShareAlt} /> Compartilhar</button>
                    </div>
                </div>

                {/* Seção de Itens na Lista de Compras */}
                <div className="shopping-list-items-section">
                    <h3>Itens da Lista</h3>
                    {canEdit && ( /* Formulário para adicionar novo item */
                        <form onSubmit={handleAddItem} className="add-item-form">
                            <input
                                type="text"
                                placeholder="Nome do item (ex: Arroz, Tomate)"
                                value={newItemName}
                                onChange={(e) => setNewItemName(e.target.value)}
                                required
                                disabled={loading}
                            />
                            <input
                                type="number"
                                placeholder="Quantidade (opcional)"
                                value={newItemQuantity}
                                onChange={(e) => setNewItemQuantity(e.target.value)}
                                disabled={loading}
                            />
                            <input
                                type="text"
                                placeholder="Unidade (ex: kg, unidades)"
                                value={newItemUnit}
                                onChange={(e) => setNewItemUnit(e.target.value)}
                                disabled={loading}
                            />
                            <button type="submit" disabled={loading || !newItemName.trim()}>
                                <FontAwesomeIcon icon={faPlus} /> Adicionar
                            </button>
                        </form>
                    )}

                    {itemsInList.length === 0 ? (
                        <EmptyState 
                            icon={faShoppingCart} 
                            title="Lista vazia" 
                            message={canEdit ? "Adicione os primeiros itens à sua lista de compras!" : "Esta lista de compras está vazia."}
                            actionText={canEdit ? "Adicionar Item" : null}
                            onAction={canEdit ? () => showToast("Use o formulário acima.", "info") : null} /* Não há modal, então redireciona para o formulário */
                        />
                    ) : (
                        <ul className="shopping-list-items-grid">
                            {itemsInList.map(item => (
                                <ShoppingListItemComponent
                                    key={item.id}
                                    item={item}
                                    canEdit={canEdit}
                                    onToggleCheck={handleUpdateItem}
                                    onRemoveItem={handleRemoveItem}
                                    showToast={showToast}
                                />
                            ))}
                        </ul>
                    )}
                </div>
            </div>
        </div>
    );
}

ShoppingListDetailPage.propTypes = {
    currentUser: PropTypes.object,
};

export default ShoppingListDetailPage;