// saborconecta_project/saborconecta_frontend/src/components/ContestSubmissionItem.js

import React, { useCallback } from 'react';
import PropTypes from 'prop-types';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faStar, faVoteYea, faCheckCircle, faTimesCircle, faCrown } from '@fortawesome/free-solid-svg-icons';
import { faStar as faStarRegular } from '@fortawesome/free-regular-svg-icons';
import { useInteraction } from '../context/InteractionContext'; // CORRIGIDO


function ContestSubmissionItem({ submission, currentUser, contestStatus, onVote, rank }) {
   
    const { onNavigateToProfile, onShowPostDetail, showToast } = useInteraction(); 

    const isMySubmission = currentUser?.id === submission.user.id;
    const hasVoted = submission.has_current_user_voted; 
    const votesCount = submission.votes_count || 0; 
    const canVote = contestStatus === 'active' && currentUser?.id && !isMySubmission;

    const isWinner = contestStatus === 'finished' && submission.contest_info?.winning_submission?.id === submission.id;

    const handleVoteClick = useCallback(async () => {
        if (!currentUser) {
            showToast("Você precisa estar logado para votar.", "info");
            return;
        }
        if (!canVote) {
            showToast("Não é possível votar nesta submissão agora (concurso inativo ou é sua submissão).", "info");
            return;
        }
        try {
            await onVote(submission.id);
        } catch (err) {
            console.error("Erro no ContestSubmissionItem ao votar:", err);
        }
    }, [submission.id, currentUser, canVote, onVote, showToast]);

    const renderContentPreview = useCallback(() => {
        const content = submission.content_object;
        if (!content) return <span style={{ color: 'var(--color--gray)' }}>Conteúdo indisponível</span>;

        const imageUrl = content.type === 'receita' ? content.image_url : (content.imagens?.[0]?.image_url || content.video_thumbnail_url);
        const videoUrl = content.type === 'receita' ? content.video_url : content.video_url;

        if (videoUrl) {
            return (
                <video
                    src={videoUrl}
                    className="submission-preview-media"
                    controls={false}
                    autoPlay={false}
                    muted
                    loop
                    preload="metadata"
                />
            );
        } else if (imageUrl) {
            return <img src={imageUrl} alt={content.titulo || content.texto?.substring(0, 20)} className="submission-preview-media" />;
        }
        return <span style={{ color: 'var(--color--gray)' }}>Sem mídia</span>;
    }, [submission.content_object]);

    if (!submission) return null;

    return (
        <div className={`contest-submission-item ${isMySubmission ? 'my-submission' : ''} ${isWinner ? 'winner-submission' : ''}`}>
            {rank && <span className="ranking-badge">#{rank}</span>}
            {isMySubmission && <span className="my-submission-badge">Sua Submissão</span>}
            {isWinner && <span className="winner-badge"><FontAwesomeIcon icon={faCrown} /> Vencedor!</span>}
            
            <div className="submission-header">
                <img
                    src={submission.user.avatar_url || `https://placehold.co/45x45/cccccc/FFFFFF?text=${submission.user.username.charAt(0).toUpperCase()}`}
                    alt={submission.user.username}
                    className="submission-user-avatar"
                    onClick={() => onNavigateToProfile(submission.user.id)}
                />
                <div className="submission-info">
                    <span className="submission-user-name" onClick={() => onNavigateToProfile(submission.user.id)}>
                        {submission.user.nome_completo || submission.user.username}
                    </span>
                    <span className="submission-date">Submetido em {new Date(submission.submission_date).toLocaleDateString()}</span>
                </div>
            </div>

            <h4 className="submission-title">{submission.title}</h4>
            {submission.description && <p className="submission-description">{submission.description}</p>}

            <div className="submission-content-preview" onClick={() => onShowPostDetail(submission.content_object)}>
                {renderContentPreview()}
            </div>

            <div className="submission-actions">
                <button
                    onClick={handleVoteClick}
                    className={`vote-button ${hasVoted ? 'voted' : ''}`}
                    disabled={!canVote}
                    aria-label={hasVoted ? "Remover voto" : "Votar"}
                >
                    <FontAwesomeIcon icon={faStar} /> Votar
                </button>
                <span className="votes-count">
                    <FontAwesomeIcon icon={faStar} /> {votesCount} votos
                </span>
            </div>
        </div>
    );
}

ContestSubmissionItem.propTypes = {
    submission: PropTypes.object.isRequired,
    currentUser: PropTypes.object,
    contestStatus: PropTypes.string.isRequired,
    onVote: PropTypes.func.isRequired,
    rank: PropTypes.number,
};

export default ContestSubmissionItem;
