// saborconecta_project/saborconecta_frontend/src/ReelViewer.js

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import PropTypes from 'prop-types';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
    faPlay,
    faPause,
    faVolumeUp,
    faVolumeMute,
    faHeart as faHeartSolid,
    faBookmark as faBookmarkSolid,
    faComment,
    faEllipsisH,
    faUserPlus,
    faUserCheck,
    faSpinner,
    faTimes,
    faVideo
} from '@fortawesome/free-solid-svg-icons';
import {
    faHeart as faHeartRegular,
    faBookmark as faBookmarkRegular
} from '@fortawesome/free-regular-svg-icons';
import { apiService } from './services/api';
import { parseErrorMessage } from './utils/errorParser';
import { REACTION_TYPES } from './constants';
import EmptyState from './components/EmptyState'; // Importação adicionada

const ReelViewer = React.memo(({
    reel,
    currentUser,
    isActive, // Novo prop: true se o reel estiver no centro da viewport
    onLike,
    onFavorite,
    onShowComments,
    onFollowToggle,
    onReact,
    onNavigateToProfile,
    onHashtagClick,
    showToast
}) => {
    const videoRef = useRef(null);
    const [isPlaying, setIsPlaying] = useState(false);
    const [isMuted, setIsMuted] = useState(true);
    const [isBuffering, setIsBuffering] = useState(true);
    const [isLoading, setIsLoading] = useState(false); // Para interações
    const [error, setError] = useState(null);
    const [showReactionPicker, setShowReactionPicker] = useState(false);
    const reactionPickerRef = useRef(null);

    // ------------------------------------
    // Lógica de Reprodução e Autoplay
    // ------------------------------------

    // Controla a reprodução com base no estado 'isActive'
    useEffect(() => {
        const videoElement = videoRef.current;
        if (!videoElement) return;

        if (isActive) {
            // Tenta reproduzir quando o reel está ativo
            videoElement.muted = isMuted;
            videoElement.volume = 0;
            videoElement.play().catch(error => {
                console.error("Autoplay failed:", error);
                // Se o autoplay falhar (ex: por não ter interação prévia), garantimos que o vídeo esteja carregado e mudo.
                videoElement.muted = true;
                setIsMuted(true);
                setIsPlaying(false);
            });
        } else {
            // Pausa quando o reel não está ativo
            videoElement.pause();
            setIsPlaying(false);
            setIsBuffering(false);
        }
    }, [isActive, isMuted]);

    // Adiciona event listeners para estado do vídeo
    useEffect(() => {
        const videoElement = videoRef.current;
        if (!videoElement) return;

        const handlePlay = () => setIsPlaying(true);
        const handlePause = () => setIsPlaying(false);
        const handleWaiting = () => setIsBuffering(true);
        const handleCanPlay = () => setIsBuffering(false);

        videoElement.addEventListener('play', handlePlay);
        videoElement.addEventListener('pause', handlePause);
        videoElement.addEventListener('waiting', handleWaiting);
        videoElement.addEventListener('canplay', handleCanPlay);

        return () => {
            videoElement.removeEventListener('play', handlePlay);
            videoElement.removeEventListener('pause', handlePause);
            videoElement.removeEventListener('waiting', handleWaiting);
            videoElement.removeEventListener('canplay', handleCanPlay);
        };
    }, []);

    const togglePlayPause = useCallback(() => {
        const videoElement = videoRef.current;
        if (videoElement) {
            if (isPlaying) {
                videoElement.pause();
            } else {
                videoElement.play();
            }
        }
    }, [isPlaying]);

    const toggleMute = useCallback(() => {
        const videoElement = videoRef.current;
        if (videoElement) {
            const newMutedState = !isMuted;
            videoElement.muted = newMutedState;
            setIsMuted(newMutedState);
        }
    }, [isMuted]);

    // ------------------------------------
    // Lógica de Interações (Like, Favorite, Follow, React)
    // ------------------------------------

    const handleInteraction = useCallback(async (actionType, apiCallFunction, ...args) => {
        if (!currentUser) {
            showToast(`Você precisa estar logado para ${actionType}.`, "info");
            return;
        }

        setIsLoading(true);
        setError(null);
        try {
            await apiCallFunction(...args, currentUser.token);
            // O componente pai (App.js ou ReelsPage.js) lida com a atualização do estado global
            // após a interação via `onLike`, `onFavorite`, etc.
            showToast(`Ação "${actionType}" concluída.`, "success");
        } catch (err) {
            console.error(`Error during ${actionType}:`, err);
            const errorMessage = parseErrorMessage(err);
            setError(errorMessage);
            showToast(`Erro ao ${actionType}: ${errorMessage}`, "error");
        } finally {
            setIsLoading(false);
        }
    }, [currentUser, showToast]);

    const handleLikeToggle = useCallback(() => {
        handleInteraction(
            reel.has_current_user_liked ? "descurtir" : "curtir",
            apiService.interactions.addLike, // apiService.interactions.addLike lida com a lógica de alternância no backend
            reel.type, reel.id, { has_liked: reel.has_current_user_liked } // Passa o estado atual para otimização
        );
        onLike(reel.id, reel.type, reel.has_current_user_liked); // Chama a função pai para otimização do UI
    }, [reel, onLike, handleInteraction]);

    const handleFavoriteToggle = useCallback(() => {
        handleInteraction(
            reel.has_current_user_favorited ? "desfavoritar" : "favoritar",
            apiService.interactions.addFavorite,
            reel.type, reel.id, { has_favorited: reel.has_current_user_favorited }
        );
        onFavorite(reel.id, reel.type, reel.has_current_user_favorited); // Chama a função pai
    }, [reel, onFavorite, handleInteraction]);

    const handleFollowToggle = useCallback(() => {
        handleInteraction(
            reel.autor.is_following ? "deixar de seguir" : "seguir",
            reel.autor.is_following ? apiService.social.unfollowUser : apiService.social.followUser,
            reel.autor.id
        );
        onFollowToggle(reel.autor.id, reel.autor.is_following); // Chama a função pai
    }, [reel, onFollowToggle, handleInteraction]);

    const handleReactToggle = useCallback((e, reactionType) => {
        e.stopPropagation();
        handleInteraction(
            "reagir",
            apiService.interactions.addReaction,
            reel.type, reel.id, reactionType
        );
        onReact(reel.id, reel.type, reactionType, reel.has_current_user_reacted); // Chama a função pai
        setShowReactionPicker(false);
    }, [reel, onReact, handleInteraction]);

    const handleCommentsClick = useCallback(() => {
        onShowComments(reel);
    }, [reel, onShowComments]);

    const handleProfileClick = useCallback(() => {
        onNavigateToProfile(reel.autor.id);
    }, [reel, onNavigateToProfile]);


    // ------------------------------------
    // Renderização
    // ------------------------------------

    const hasCurrentUserReacted = reel.has_current_user_reacted;
    const currentUserReactionIcon = hasCurrentUserReacted
        ? REACTION_TYPES.find(r => r.type === hasCurrentUserReacted)?.icon || faHeartSolid
        : faHeartRegular;

    const isMyReel = currentUser && reel.autor && currentUser.id === reel.autor.id;
    const isFollowingAuthor = reel.autor?.is_following;

    // Se o vídeo não tiver URL, exibe um estado vazio
    if (!reel.video_url) {
        return (
            <div className="reel-viewer-item empty-state">
                <EmptyState icon={faVideo} title="Vídeo não disponível" message="O Reel não pode ser carregado." />
            </div>
        );
    }
    
    // Renderiza o Reel
    return (
        <div className="reel-wrapper">
            <div className="reel-viewer-item">
                <video
                    ref={videoRef}
                    className="reel-video"
                    src={reel.video_url}
                    loop
                    playsInline
                    onClick={togglePlayPause}
                />

                {isBuffering && (
                    <div className="reel-video-loading">
                        <FontAwesomeIcon icon={faSpinner} spin />
                    </div>
                )}

                {/* Overlay e Controles */}
                <div className="reel-overlay">
                    {/* Header do Reel (Autor e Seguir) */}
                    <div className="reel-header">
                       <img
    // ANTES:
    // src={reel.autor?.avatar_url || 'https://via.placeholder.com/45x45'}
    // DEPOIS:
    src={reel.autor?.avatar_url || 'https://placehold.co/45x45/cccccc/FFFFFF?text=R'}
    alt={reel.autor?.username || 'Autor'}
    className="reel-author-avatar clickable-item"
    onClick={handleProfileClick}
                    />
                        <span className="reel-author-username clickable-item" onClick={handleProfileClick}>
                            @{reel.autor?.username}
                        </span>
                        
                        {/* Botão Seguir/Seguindo (somente se não for o próprio usuário) */}
                        {currentUser && !isMyReel && (
                            <button
                                onClick={handleFollowToggle}
                                className={`reel-follow-button ${isFollowingAuthor ? 'unfollow' : ''}`}
                                disabled={isLoading}
                                aria-label={isFollowingAuthor ? "Deixar de seguir" : "Seguir usuário"}
                            >
                                {isFollowingAuthor ? "Seguindo" : "Seguir"}
                            </button>
                        )}
                    </div>

                    {/* Conteúdo do Reel (Texto/Legenda) */}
                    <div className="reel-content-bottom">
                        <p className="reel-text">
                            {reel.texto || "Sem legenda."}
                        </p>
                    </div>

                    {/* Interações (Likes, Comentários, Favoritos) */}
                    <div className="reel-interactions">
                        {/* Botão de Reação Avançada (substitui Like padrão) */}
                        {currentUser && (
                            <div className="reaction-container" ref={reactionPickerRef}>
                                <button
                                    onClick={(e) => { e.stopPropagation(); setShowReactionPicker(prev => !prev); }}
                                    className={`reel-interaction-button ${hasCurrentUserReacted ? 'reacted' : ''}`}
                                    disabled={isLoading}
                                    aria-label={hasCurrentUserReacted ? `Reação: ${REACTION_TYPES.find(r => r.type === hasCurrentUserReacted)?.display}` : "Reagir ao Reel"}
                                >
                                    <FontAwesomeIcon icon={currentUserReactionIcon} />
                                    <span>
                                        {reel.reacoes_culinarias_counts?.[hasCurrentUserReacted] || 0}
                                    </span>
                                </button>
                                {/* Picker de Reações */}
                                {showReactionPicker && (
                                    <div className="reaction-picker-menu">
                                        {REACTION_TYPES.map(reaction => (
                                            <button
                                                key={reaction.type}
                                                onClick={(e) => handleReactToggle(e, reaction.type)}
                                                className={`reaction-option ${hasCurrentUserReacted === reaction.type ? 'active' : ''}`}
                                                aria-label={reaction.display}
                                                disabled={isLoading}
                                            >
                                                <FontAwesomeIcon icon={reaction.icon} />
                                                {reaction.display}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Botão de Comentários */}
                        <button
                            onClick={handleCommentsClick}
                            className="reel-interaction-button"
                            aria-label="Comentários"
                            disabled={isLoading}
                        >
                            <FontAwesomeIcon icon={faComment} />
                            <span>{reel.comentarios_count || 0}</span>
                        </button>

                        {/* Botão de Favorito */}
                        {currentUser && (
                            <button
                                onClick={handleFavoriteToggle}
                                className={`reel-interaction-button ${reel.has_current_user_favorited ? 'favorited' : ''}`}
                                disabled={isLoading}
                                aria-label={reel.has_current_user_favorited ? "Remover dos favoritos" : "Adicionar aos favoritos"}
                            >
                                <FontAwesomeIcon icon={reel.has_current_user_favorited ? faBookmarkSolid : faBookmarkRegular} />
                            </button>
                        )}
                    </div>

                    {/* Controles de Reprodução e Volume */}
                    <div className="reel-video-controls">
                        <button onClick={togglePlayPause} className="reel-control-button" aria-label={isPlaying ? "Pausar vídeo" : "Reproduzir vídeo"}>
                            <FontAwesomeIcon icon={isPlaying ? faPause : faPlay} />
                        </button>
                        <button onClick={toggleMute} className="reel-control-button" aria-label={isMuted ? "Desmutar vídeo" : "Mutar vídeo"}>
                            <FontAwesomeIcon icon={isMuted ? faVolumeMute : faVolumeUp} />
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
});

ReelViewer.propTypes = {
    reel: PropTypes.shape({
        id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
        type: PropTypes.string, // 'publicacao'
        video_url: PropTypes.string,
        video_thumbnail: PropTypes.string,
        texto: PropTypes.string,
        data_publicacao: PropTypes.string,
        autor: PropTypes.shape({
            id: PropTypes.number,
            username: PropTypes.string,
            avatar_url: PropTypes.string,
            is_following: PropTypes.bool
        }),
        has_current_user_liked: PropTypes.bool,
        has_current_user_favorited: PropTypes.bool,
        adoros_count: PropTypes.number,
        comentarios_count: PropTypes.number,
        reacoes_culinarias_counts: PropTypes.objectOf(PropTypes.number),
        has_current_user_reacted: PropTypes.string
    }).isRequired,
    currentUser: PropTypes.object,
    isActive: PropTypes.bool.isRequired, // Define se este reel está visível na tela
    onLike: PropTypes.func.isRequired,
    onFavorite: PropTypes.func.isRequired,
    onShowComments: PropTypes.func.isRequired,
    onFollowToggle: PropTypes.func.isRequired,
    onReact: PropTypes.func.isRequired,
    onNavigateToProfile: PropTypes.func.isRequired,
    onHashtagClick: PropTypes.func.isRequired,
    showToast: PropTypes.func.isRequired
};

export default ReelViewer;