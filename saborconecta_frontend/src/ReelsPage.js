// saborconecta_project/saborconecta_frontend/src/ReelsPage.js

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { apiService } from './services/api';
import PropTypes from 'prop-types';
import ReelViewer from './ReelViewer';
import LoadingSpinner from './components/LoadingSpinner';
import ErrorMessage from './components/ErrorMessage';
import EmptyState from './components/EmptyState';
import { parseErrorMessage } from './utils/errorParser';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faVideo, faArrowUp, faArrowDown } from '@fortawesome/free-solid-svg-icons';
import { useInteraction } from './context/InteractionContext'; // CORRIGIDO

function ReelsPage({ currentUser, showToast, ...interactionProps }) {
   const {
  onLike, onFavorite, onShowComments, onFollowToggle,
  onReact, onNavigateToProfile, onHashtagClick, onShowPostDetail
} = useInteraction();

    const [reels, setReels] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [activeIndex, setActiveIndex] = useState(0);
    const reelsContainerRef = useRef(null);

    const fetchReels = useCallback(async () => {
        if (!currentUser?.id) {
            setLoading(false);
            setError("Você precisa estar logado para ver os Reels.");
            return;
        }

        setLoading(true);
        setError(null);
        try {
            const data = await apiService.publicacoes.fetchList(`video_type=REEL`);
            const fetchedReels = (data.results || []).map(reel => ({
                ...reel,
                type: 'publicacao',
                adoros_count: Number(reel.adoros_count || 0),
                comentarios_count: Number(reel.comentarios_count || 0),
                has_current_user_liked: reel.has_current_user_liked || false,
                has_current_user_favorited: reel.has_current_user_favorited || false,
                reacoes_culinarias_counts: reel.reacoes_culinarias_counts || {},
                has_current_user_reacted: reel.has_current_user_reacted || null,
            }));
            setReels(fetchedReels);
        } catch (err) {
            console.error("Erro ao carregar Reels:", err);
            const errorMessage = parseErrorMessage(err);
            setError(`Não foi possível carregar os Reels: ${errorMessage}`);
            showToast(`Não foi possível carregar os Reels: ${errorMessage}`, "error");
        } finally {
            setLoading(false);
        }
    }, [currentUser, showToast]);

    useEffect(() => {
        fetchReels();
    }, [fetchReels]);

    useEffect(() => {
        const handleScroll = () => {
            if (reelsContainerRef.current) {
                const scrollY = reelsContainerRef.current.scrollTop;
                const itemHeight = reelsContainerRef.current.clientHeight;
                const newIndex = Math.round(scrollY / itemHeight);
                setActiveIndex(newIndex);
            }
        };

        const container = reelsContainerRef.current;
        if (container) {
            container.addEventListener('scroll', handleScroll);
            return () => container.removeEventListener('scroll', handleScroll);
        }
    }, []);

    if (!currentUser) {
        return (
            <div className="main-middle">
                <EmptyState
                    icon={faVideo}
                    title="Acesso Restrito"
                    message="Faça login para ver os Reels!"
                />
            </div>
        );
    }

    if (loading) {
        return <LoadingSpinner text="Carregando Reels..." />;
    }
    if (error) {
        return <ErrorMessage title="Erro ao Carregar" message={error} onRetry={fetchReels} />;
    }

    if (reels.length === 0) {
        return (
            <EmptyState
                icon={faVideo}
                title="Nenhum Reel encontrado"
                message="Parece que ainda não há Reels disponíveis para assistir. Que tal criar um?"
            />
        );
    }

    return (
        <div className="reels-page-container">
            <div className="reels-vertical-list" ref={reelsContainerRef}>
                {reels.map((reel, index) => (
                    <ReelViewer
                        key={reel.id}
                        reel={reel}
                        currentUser={currentUser}
                        isActive={index === activeIndex}
                        onLike={onLike}
                        onFavorite={onFavorite}
                        onShowComments={onShowComments}
                        onFollowToggle={onFollowToggle}
                        onReact={onReact}
                        onNavigateToProfile={onNavigateToProfile}
                        onHashtagClick={onHashtagClick}
                        onShowPostDetail={onShowPostDetail}
                        showToast={showToast}
                    />
                ))}
            </div>
        </div>
    );
}

ReelsPage.propTypes = {
    currentUser: PropTypes.object,
};

export default ReelsPage;
