// saborconecta_project/saborconecta_frontend/src/components/GroupEventItem.js

import React, { useCallback } from 'react';
import PropTypes from 'prop-types';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCalendarAlt, faMapMarkerAlt, faUserFriends, faEdit, faTrashAlt, faCheckCircle, faTimesCircle, faPlus } from '@fortawesome/free-solid-svg-icons';
import { faCalendarTimes } from '@fortawesome/free-regular-svg-icons'; // Ícone para "sair do evento"
import { format } from 'date-fns'; // Para formatação de data e hora
import { ptBR } from 'date-fns/locale'; // Localização para português
import { useInteraction } from '../App'; // Para showToast e onNavigateToProfile

function GroupEventItem({ event, currentUser, isGroupAdmin, onJoinLeave, onEdit, onDelete, onNavigateToProfile, showToast }) {
    const isParticipating = event.is_participating; // Vindo do serializer

    // Formatação de datas e horas
    const formattedStartTime = event.start_time ? format(new Date(event.start_time), "PPP 'às' HH:mm", { locale: ptBR }) : 'N/A';
    const formattedEndTime = event.end_time ? format(new Date(event.end_time), "PPP 'às' HH:mm", { locale: ptBR }) : 'N/A';

    // Status do evento (passado, ativo, futuro)
    const now = new Date();
    const eventStartDate = new Date(event.start_time);
    const eventEndDate = new Date(event.end_time);

    let eventStatus = '';
    let statusClass = '';
    if (now > eventEndDate) {
        eventStatus = 'Passado';
        statusClass = 'event-status-past';
    } else if (now >= eventStartDate && now <= eventEndDate) {
        eventStatus = 'Ativo Agora';
        statusClass = 'event-status-active';
    } else {
        eventStatus = 'Futuro';
        statusClass = 'event-status-upcoming';
    }

    const handleJoinClick = useCallback(() => {
        if (!currentUser) {
            showToast("Você precisa estar logado para participar de eventos.", "info");
            return;
        }
        onJoinLeave(event.id, 'join');
    }, [event.id, onJoinLeave, currentUser, showToast]);

    const handleLeaveClick = useCallback(() => {
        if (!currentUser) {
            showToast("Você precisa estar logado para sair de eventos.", "info");
            return;
        }
        if (window.confirm("Tem certeza que deseja sair deste evento?")) {
            onJoinLeave(event.id, 'leave');
        }
    }, [event.id, onJoinLeave, currentUser, showToast]);

    const handleEditClick = useCallback(() => {
        if (onEdit) {
            onEdit(event); // Abre o modal de edição
        }
    }, [event, onEdit]);

    const handleDeleteClick = useCallback(() => {
        if (onDelete) {
            onDelete(event.id); // Deleta o evento
        }
    }, [event.id, onDelete]);

    return (
        <li className="group-event-item-card">
            <div className="event-header">
                <h4>{event.title}</h4>
                <span className={`event-status ${statusClass}`}>{eventStatus}</span>
            </div>
            <p className="event-description">{event.description || "Sem descrição."}</p>
            
            <div className="event-details">
                <span>
                    <FontAwesomeIcon icon={faCalendarAlt} /> {formattedStartTime} - {formattedEndTime}
                </span>
                {event.location && (
                    <span>
                        <FontAwesomeIcon icon={faMapMarkerAlt} /> {event.location}
                    </span>
                )}
                {event.creator_info && (
                    <span>
                        Criado por: <span className="clickable-item" onClick={() => onNavigateToProfile(event.creator_info.id)}>{event.creator_info.nome_completo || event.creator_info.username}</span>
                    </span>
                )}
                <span>
                    <FontAwesomeIcon icon={faUserFriends} /> {event.participants_info?.length || 0} Participantes
                </span>
            </div>

            <div className="event-actions">
                {currentUser && event.creator.id !== currentUser.id && eventStatus !== 'Passado' && ( // Não é o criador e não é um evento passado
                    isParticipating ? (
                        <button onClick={handleLeaveClick} className="secondary-button leave-event-button">
                            <FontAwesomeIcon icon={faCalendarTimes} /> Sair do Evento
                        </button>
                    ) : (
                        <button onClick={handleJoinClick} className="primary-button join-event-button">
                            <FontAwesomeIcon icon={faPlus} /> Participar
                        </button>
                    )
                )}

                {isGroupAdmin && ( // Ações de admin/criador do grupo
                    <>
                        <button onClick={handleEditClick} className="action-button edit-event-button" aria-label="Editar evento">
                            <FontAwesomeIcon icon={faEdit} />
                        </button>
                        <button onClick={handleDeleteClick} className="action-button delete-event-button" aria-label="Excluir evento">
                            <FontAwesomeIcon icon={faTrashAlt} />
                        </button>
                    </>
                )}
            </div>
        </li>
    );
}

GroupEventItem.propTypes = {
    event: PropTypes.shape({
        id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
        title: PropTypes.string.isRequired,
        description: PropTypes.string,
        start_time: PropTypes.string.isRequired,
        end_time: PropTypes.string.isRequired,
        location: PropTypes.string,
        creator: PropTypes.shape({ // Apenas o ID do criador
            id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
            username: PropTypes.string,
            nome_completo: PropTypes.string,
        }).isRequired,
        creator_info: PropTypes.object, // Detalhes completos do criador
        group_info: PropTypes.object, // Detalhes básicos do grupo
        participants_info: PropTypes.arrayOf(PropTypes.object), // Detalhes dos participantes
        is_participating: PropTypes.bool, // Se o usuário logado está participando
    }).isRequired,
    currentUser: PropTypes.object,
    isGroupAdmin: PropTypes.bool.isRequired,
    onJoinLeave: PropTypes.func.isRequired, // Função para entrar/sair
    onEdit: PropTypes.func.isRequired, // Função para abrir modal de edição
    onDelete: PropTypes.func.isRequired, // Função para deletar
    onNavigateToProfile: PropTypes.func.isRequired, // Para navegar ao perfil do criador
    showToast: PropTypes.func.isRequired,
};

export default GroupEventItem;