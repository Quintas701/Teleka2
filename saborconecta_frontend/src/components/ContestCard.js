// saborconecta_project/saborconecta_frontend/src/components/ContestCard.js

import React from 'react';
import PropTypes from 'prop-types';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCalendarAlt, faUsers, faTrophy } from '@fortawesome/free-solid-svg-icons';

function ContestCard({ contest, onNavigateToContest }) {
    const getStatusDisplay = (status) => {
        switch (status) {
            case 'upcoming': return { text: 'Em Breve', className: 'upcoming' };
            case 'active': return { text: 'Ativo', className: 'active' };
            case 'finished': return { text: 'Finalizado', className: 'finished' };
            default: return { text: 'Desconhecido', className: 'unknown' };
        }
    };

    const statusInfo = getStatusDisplay(contest.status);

    return (
        <div className="contest-card" onClick={() => onNavigateToContest(contest.id)}>
            <div className="contest-header-info">
                <h3>{contest.title}</h3>
                <span className={`contest-status-badge ${statusInfo.className}`}>
                    {statusInfo.text}
                </span>
            </div>
            <p className="contest-description-short">
                {contest.description?.length > 100 ? 
                 `${contest.description.substring(0, 100)}...` : 
                 contest.description || "Sem descrição."}
            </p>
            <div className="contest-meta">
                <span>
                    <FontAwesomeIcon icon={faCalendarAlt} /> Início: {new Date(contest.start_date).toLocaleDateString()}
                </span>
                <span>
                    <FontAwesomeIcon icon={faCalendarAlt} /> Fim: {new Date(contest.end_date).toLocaleDateString()}
                </span>
                {contest.group_info && (
                    <span>
                        <FontAwesomeIcon icon={faUsers} /> Grupo: {contest.group_info.name}
                    </span>
                )}
                <span>
                    <FontAwesomeIcon icon={faTrophy} /> Submissões: {contest.submissions_count || 0}
                </span>
            </div>
            <button className="view-contest-button">Ver Concurso</button>
        </div>
    );
}

ContestCard.propTypes = {
    contest: PropTypes.shape({
        id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
        title: PropTypes.string.isRequired,
        description: PropTypes.string,
        status: PropTypes.string.isRequired,
        start_date: PropTypes.string.isRequired,
        end_date: PropTypes.string.isRequired,
        submissions_count: PropTypes.number,
        group_info: PropTypes.shape({
            name: PropTypes.string,
        }),
    }).isRequired,
    onNavigateToContest: PropTypes.func.isRequired,
};

export default ContestCard;