// saborconecta_project/saborconecta_frontend/src/components/ShoppingListItemComponent.js

import React, { useState, useCallback } from 'react';
import PropTypes from 'prop-types';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCheckSquare, faSquare, faTimes } from '@fortawesome/free-solid-svg-icons'; // Ícones para checkbox


function ShoppingListItemComponent({ item, canEdit, onToggleCheck, onRemoveItem, showToast }) {
    // onToggleCheck é a função que lida com a atualização do item (marcar/desmarcar)
    const handleToggleCheck = useCallback(() => {
        if (!canEdit) {
            showToast("Você não tem permissão para marcar itens nesta lista.", "info");
            return;
        }
        // Chama a função passada pelo pai para atualizar o estado is_checked
        onToggleCheck(item.id, { is_checked: !item.is_checked });
    }, [item.id, item.is_checked, canEdit, onToggleCheck, showToast]);

    const handleRemoveClick = useCallback(() => {
        if (!canEdit) {
            showToast("Você não tem permissão para remover itens desta lista.", "error");
            return;
        }
        onRemoveItem(item.id);
    }, [item.id, canEdit, onRemoveItem, showToast]);

    return (
        <li className={`shopping-list-item-card ${item.is_checked ? 'checked' : ''}`}>
            <div className="item-info">
                <button 
                    type="button" 
                    onClick={handleToggleCheck} 
                    className="check-button" 
                    disabled={!canEdit} // Desabilita se o usuário não pode editar
                    aria-label={item.is_checked ? "Desmarcar item" : "Marcar item como comprado"}
                >
                    <FontAwesomeIcon icon={item.is_checked ? faCheckSquare : faSquare} />
                </button>
                <span className="item-name">{item.item_name}</span>
                {item.quantity && <span className="item-quantity">({item.quantity} {item.unit || ''})</span>}
            </div>
            {canEdit && (
                <button onClick={handleRemoveClick} className="remove-item-button" aria-label="Remover item da lista">
                    <FontAwesomeIcon icon={faTimes} />
                </button>
            )}
        </li>
    );
}

ShoppingListItemComponent.propTypes = {
    item: PropTypes.shape({
        id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
        item_name: PropTypes.string.isRequired,
        quantity: PropTypes.number,
        unit: PropTypes.string,
        is_checked: PropTypes.bool.isRequired,
    }).isRequired,
    canEdit: PropTypes.bool.isRequired,
    onToggleCheck: PropTypes.func.isRequired,
    onRemoveItem: PropTypes.func.isRequired,
    showToast: PropTypes.func.isRequired,
};

export default ShoppingListItemComponent;