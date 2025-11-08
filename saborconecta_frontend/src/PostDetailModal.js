// saborconecta_project/saborconecta_frontend/src/PostDetailModal.js

import React, { useState, useCallback, useEffect, useRef } from 'react';
import PropTypes from 'prop-types';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faTimes,
  faHeart as faHeartSolid,
  faComment,
  faBookmark as faBookmarkSolid,
  faChevronLeft,
  faChevronRight,
  faEllipsisH,
  faEdit,
  faTrashAlt,
  faEyeSlash,
  faEye,
  faUtensils,
  faVideo,
  faImage,
} from '@fortawesome/free-solid-svg-icons';
import { faHeart as faHeartRegular, faBookmark as faBookmarkRegular } from '@fortawesome/free-regular-svg-icons';

import LoadingSpinner from './components/LoadingSpinner';
import ErrorMessage from './components/ErrorMessage';
import EmptyState from './components/EmptyState';

import { REACTION_TYPES } from './constants';
import { apiService } from './services/api';
import { parseErrorMessage } from './utils/errorParser';
import { useInteraction } from './context/InteractionContext';
import { API_BASE_URL } from './config';

/* =======================================================================
   Helpers
======================================================================= */
const formatPostDate = (dateString) => {
  if (!dateString) return '';
  const options = { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' };
  return new Date(dateString).toLocaleDateString('pt-PT', options);
};

const absolutize = (url) => {
  if (!url) return url;
  if (/^https?:\/\//i.test(url)) return url;
  const path = url.startsWith('/') ? url : `/${url}`;
  return `${API_BASE_URL}${path}`;
};

const PostDetailModal = React.memo(function PostDetailModal({
  item: initialItem,
  currentUser,
  onClose,
  onDeletePost,
  onEditPost,
}) {
  const {
    onLike, onFavorite, onShowComments, onNavigateToProfile,
    onReact, onHashtagClick, showToast,
    onNavigateToEstablishment, onNavigateToGroup,
  } = useInteraction();

  const [item, setItem] = useState(initialItem);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isActing, setIsActing] = useState(false); // ações rápidas: like/react/fav
  const [error, setError] = useState(null);
  const [showOptionsMenu, setShowOptionsMenu] = useState(false);
  const [showReactionPicker, setShowReactionPicker] = useState(false);

  // Contadores de reações com cache local
  const [reactionCounts, setReactionCounts] = useState(() => ({ ...(initialItem?.reacoes_culinarias_counts || {}) }));

  const optionsMenuRef = useRef(null);
  const carouselRef = useRef(null);
  const reactionPickerRef = useRef(null);
  const isDragging = useRef(false);
  const startX = useRef(0);

  const sumCounts = useCallback(
    (counts) => Object.values(counts || {}).reduce((a, b) => a + Number(b || 0), 0),
    []
  );

  const rxCacheKey = useCallback(
    () => (item?.id && item?.type ? `rx:${item.type}:${item.id}` : null),
    [item?.id, item?.type]
  );

  const fetchItemDetails = useCallback(async (itemId, itemType) => {
    setIsLoading(true);
    setError(null);
    try {
      let data;
      if (itemType === 'receita') {
        data = await apiService.receitas.fetchDetail(itemId);
      } else if (itemType === 'publicacao') {
        data = await apiService.publicacoes.fetchDetail(itemId);
      } else {
        setError('Tipo de post não suportado para carregamento de detalhes.');
        setIsLoading(false);
        return;
      }

      if (!data) {
        setError('Detalhes do post não encontrados.');
      } else {
        const merged = { ...data, type: itemType };
        setItem(merged);
        setReactionCounts({ ...(merged?.reacoes_culinarias_counts || {}) });
      }
    } catch (err) {
      const errorMessage = parseErrorMessage(err);
      setError(`Erro ao carregar detalhes do post: ${errorMessage}`);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialItem && (initialItem.id || initialItem.pk) && initialItem.type) {
      setCurrentImageIndex(0);
      fetchItemDetails(initialItem.id || initialItem.pk, initialItem.type);
    } else {
      setError('Dados do post inválidos ou incompletos.');
      setIsLoading(false);
    }
  }, [initialItem, fetchItemDetails]);

  // Hidratar contadores a partir do cache se o endpoint de detalhe não enviou
  useEffect(() => {
    const key = rxCacheKey();
    if (!key) return;
    try {
      const cached = JSON.parse(localStorage.getItem(key) || 'null');
      const incoming = sumCounts(item?.reacoes_culinarias_counts || {});
      if (cached?.counts && sumCounts(cached.counts) > 0 && incoming === 0) {
        setReactionCounts(cached.counts);
        setItem((p) => ({ ...p, reacoes_culinarias_counts: cached.counts }));
      }
    } catch {
      /* ignore */
    }
  }, [item?.id, item?.type, rxCacheKey, sumCounts]);

  // Atualiza contagem de comentários em tempo real via eventos globais
  useEffect(() => {
    const onAdded = (e) => {
      const d = e?.detail || {};
      if (String(d.objectId) === String(item?.id)) {
        setItem((p) => ({ ...p, comentarios_count: Number(p?.comentarios_count || 0) + 1 }));
      }
    };
    const onRemoved = (e) => {
      const d = e?.detail || {};
      if (String(d.objectId) === String(item?.id)) {
        setItem((p) => ({ ...p, comentarios_count: Math.max(0, Number(p?.comentarios_count || 0) - 1) }));
      }
    };
    window.addEventListener('comment:added', onAdded);
    window.addEventListener('comment:removed', onRemoved);
    return () => {
      window.removeEventListener('comment:added', onAdded);
      window.removeEventListener('comment:removed', onRemoved);
    };
  }, [item?.id]);

  /* ======================== Navegação de perfil ======================== */
  const handleProfileClick = useCallback(() => {
    onClose();
    if (item?.estabelecimento?.id) {
      onNavigateToEstablishment?.(item.estabelecimento.id);
    } else if (item?.autor?.id) {
      onNavigateToProfile?.(item.autor.id);
    } else if (item?.grupo?.id) {
      onNavigateToGroup?.(item.grupo.id);
    } else {
      showToast('Não foi possível identificar o perfil do autor.', 'error');
    }
  }, [onClose, onNavigateToProfile, onNavigateToEstablishment, onNavigateToGroup, showToast, item]);

  /* ======================== Reações (otimista + rollback + cache) ======================== */
  const hasCurrentUserReacted = item?.has_current_user_reacted || '';
  const currentUserReactionIcon = hasCurrentUserReacted
    ? (REACTION_TYPES.find(r => r.type === hasCurrentUserReacted)?.icon || faHeartSolid)
    : faHeartRegular;

  const handleReactionClick = useCallback(async (e, pickedType) => {
    e.stopPropagation();
    if (!currentUser) {
      showToast('Você precisa estar logado para reagir a posts.', 'info');
      return;
    }
    if (!item?.id || !item?.type || !pickedType) return;

    const prev = item.has_current_user_reacted || '';
    const next = prev === pickedType ? '' : pickedType;

    // Otimista
    setItem((p) => {
      const prevCounts = { ...(p?.reacoes_culinarias_counts || {}) };
      if (prev) prevCounts[prev] = Math.max(0, (prevCounts[prev] || 0) - 1);
      if (next) prevCounts[next] = (prevCounts[next] || 0) + 1;
      return { ...p, has_current_user_reacted: next, reacoes_culinarias_counts: prevCounts };
    });
    setReactionCounts((c) => {
      const nc = { ...(c || {}) };
      if (prev) nc[prev] = Math.max(0, (nc[prev] || 0) - 1);
      if (next) nc[next] = (nc[next] || 0) + 1;
      return nc;
    });

    setIsActing(true);
    try {
      const resp = await onReact?.(item.id, item.type, pickedType);
      if (resp?.reacoes_culinarias_counts) {
        setItem((p) => ({ ...p, reacoes_culinarias_counts: resp.reacoes_culinarias_counts }));
        setReactionCounts(resp.reacoes_culinarias_counts);
        const key = rxCacheKey();
        if (key) {
          try {
            localStorage.setItem(key, JSON.stringify({ counts: resp.reacoes_culinarias_counts, at: Date.now() }));
          } catch { /* ignore */ }
        }
      }
      setShowReactionPicker(false);
    } catch (err) {
      const msg = parseErrorMessage(err);
      showToast(`Erro ao reagir: ${msg}`, 'error');
      // Rollback
      setItem((p) => {
        const prevCounts = { ...(p?.reacoes_culinarias_counts || {}) };
        if (next) prevCounts[next] = Math.max(0, (prevCounts[next] || 0) - 1);
        if (prev) prevCounts[prev] = (prevCounts[prev] || 0) + 1;
        return { ...p, has_current_user_reacted: prev, reacoes_culinarias_counts: prevCounts };
      });
      setReactionCounts((c) => {
        const nc = { ...(c || {}) };
        if (next) nc[next] = Math.max(0, (nc[next] || 0) - 1);
        if (prev) nc[prev] = (nc[prev] || 0) + 1;
        return nc;
      });
    } finally {
      setIsActing(false);
    }
  }, [currentUser, item, onReact, rxCacheKey, showToast]);

  /* ======================== Like (otimista + rollback) ======================== */
  const hasCurrentUserLiked = !!item?.has_current_user_liked;

  const handleLikeClick = useCallback(async () => {
    if (!currentUser) {
      showToast('Você precisa estar logado para curtir posts.', 'info');
      return;
    }
    if (!item?.id || !item?.type) return;

    const prev = !!item.has_current_user_liked;
    const delta = prev ? -1 : 1;

    // Otimista
    setItem((p) => ({
      ...p,
      has_current_user_liked: !prev,
      adoros_count: Math.max(0, Number(p?.adoros_count || 0) + delta),
    }));

    setIsActing(true);
    try {
      await onLike?.(item.id, item.type);
    } catch (err) {
      const msg = parseErrorMessage(err);
      showToast(`Erro ao ${prev ? 'descurtir' : 'curtir'}: ${msg}`, 'error');
      // Rollback
      setItem((p) => ({
        ...p,
        has_current_user_liked: prev,
        adoros_count: Math.max(0, Number(p?.adoros_count || 0) - delta),
      }));
    } finally {
      setIsActing(false);
    }
  }, [currentUser, item, onLike, showToast]);

  /* ======================== Favorito (otimista + rollback) ======================== */
  const hasCurrentUserFavorited = !!item?.has_current_user_favorited;

  const handleFavoriteClick = useCallback(async () => {
    if (!currentUser) {
      showToast('Você precisa estar logado para favoritar posts.', 'info');
      return;
    }
    if (!item?.id || !item?.type) return;

    const prev = !!item.has_current_user_favorited;

    // Otimista
    setItem((p) => ({ ...p, has_current_user_favorited: !prev }));

    setIsActing(true);
    try {
      await onFavorite?.(item.id, item.type);
    } catch (err) {
      const msg = parseErrorMessage(err);
      showToast(`Erro ao ${prev ? 'remover dos favoritos' : 'favoritar'}: ${msg}`, 'error');
      // Rollback
      setItem((p) => ({ ...p, has_current_user_favorited: prev }));
    } finally {
      setIsActing(false);
    }
  }, [currentUser, item, onFavorite, showToast]);

  /* ======================== Comentários ======================== */
  const handleShowCommentsClick = useCallback(() => {
    onClose();
    if (item) onShowComments?.(item);
  }, [onClose, onShowComments, item]);

  /* ======================== Carousel ======================== */
  const navigateCarousel = useCallback((direction) => {
    if (!item?.imagens || item.imagens.length <= 1) return;
    const totalImages = item.imagens.length;
    setCurrentImageIndex((prevIndex) => (direction === 'next' ? (prevIndex + 1) % totalImages : (prevIndex - 1 + totalImages) % totalImages));
  }, [item?.imagens]);

  const handleTouchStart = useCallback((e) => {
    if (item?.imagens?.length <= 1) return;
    isDragging.current = true;
    startX.current = e.touches[0].clientX;
  }, [item?.imagens]);

  const handleTouchEnd = useCallback((e) => {
    if (!isDragging.current || item?.imagens?.length <= 1) return;
    isDragging.current = false;
    const endX = e.changedTouches[0].clientX;
    const diffX = startX.current - endX;

    if (Math.abs(diffX) > 50) {
      navigateCarousel(diffX > 0 ? 'next' : 'prev');
    }
  }, [item?.imagens, navigateCarousel]);

  const renderTextWithHashtags = useCallback((text) => {
    if (!text) return null;
    const parts = text.split(/(#\w+)/g);
    return parts.map((part, index) =>
      part.startsWith('#') && part.length > 1 ? (
        <span
          key={index}
          className="hashtag-link"
          onClick={(e) => {
            e.stopPropagation();
            onHashtagClick?.(part);
          }}
          aria-label={`Pesquisar hashtag ${part}`}
        >
          {part}
        </span>
      ) : (
        <React.Fragment key={index}>{part}</React.Fragment>
      )
    );
  }, [onHashtagClick]);

  /* ======================== Opções / Edição / Exclusão ======================== */
  const handleDelete = useCallback(async () => {
    if (!currentUser || !item?.id || !item?.type) {
      showToast('Erro: Dados do post ou usuário ausentes para exclusão.', 'error');
      return;
    }
    if (window.confirm('Tem certeza que deseja excluir este post? Esta ação não pode ser desfeita.')) {
      setIsLoading(true);
      setError(null);
      try {
        await onDeletePost?.(item.id, item.type);
        onClose();
        showToast('Post excluído com sucesso!', 'success');
      } catch (err) {
        const errorMessage = parseErrorMessage(err);
        setError(`Erro ao excluir post: ${errorMessage}`);
        showToast(`Erro ao excluir post: ${errorMessage}`, 'error');
      } finally {
        setIsLoading(false);
      }
    }
  }, [currentUser, item, onDeletePost, onClose, showToast]);

  const handleEdit = useCallback(() => {
    if (!currentUser || !item) {
      showToast('Erro: Dados do post ou usuário ausentes para edição.', 'error');
      return;
    }
    onClose();
    onEditPost?.(item);
  }, [currentUser, item, onEditPost, onClose, showToast]);

  const toggleOptionsMenu = useCallback((e) => {
    e.stopPropagation();
    setShowOptionsMenu((p) => !p);
  }, []);

  const toggleReactionPicker = useCallback((e) => {
    e.stopPropagation();
    setShowReactionPicker((p) => !p);
  }, []);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (optionsMenuRef.current && !optionsMenuRef.current.contains(event.target)) {
        setShowOptionsMenu(false);
      }
      if (reactionPickerRef.current && !reactionPickerRef.current.contains(event.target)) {
        setShowReactionPicker(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  /* ======================== Render ======================== */
  if (!item || isLoading) {
    return (
      <div className="modal-overlay post-detail-modal-overlay">
        <button onClick={onClose} className="close-modal-button" aria-label="Fechar modal">
          <FontAwesomeIcon icon={faTimes} />
        </button>
        {error ? (
          <ErrorMessage
            title="Erro ao carregar post"
            message={error}
            onRetry={fetchItemDetails.bind(null, initialItem.id || initialItem.pk, initialItem.type)}
          />
        ) : (
          <LoadingSpinner text="Carregando detalhes do post..." />
        )}
      </div>
    );
  }

  if (item.type === 'receita' && (!item.passos || item.passos.length === 0) && !item.ingredientes) {
    return (
      <div className="modal-overlay post-detail-modal-overlay">
        <button onClick={onClose} className="close-modal-button" aria-label="Fechar modal">
          <FontAwesomeIcon icon={faTimes} />
        </button>
        <EmptyState title="Receita Incompleta" message="Esta receita não possui passos ou ingredientes para exibição." icon="utensils" />
      </div>
    );
  }

  const isAuthor = currentUser && item.autor && currentUser.id === item.autor.id;
  const isEstablishmentOwner = currentUser && item.estabelecimento && currentUser.id === item.estabelecimento.user?.id;
  const isGroupCreator = currentUser && item.grupo && currentUser.id === item.grupo.creator?.id;
  const isMyContent = isAuthor || isEstablishmentOwner || isGroupCreator;

  const displayAvatar = item.autor?.avatar_url || item.estabelecimento?.profile_picture_url || item.grupo?.photo_url;
  const displayUsername = item.autor?.nome_completo || item.autor?.username || item.estabelecimento?.name || item.grupo?.name;
  const initialForFallback = displayUsername?.charAt(0)?.toUpperCase() || 'U';

  const reactionsEnabled = !!(Object.keys(item?.reacoes_culinarias_counts || {}).length || item?.has_current_user_reacted !== undefined);
  const totalReactions = sumCounts(reactionCounts);

  const renderMedia = () => {
    if (item.video_url) {
      return (
        <div className="post-media-content">
          <video
            controls
            src={absolutize(item.video_url)}
            className="post-detail-video"
            playsInline
            loop
            preload="metadata"
            aria-label="Conteúdo de vídeo"
          />
        </div>
      );
    }
    if (item.type === 'publicacao' && item.imagens && item.imagens.length > 0) {
      const currentImage = item.imagens[currentImageIndex];
      return (
        <div
          className="post-media-carousel"
          ref={carouselRef}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          {item.imagens.length > 1 && (
            <>
              <button
                className="carousel-control prev"
                onClick={(e) => { e.stopPropagation(); navigateCarousel('prev'); }}
                aria-label="Imagem anterior"
              >
                <FontAwesomeIcon icon={faChevronLeft} />
              </button>
              <button
                className="carousel-control next"
                onClick={(e) => { e.stopPropagation(); navigateCarousel('next'); }}
                aria-label="Próxima imagem"
              >
                <FontAwesomeIcon icon={faChevronRight} />
              </button>
            </>
          )}
          {currentImage && (
            <img
              src={absolutize(currentImage.image_url)}
              alt={`Imagem ${currentImageIndex + 1} de ${item.imagens.length}`}
              className="post-detail-image"
              loading="lazy"
              aria-label="Imagem do carrossel"
            />
          )}
          {item.imagens.length > 1 && (
            <div className="carousel-dots" role="tablist">
              {item.imagens.map((_, idx) => (
                <button
                  key={idx}
                  className={`dot ${idx === currentImageIndex ? 'active' : ''}`}
                  onClick={(e) => { e.stopPropagation(); setCurrentImageIndex(idx); }}
                  aria-label={`Ir para imagem ${idx + 1}`}
                  role="tab"
                  aria-selected={idx === currentImageIndex}
                />
              ))}
            </div>
          )}
        </div>
      );
    }
    if (item.type === 'receita' && item.image_url) {
      return (
        <div className="post-media-content">
          <img
            src={absolutize(item.image_url)}
            alt={item.titulo || 'Imagem da Receita'}
            className="post-detail-image"
            loading="lazy"
            aria-label="Imagem da receita"
          />
        </div>
      );
    }
    return null;
  };

  const renderContentDetails = () => {
    const modalTitle =
      item.titulo || (item.texto?.substring(0, 30) || '') + ((item.texto?.length || 0) > 30 ? '...' : '');

    if (item.type === 'receita') {
      return (
        <div className="post-detail-recipe">
          <h2 className="post-detail-title" id="post-detail-title">{item.titulo}</h2>
          {item.descricao && (
            <div className="post-detail-section">
              <h3>Descrição</h3>
              <p>{renderTextWithHashtags(item.descricao)}</p>
            </div>
          )}
          <div className="post-detail-section">
            <h3>Ingredientes</h3>
            <p style={{ whiteSpace: 'pre-wrap' }}>{renderTextWithHashtags(item.ingredientes)}</p>
          </div>
          {item.passos && item.passos.length > 0 && (
            <div className="post-detail-section recipe-steps">
              <h3>Instruções (Passo a Passo)</h3>
              {item.passos.map((step) => (
                <div key={step.id || step.order} className="recipe-step-item-display">
                  <p className="step-order">Passo {step.order}</p>
                  <p className="step-description">{renderTextWithHashtags(step.description)}</p>
                  <div className="step-media-content">
                    {step.image_url && (
                      <span title="Imagem do passo">
                        <FontAwesomeIcon icon={faImage} style={{ marginRight: 6 }} />
                        <img src={absolutize(step.image_url)} alt={`Passo ${step.order}`} className="step-media-image" loading="lazy" />
                      </span>
                    )}
                    {step.video_url && (
                      <span title="Vídeo do passo">
                        <FontAwesomeIcon icon={faVideo} style={{ marginRight: 6 }} />
                        <video controls src={absolutize(step.video_url)} className="step-media-video" playsInline preload="metadata" />
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="recipe-meta">
            {item.tempo_preparo_min && <span><strong>Tempo de Preparo:</strong> {item.tempo_preparo_min} min</span>}
            {item.tempo_cozimento_min && <span><strong>Tempo de Cozimento:</strong> {item.tempo_cozimento_min} min</span>}
            {item.rendimento && <span><strong>Rendimento:</strong> {item.rendimento}</span>}
            {item.dificuldade && <span><strong>Dificuldade:</strong> {item.dificuldade}</span>}
            {item.categoria && <span><strong>Categoria:</strong> {renderTextWithHashtags(item.categoria)}</span>}
          </div>
        </div>
      );
    }

    if (item.type === 'publicacao') {
      return (
        <div className="post-detail-publication">
          <h2 className="post-detail-title" id="post-detail-title">{modalTitle}</h2>
          <p className="post-detail-text">{renderTextWithHashtags(item.texto)}</p>
        </div>
      );
    }

    return null;
  };

  return (
    <div
      className="modal-overlay post-detail-modal-overlay"
      onClick={(e) => e.target === e.currentTarget && onClose()}
      aria-modal="true"
      role="dialog"
      aria-labelledby="post-detail-title"
    >
      <div className="post-detail-modal-content">
        <button onClick={onClose} className="close-modal-button" aria-label="Fechar modal">
          <FontAwesomeIcon icon={faTimes} />
        </button>

        <div className="post-detail-container">
          <div className="post-detail-media">{renderMedia()}</div>

          <div className="post-detail-info">
            <div className="post-detail-header">
              <img
                src={displayAvatar ? absolutize(displayAvatar) : `https://placehold.co/50x50/cccccc/FFFFFF?text=${initialForFallback}`}
                alt={`Avatar de ${displayUsername}`}
                className="post-author-avatar"
                onClick={handleProfileClick}
                aria-label="Ver perfil do autor"
              />
              <div className="post-author-details">
                <span
                  className="post-author-username clickable-item"
                  onClick={handleProfileClick}
                  aria-label={`Ver perfil de ${displayUsername}`}
                >
                  {displayUsername}
                </span>
                <span className="post-date">
                  {formatPostDate(item.data_criacao || item.data_publicacao)}
                </span>
              </div>

              {isMyContent && (
                <div className="post-options" ref={optionsMenuRef}>
                  <button
                    className="options-button"
                    onClick={toggleOptionsMenu}
                    aria-label="Opções do post"
                    disabled={isLoading}
                  >
                    <FontAwesomeIcon icon={faEllipsisH} />
                  </button>

                  {showOptionsMenu && (
                    <div className="options-menu">
                      {onEditPost && (
                        <button onClick={handleEdit} disabled={isLoading}>
                          <FontAwesomeIcon icon={faEdit} /> Editar
                        </button>
                      )}
                      {onDeletePost && (
                        <button onClick={handleDelete} disabled={isLoading}>
                          <FontAwesomeIcon icon={faTrashAlt} /> Excluir
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="post-detail-body">{renderContentDetails()}</div>

            <div className="post-detail-actions">
              {currentUser && (
                <div className="reaction-container" ref={reactionPickerRef}>
                  <button
                    onClick={toggleReactionPicker}
                    className={`action-button reaction-button ${hasCurrentUserReacted ? 'reacted' : ''}`}
                    disabled={isLoading || isActing}
                    aria-label={
                      hasCurrentUserReacted
                        ? `Reação: ${REACTION_TYPES.find(r => r.type === hasCurrentUserReacted)?.display}`
                        : 'Reagir ao post'
                    }
                  >
                    <FontAwesomeIcon icon={currentUserReactionIcon} />
                    <span>{totalReactions}</span>
                  </button>

                  {showReactionPicker && (
                    <div className="reaction-picker-menu">
                      {REACTION_TYPES.map((reaction) => (
                        <button
                          key={reaction.type}
                          onClick={(e) => handleReactionClick(e, reaction.type)}
                          className={`reaction-option ${hasCurrentUserReacted === reaction.type ? 'active' : ''}`}
                          aria-label={reaction.display}
                          disabled={isLoading || isActing}
                        >
                          <FontAwesomeIcon icon={reaction.icon} />
                          {reaction.display}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Like aparece apenas se o sistema de reações não estiver ativo */}
              {!reactionsEnabled && (
                <button
                  onClick={handleLikeClick}
                  className="action-button like-button"
                  aria-label={hasCurrentUserLiked ? 'Descurtir' : 'Curtir'}
                  disabled={isLoading || isActing}
                >
                  <FontAwesomeIcon icon={hasCurrentUserLiked ? faHeartSolid : faHeartRegular} />
                  <span>{Number(item.adoros_count || 0)}</span>
                </button>
              )}

              <button
                onClick={handleShowCommentsClick}
                className="action-button comment-button"
                aria-label="Ver comentários"
                disabled={isLoading}
              >
                <FontAwesomeIcon icon={faComment} />
                <span>{Number(item.comentarios_count || 0)}</span>
              </button>

              {currentUser && (
                <button
                  onClick={handleFavoriteClick}
                  className={`action-button favorite-button ${hasCurrentUserFavorited ? 'favorited' : ''}`}
                  disabled={isLoading || isActing}
                  aria-label={hasCurrentUserFavorited ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
                >
                  <FontAwesomeIcon icon={hasCurrentUserFavorited ? faBookmarkSolid : faBookmarkRegular} />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});

PostDetailModal.propTypes = {
  item: PropTypes.shape({
    id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    pk: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    type: PropTypes.oneOf(['receita', 'publicacao']).isRequired,
    autor: PropTypes.shape({
      id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
      username: PropTypes.string,
      nome_completo: PropTypes.string,
      avatar_url: PropTypes.string,
    }),
    estabelecimento: PropTypes.shape({
      id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
      name: PropTypes.string,
      profile_picture_url: PropTypes.string,
      user: PropTypes.shape({
        id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
      }),
    }),
    grupo: PropTypes.shape({
      id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
      name: PropTypes.string,
      photo_url: PropTypes.string,
      creator: PropTypes.shape({
        id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
      }),
    }),
    titulo: PropTypes.string,
    texto: PropTypes.string,
    descricao: PropTypes.string,
    ingredientes: PropTypes.string,
    passos: PropTypes.arrayOf(PropTypes.shape({
      id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
      order: PropTypes.number.isRequired,
      description: PropTypes.string.isRequired,
      image_url: PropTypes.string,
      video_url: PropTypes.string,
    })),
    tempo_preparo_min: PropTypes.number,
    tempo_cozimento_min: PropTypes.number,
    rendimento: PropTypes.string,
    dificuldade: PropTypes.string,
    categoria: PropTypes.string,
    video_url: PropTypes.string,
    imagens: PropTypes.arrayOf(PropTypes.shape({
      image_url: PropTypes.string.isRequired
    })),
    image_url: PropTypes.string,
    data_criacao: PropTypes.string,
    data_publicacao: PropTypes.string,
    has_current_user_liked: PropTypes.bool,
    has_current_user_favorited: PropTypes.bool,
    adoros_count: PropTypes.number,
    comentarios_count: PropTypes.number,
    reacoes_culinarias_counts: PropTypes.objectOf(PropTypes.number),
    has_current_user_reacted: PropTypes.string,
  }).isRequired,
  currentUser: PropTypes.object,
  onClose: PropTypes.func.isRequired,
  onDeletePost: PropTypes.func,
  onEditPost: PropTypes.func,
};

export default PostDetailModal;

