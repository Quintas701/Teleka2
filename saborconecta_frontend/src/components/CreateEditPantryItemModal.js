// saborconecta_project/saborconecta_frontend/src/components/CreateEditPantryItemModal.js

import React, { useState, useEffect, useCallback } from 'react';
import PropTypes from 'prop-types';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faTimes, faCalendarDays } from '@fortawesome/free-solid-svg-icons'; 

import LoadingSpinner from './LoadingSpinner';
import ErrorMessage from './ErrorMessage';
import { parseErrorMessage } from '../utils/errorParser'; // Caminho de importação corrigido

function CreateEditPantryItemModal({ currentUser, pantryItem, onClose, onSave, showToast }) {
    const [name, setName] = useState(pantryItem?.name || '');
    const [quantity, setQuantity] = useState(pantryItem?.quantity || '');
    const [unit, setUnit] = useState(pantryItem?.unit || '');
    const [expirationDate, setExpirationDate] = useState(pantryItem?.expiration_date || '');
    const [isPerishable, setIsPerishable] = useState(pantryItem?.is_perishable ?? false);

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);

    useEffect(() => {
        if (pantryItem) {
            setName(pantryItem.name || '');
            setQuantity(pantryItem.quantity || '');
            setUnit(pantryItem.unit || '');
            setExpirationDate(pantryItem.expiration_date || '');
            setIsPerishable(pantryItem.is_perishable);
        } else {
            // Resetar formulário para nova criação
            setName('');
            setQuantity('');
            setUnit('');
            setExpirationDate('');
            setIsPerishable(false);
        }
        setError(null);
    }, [pantryItem]);

    const handleSubmit = useCallback(async (e) => {
        e.preventDefault();
        setLoading(true);
        setError(null);

        if (!name.trim()) {
            showToast("O nome do ingrediente é obrigatório.", "error");
            setLoading(false);
            return;
        }

        const itemData = {
            name: name.trim(),
            quantity: quantity ? Number(quantity) : null,
            unit: unit.trim(),
            expiration_date: expirationDate || null,
            is_perishable: isPerishable,
        };
        
        try {
            await onSave(itemData); // onSave lida com criação/atualização e o toast
            onClose(); // Fecha o modal após sucesso
        } catch (err) {
            const errorMessage = parseErrorMessage(err);
            setError(errorMessage);
            showToast(`Erro ao salvar item: ${errorMessage}`, "error");
            console.error("Erro ao salvar item da despensa:", err);
        } finally {
            setLoading(false);
        }
    }, [name, quantity, unit, expirationDate, isPerishable, onSave, onClose, showToast]);


    return (
        <div className="modal-overlay">
            <div className="create-edit-pantry-item-modal">
                <h3>{pantryItem ? 'Editar Item da Despensa' : 'Adicionar Novo Item à Despensa'}</h3>
                <button onClick={onClose} className="close-modal-button" aria-label="Fechar modal"><FontAwesomeIcon icon={faTimes} /></button>
                <form onSubmit={handleSubmit}>
                    <div className="form-group">
                        <label htmlFor="name">Nome do Ingrediente *</label>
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
                        <label htmlFor="quantity">Quantidade (Opcional)</label>
                        <input
                            type="number"
                            id="quantity"
                            value={quantity}
                            onChange={(e) => setQuantity(e.target.value)}
                            disabled={loading}
                            min="0"
                            step="any"
                        />
                    </div>
                    <div className="form-group">
                        <label htmlFor="unit">Unidade (Opcional)</label>
                        <input
                            type="text"
                            id="unit"
                            value={unit}
                            onChange={(e) => setUnit(e.target.value)}
                            disabled={loading}
                            placeholder="Ex: kg, gramas, unidades, ml"
                        />
                    </div>
                    <div className="form-group">
                        <label htmlFor="expirationDate">Data de Validade (Opcional)</label>
                        <input
                            type="date"
                            id="expirationDate"
                            value={expirationDate}
                            onChange={(e) => setExpirationDate(e.target.value)}
                            disabled={loading}
                        />
                        <FontAwesomeIcon icon={faCalendarDays} style={{ marginLeft: '10px', color: 'var(--color--gray)' }} />
                    </div>
                    <div className="form-group checkbox-group">
                        <input
                            type="checkbox"
                            id="isPerishable"
                            checked={isPerishable}
                            onChange={(e) => setIsPerishable(e.target.checked)}
                            disabled={loading}
                        />
                        <label htmlFor="isPerishable">É Perecível?</label>
                    </div>

                    <button type="submit" disabled={loading || !name.trim()} className="primary-button submit-pantry-item-form-button">
                        {loading ? 'Salvando Item...' : (pantryItem ? 'Atualizar Item' : 'Adicionar Item')}
                    </button>
                    {error && <p className="error-message">{error}</p>}
                </form>
                <button onClick={onClose} className="secondary-button cancel-pantry-item-form-button">Cancelar</button>
            </div>
        </div>
    );
}

CreateEditPantryItemModal.propTypes = {
    currentUser: PropTypes.object.isRequired,
    pantryItem: PropTypes.object, // Pode ser nulo para criação
    onClose: PropTypes.func.isRequired,
    onSave: PropTypes.func.isRequired,
    showToast: PropTypes.func.isRequired,
};

export default CreateEditPantryItemModal;
