// Para: src/pages/PantryPage.js
import React, { useState, useEffect, useCallback } from 'react';
import { apiService } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import LoadingSpinner from '../components/LoadingSpinner';
import ErrorMessage from '../components/ErrorMessage';
import EmptyState from '../components/EmptyState';
import CreateEditPantryItemModal from '../components/CreateEditPantryItemModal';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faPlus, faKitchenSet, faBoxesStacked, faTrashAlt, faEdit, faCalendarDays, faUtensils, faShoppingBasket, faSearch } from '@fortawesome/free-solid-svg-icons';
import PropTypes from 'prop-types';
import { parseErrorMessage } from '../utils/errorParser';
import { useInteraction } from '../context/InteractionContext';

// ========================================================================
function PantryPage({ currentUser }) {
    const { showToast, onNavigate, onNavigateToPostDetail } = useInteraction();
    const { user: authUser } = useAuth();
    const [pantryItems, setPantryItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [showCreateEditModal, setShowCreateEditModal] = useState(false);
    const [editingPantryItem, setEditingPantryItem] = useState(null);
    
    const [sugestoes, setSugestoes] = useState([]);
    const [loadingSugestoes, setLoadingSugestoes] = useState(false);
    const [maxMissing, setMaxMissing] = useState(2);

    const fetchPantryItems = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const data = await apiService.pantry.fetchList();
            setPantryItems(data.results || []);
        } catch (err) {
            const errorMessage = parseErrorMessage(err);
            setError(`Não foi possível carregar os itens da despensa: ${errorMessage}`);
            console.error("Erro ao carregar itens da despensa:", err);
            showToast("Não foi possível carregar sua despensa.", "error");
        } finally {
            setLoading(false);
        }
    }, [showToast]);

    const handleFindRecipes = useCallback(async () => {
        setLoadingSugestoes(true);
        try {
            const data = await apiService.sugestoes.fetchOQueCozinhar(`max_missing=${maxMissing}`);
            setSugestoes(data.results || []);
        } catch (err) {
            showToast("Erro ao buscar sugestões.", "error");
        } finally {
            setLoadingSugestoes(false);
        }
    }, [showToast, maxMissing]);
    
    const handleFindInMarketplace = useCallback((ingredientes) => {
        const queryParams = `ingredientes_faltando=${ingredientes.join(',')}`;
        onNavigate(`/marketplace?${queryParams}`);
    }, [onNavigate]);

    const handleCreateUpdatePantryItem = useCallback(async (itemData) => {
        try {
            if (editingPantryItem) {
                await apiService.pantry.update(editingPantryItem.id, itemData);
                showToast("Item da despensa atualizado com sucesso!", "success");
            } else {
                await apiService.pantry.create(itemData);
                showToast("Item adicionado à despensa com sucesso!", "success");
            }
            fetchPantryItems(); // Recarrega a lista
        } catch (err) {
            const errorMessage = parseErrorMessage(err);
            showToast(`Erro ao salvar item: ${errorMessage}`, "error");
            console.error("Erro ao salvar item da despensa:", err);
            throw err;
        }
    }, [editingPantryItem, fetchPantryItems, showToast]);

    const handleDeletePantryItem = useCallback(async (itemId) => {
        if (!window.confirm("Tem certeza que deseja remover este item da despensa?")) {
            return;
        }
        try {
            await apiService.pantry.delete(itemId);
            showToast("Item removido da despensa!", "success");
            fetchPantryItems();
        } catch (err) {
            const errorMessage = parseErrorMessage(err);
            showToast(`Erro ao remover item: ${errorMessage}`, "error");
            console.error("Erro ao remover item da despensa:", err);
        }
    }, [fetchPantryItems, showToast]);


    useEffect(() => {
        if (currentUser) {
            fetchPantryItems();
        }
    }, [currentUser, fetchPantryItems]);

    const formatExpirationDate = (dateString) => {
        if (!dateString) return 'N/A';
        const date = new Date(dateString);
        return date.toLocaleDateString('pt-PT');
    };

    const getExpirationStatus = (dateString, isPerishable) => {
        if (!isPerishable || !dateString) return '';
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const expirationDate = new Date(dateString);
        expirationDate.setHours(0, 0, 0, 0);

        const diffTime = expirationDate.getTime() - today.getTime();
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

        if (diffDays < 0) {
            return 'expired';
        } else if (diffDays <= 7) {
            return 'expiring-soon';
        }
        return '';
    };

    if (!currentUser) {
        return (
            <div className="main-middle">
                <EmptyState
                    icon={faKitchenSet}
                    title="Acesso Restrito"
                    message="Faça login para gerenciar sua despensa."
                />
            </div>
        );
    }

    return (
        <div className="main-container-single-column">
            <div className="pantry-page-container">
                <div className="pantry-header">
                    <h2>Minha Despensa <FontAwesomeIcon icon={faKitchenSet} /></h2>
                    <button onClick={() => { setShowCreateEditModal(true); setEditingPantryItem(null); }} className="primary-button create-pantry-item-button">
                        <FontAwesomeIcon icon={faPlus} /> Adicionar Item
                    </button>
                </div>
                
                <div className="suggestions-controls">
                    <button onClick={handleFindRecipes} className="primary-button find-recipes-button" disabled={loadingSugestoes || pantryItems.length === 0}>
                        <FontAwesomeIcon icon={faUtensils} /> O que posso cozinhar?
                    </button>
                    <div className="max-missing-filter">
                        <label>Faltando no máximo:</label>
                        <select value={maxMissing} onChange={(e) => setMaxMissing(e.target.value)}>
                            <option value="1">1 ingrediente</option>
                            <option value="2">2 ingredientes</option>
                            <option value="3">3 ingredientes</option>
                            <option value="5">5 ingredientes</option>
                        </select>
                    </div>
                </div>

                {loading ? (
                    <LoadingSpinner text="Carregando despensa..." />
                ) : error ? (
                    <ErrorMessage title="Erro ao Carregar Despensa" message={error} onRetry={fetchPantryItems} />
                ) : pantryItems.length === 0 ? (
                    <EmptyState
                        icon={faBoxesStacked}
                        title="Despensa Vazia"
                        message="Comece a adicionar seus ingredientes aqui!"
                        actionText="Adicionar Meu Primeiro Item"
                        onAction={() => { setShowCreateEditModal(true); setEditingPantryItem(null); }}
                    />
                ) : (
                    <ul className="pantry-items-list">
                        {pantryItems.map(item => (
                            <li key={item.id} className={`pantry-item-card ${getExpirationStatus(item.expiration_date, item.is_perishable)}`}>
                                <div className="item-info">
                                    <span className="item-name">{item.name}</span>
                                    {item.quantity && <span className="item-quantity">({item.quantity} {item.unit || ''})</span>}
                                </div>
                                <div className="item-meta">
                                    {item.expiration_date && (
                                        <span className="expiration-date">
                                            <FontAwesomeIcon icon={faCalendarDays} /> Validade: {formatExpirationDate(item.expiration_date)}
                                        </span>
                                    )}
                                    {item.is_perishable && <span className="perishable-badge">Perecível</span>}
                                </div>
                                <div className="item-actions">
                                    <button onClick={() => { setShowCreateEditModal(true); setEditingPantryItem(item); }} className="edit-button" aria-label="Editar item">
                                        <FontAwesomeIcon icon={faEdit} />
                                    </button>
                                    <button onClick={() => handleDeletePantryItem(item.id)} className="delete-button" aria-label="Remover item">
                                        <FontAwesomeIcon icon={faTrashAlt} />
                                    </button>
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            <div className="suggestions-section">
                <h3>Sugestões de Receitas <FontAwesomeIcon icon={faUtensils} /></h3>
                {loadingSugestoes ? (
                    <LoadingSpinner text="A procurar receitas..." />
                ) : sugestoes.length === 0 ? (
                    <EmptyState 
                        icon={faUtensils}
                        title="Nenhuma sugestão"
                        message="Tente adicionar mais ingredientes ou ajuste os filtros."
                    />
                ) : (
                    <div className="suggestions-list">
                        {sugestoes.map(sugestao => (
                            <div key={sugestao.receita.id} className="suggestion-card">
                                <h4>{sugestao.receita.titulo} ({sugestao.percentagem_compatibilidade}% compatível)</h4>
                                <div className="missing-ingredients">
                                    <h5>Faltam ({sugestao.ingredientes_em_falta.length}):</h5>
                                    <ul>
                                        {sugestao.ingredientes_em_falta.map((ing, index) => (
                                            <li key={index}>{ing}</li>
                                        ))}
                                    </ul>
                                </div>
                                <button 
                                    className="primary-button" 
                                    onClick={() => onNavigateToPostDetail(sugestao.receita)}
                                >
                                    Ver Receita
                                </button>
                                <button 
                                    className="secondary-button" 
                                    onClick={() => handleFindInMarketplace(sugestao.ingredientes_em_falta)}
                                >
                                    <FontAwesomeIcon icon={faShoppingBasket} /> Comprar Itens
                                </button>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {showCreateEditModal && (
                <CreateEditPantryItemModal
                    currentUser={currentUser}
                    pantryItem={editingPantryItem}
                    onClose={() => { setShowCreateEditModal(false); setEditingPantryItem(null); }}
                    onSave={handleCreateUpdatePantryItem}
                    showToast={showToast}
                />
            )}
        </div>
    );
}

PantryPage.propTypes = {
    currentUser: PropTypes.object,
};

export default PantryPage;