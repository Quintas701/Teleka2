// saborconecta_project/saborconecta_frontend/src/components/EmptyState.js

import React from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
    faHeart as faHeartSolid,
    faUtensils,
    faSearch,
    faEnvelope,
    faComment,
    faVideo,
    faBuilding,
    faStar,
    faClipboardList,
    faUser
} from '@fortawesome/free-solid-svg-icons';


/**
 * Componente para exibir um estado vazio ou de ausência de dados.
 * Pode exibir um ícone, título, mensagem e um botão de ação opcional.
 * @param {object} props - As propriedades do componente.
 * @param {string} props.icon - Nome do ícone a ser exibido (ex: 'heart', 'utensils', 'comment').
 * @param {string} props.title - Título do estado vazio.
 * @param {string} props.message - Mensagem descritiva do estado vazio.
 * @param {string} [props.actionText] - Texto para o botão de ação (opcional).
 * @param {function} [props.onAction] - Função de callback para o botão de ação (opcional).
 */
function EmptyState({ icon, title, message, actionText, onAction }) {
    // Mapeia o nome da string do ícone para o objeto FontAwesomeIcon correspondente
    const getIcon = (iconName) => {
        switch (iconName) {
            case 'heart': return faHeartSolid;
            case 'utensils': return faUtensils;
            case 'search': return faSearch;
            case 'envelope': return faEnvelope;
            case 'comment': return faComment;
            case 'video': return faVideo;
            case 'building': return faBuilding;
            case 'star': return faStar;
            case 'clipboard-list': return faClipboardList;
            case 'user': return faUser;
            default: return null;
        }
    };

    const FaIcon = getIcon(icon); // Obtém o componente de ícone

    return (
        <div className="empty-state-container">
            {FaIcon && <FontAwesomeIcon icon={FaIcon} size="3x" className="empty-state-icon" />}
            <h2>{title}</h2>
            <p>{message}</p>
            {actionText && onAction && (
                <button onClick={onAction} className="empty-state-button">
                    {actionText}
                </button>
            )}
        </div>
    );
}

export default EmptyState;