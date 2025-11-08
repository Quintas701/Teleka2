// saborconecta_project/saborconecta_frontend/src/ConversationList.js

import React from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faUsers, faPlusCircle, faEnvelope } from '@fortawesome/free-solid-svg-icons'; // Importa o ícone de grupo e faPlusCircle
import PropTypes from 'prop-types'; // Importar PropTypes
import EmptyState from './components/EmptyState'; // CORREÇÃO: Importar EmptyState

function ConversationList({ conversations, currentUser, onSelectConversation, selectedConversationId, onOpenCreateChatGroupModal }) {

    const getDisplayName = (conversa) => {
        if (conversa.is_group && conversa.group_info) {
            return conversa.group_info.name;
        }
        const otherUser = conversa.participantes?.find(p => p.id !== currentUser?.id);
        return otherUser ? (otherUser.nome_completo || otherUser.username) : "Conversa Desconhecida";
    };

    const getDisplayAvatar = (conversa) => {
        if (conversa.is_group) {
            return conversa.group_info?.photo_url || null; // Usar photo_url
        }
        const otherUser = conversa.participantes?.find(p => p.id !== currentUser?.id);
        return otherUser?.avatar_url || null; 
    };

    const getAvatarFallback = (conversa) => {
        if (conversa.is_group) {
            return conversa.group_info?.name?.charAt(0)?.toUpperCase() || 'G';
        }
        const otherUser = conversa.participantes?.find(p => p.id !== currentUser?.id);
        return otherUser?.username?.charAt(0)?.toUpperCase() || '?';
    };


    return (
        <div className="conversation-list">
            <div className="conversation-list-header"> {/* NOVO: Header para a lista de conversas */}
                <h3>Mensagens</h3>
                {currentUser && ( // NOVO: Botão para criar chat em grupo, visível apenas para usuários logados
                    <button 
                        onClick={onOpenCreateChatGroupModal} 
                        className="create-chat-group-button" 
                        title="Criar Novo Chat em Grupo"
                        aria-label="Criar novo chat em grupo"
                    >
                        <FontAwesomeIcon icon={faPlusCircle} />
                    </button>
                )}
            </div>

            {conversations.length === 0 ? (
                <EmptyState
                    title="Nenhuma conversa"
                    message="Inicie uma nova conversa ou um chat em grupo."
                    icon={faEnvelope} // CORREÇÃO: Usar o ícone faEnvelope importado
                    actionText={currentUser ? "Criar Chat em Grupo" : null} // NOVO: Texto e ação para o botão
                    onAction={currentUser ? onOpenCreateChatGroupModal : null} // NOVO: Ação para o botão
                />
            ) : (
                conversations.map((conversa) => {
                    const displayName = getDisplayName(conversa);
                    const displayAvatar = getDisplayAvatar(conversa);
                    const avatarFallback = getAvatarFallback(conversa);

                    return (
                        <div
                            key={conversa.id}
                            className={`conversation-item ${selectedConversationId === conversa.id ? 'active' : ''}`}
                            onClick={() => onSelectConversation(conversa)}
                            role="button"
                            tabIndex="0"
                            aria-label={`Abrir conversa com ${displayName}`}
                        >
                            {displayAvatar ? (
                                <img
                                    src={displayAvatar}
                                    alt={displayName}
                                    className="avatar-small"
                                />
                            ) : (
                                <div className="avatar-small placeholder-avatar">
                                    {avatarFallback}
                                </div>
                            )}
                            
                            <div className="conversation-details">
                                <span className="conversation-username">{displayName}</span>
                                <p className="conversation-last-message">
                                    {conversa.ultima_mensagem ? conversa.ultima_mensagem.texto : "Nenhuma mensagem ainda."}
                                </p>
                                {conversa.unread_count > 0 && (
                                    <small className="unread-count" aria-label={`${conversa.unread_count} mensagens não lidas`}>{conversa.unread_count}</small>
                                )}
                            </div>
                        </div>
                    );
                })
            )}
        </div>
    );
}

ConversationList.propTypes = {
    conversations: PropTypes.array.isRequired,
    currentUser: PropTypes.object, 
    onSelectConversation: PropTypes.func.isRequired,
    selectedConversationId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    onOpenCreateChatGroupModal: PropTypes.func.isRequired, // NOVO: propType para a função
};

export default ConversationList;