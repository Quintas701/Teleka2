/* Para: src/FeedItem.js */
import React, { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import PropTypes from 'prop-types';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faHeart as faHeartSolid, faComment, faBookmark as faBookmarkSolid, faChevronLeft,
  faChevronRight, faEllipsisH, faEdit, faTrashAlt, faUserPlus, faUserCheck,
  faEyeSlash, faEye, faUtensils, faVideo, faImage
} from '@fortawesome/free-solid-svg-icons';
import { faHeart as faHeartRegular, faBookmark as faBookmarkRegular } from '@fortawesome/free-regular-svg-icons';
import { REACTION_TYPES } from './constants';
import { parseErrorMessage } from './utils/errorParser';
import { useInteraction } from './context/InteractionContext';
import LoadingSpinner from './components/LoadingSpinner';
import ErrorMessage from './components/ErrorMessage';
import { API_BASE_URL } from './config';

/* =======================================================================
   Utilitário para formatar datas (com fallbacks)
======================================================================= */
const formatPostDate = (dateString) => {
  if (!dateString) return '';
  const options = {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  };
  return new Date(dateString).toLocaleDateString('pt-PT', options);
};

/* =======================================================================
   Torna URL absoluta com base no backend
======================================================================= */
const absolutize = (url) => {
  if (!url) return url;
  if (/^https?:\/\//i.test(url)) return url;
  const path = url.startsWith('/') ? url : `/${url}`;
  return `${API_BASE_URL}${path}`;
};

const FeedItem = React.memo(({
  item,
  currentUser,
  onModerateGroupContent,
  isGroupContentModerator,
  onEdit,           // opcional (passado de cima)
  onDelete,         // opcional (passado de cima)
}) => {
  const {
    onLike,
    onFavorite,
    onShowComments,
    onFollowToggle,
    onNavigateToProfile,
    onShowPostDetail,
    onHashtagClick,
    onReact,
    showToast,
  } = useInteraction();

  // ===== Deriva id e model com fallbacks seguros =====
  const objectId = useMemo(() => item?.id ?? item?.object_id ?? null, [item]);
  const modelName = useMemo(() => (item?.type || '').trim() || 'publicacao', [item?.type]);

  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [showOptionsMenu, setShowOptionsMenu] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [showReactionPicker, setShowReactionPicker] = useState(false);

  // ====== ESTADO LOCAL OTIMISTA (sincroniza com props) ======
  const [liked, setLiked] = useState(!!item?.has_current_user_liked);
  const [favorited, setFavorited] = useState(!!item?.has_current_user_favorited);
  const [reacted, setReacted] = useState(item?.has_current_user_reacted || '');
  const initialLikeCount = Number(
    item?.adoros_count ?? item?.likes_count ?? item?.like_count ?? 0
  );
  const initialCommentCount = Number(
    item?.comentarios_count ?? item?.comments_count ?? item?.comment_count ?? item?.num_comments ?? 0
  );
  const [likeCount, setLikeCount] = useState(initialLikeCount);
  const [commentCount, setCommentCount] = useState(initialCommentCount);

  // Totais de reações mantidos localmente (com cache)
  const [reactionCounts, setReactionCounts] = useState(() => ({ ...(item?.reacoes_culinarias_counts || {}) }));

  // Follow autor/estabelecimento/grupo
  const [isFollowingAuthor, setIsFollowingAuthor] = useState(
    !!(item?.autor?.is_following || item?.estabelecimento?.is_following || item?.grupo?.is_following)
  );

  const optionsMenuRef = useRef(null);
  const carouselRef = useRef(null);
  const reactionPickerRef = useRef(null);
  const isDragging = useRef(false);
  const startX = useRef(0);

  /** Helpers para totais + cache */
  const sumCounts = useCallback(
    (counts) => Object.values(counts || {}).reduce((a, b) => a + Number(b || 0), 0),
    []
  );
  const rxCacheKey = useCallback(
    () => (objectId && modelName ? `rx:${modelName}:${objectId}` : null),
    [modelName, objectId]
  );
  const totalReactions = useMemo(() => sumCounts(reactionCounts), [reactionCounts, sumCounts]);

  /** Wrapper genérico p/ UX consistente ao chamar InteractionContext */
  const _handleInteractionApiCall = useCallback(async (actionType, runner) => {
    if (!currentUser) {
      showToast?.(`Você precisa estar logado para ${actionType}.`, 'info');
      return false;
    }
    setIsLoading(true);
    setError(null);
    try {
      const resp = await (typeof runner === 'function' ? runner() : Promise.resolve());
      return resp ?? true;
    } catch (err) {
      const errorMessage = parseErrorMessage(err);
      setError(`Erro ao ${actionType}: ${errorMessage}`);
      showToast?.(`Erro ao ${actionType}: ${errorMessage}`, 'error');
      console.error(`Error during ${actionType}:`, err);
      return false;
    } finally {
      setIsLoading(false);
    }
  }, [currentUser, showToast]);

  /* ======================== Sync com mudança de item ======================== */
  useEffect(() => {
    setLiked(!!item?.has_current_user_liked);
    setFavorited(!!item?.has_current_user_favorited);
    setReacted(item?.has_current_user_reacted || '');
    setLikeCount(Number(
      item?.adoros_count ?? item?.likes_count ?? item?.like_count ?? 0
    ));
    setCommentCount(Number(
      item?.comentarios_count ?? item?.comments_count ?? item?.comment_count ?? item?.num_comments ?? 0
    ));
    setReactionCounts({ ...(item?.reacoes_culinarias_counts || {}) });
    setIsFollowingAuthor(
      !!(item?.autor?.is_following || item?.estabelecimento?.is_following || item?.grupo?.is_following)
    );
    setCurrentImageIndex(0);
  }, [item?.id, item?.type]);

  // Hidratar contadores de reação a partir do cache se o backend não mandar
  useEffect(() => {
    const key = rxCacheKey();
    if (!key) return;
    try {
      const cached = JSON.parse(localStorage.getItem(key) || 'null');
      const incoming = sumCounts(item?.reacoes_culinarias_counts || {});
      if (cached?.counts && sumCounts(cached.counts) > 0 && incoming === 0) {
        setReactionCounts(cached.counts);
      }
    } catch {
      /* ignore */
    }
  }, [item?.id, item?.type, rxCacheKey, sumCounts]);

  /* ======================== Eventos globais: comentários ======================== */
  useEffect(() => {
    const onAdded = (e) => {
      const d = e?.detail || {};
      if (String(d.objectId) === String(objectId)) {
        setCommentCount((c) => c + 1);
      }
    };
    const onRemoved = (e) => {
      const d = e?.detail || {};
      if (String(d.objectId) === String(objectId)) {
        setCommentCount((c) => Math.max(0, c - 1));
      }
    };
    window.addEventListener('comment:added', onAdded);
    window.addEventListener('comment:removed', onRemoved);
    return () => {
      window.removeEventListener('comment:added', onAdded);
      window.removeEventListener('comment:removed', onRemoved);
    };
  }, [objectId]);

  /* ======================== Carousel ======================== */
  const navigateCarousel = useCallback((direction) => {
    if (!item?.imagens?.length || item.imagens.length <= 1) return;
    const totalImages = item.imagens.length;
    setCurrentImageIndex((prev) => {
      if (direction === 'next') {
        return (prev + 1) % totalImages;
      } else {
        return (prev - 1 + totalImages) % totalImages;
      }
    });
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
      if (diffX > 0) {
        navigateCarousel('next');
      } else {
        navigateCarousel('prev');
      }
    }
  }, [item?.imagens, navigateCarousel]);

  /* ======================== Texto com hashtags ======================== */
  const renderTextWithHashtags = useCallback((text) => {
    if (!text) return null;
    const parts = text.split(/(#\w+)/g);
    return parts.map((part, index) => (
      part.startsWith('#') && part.length > 1 ? (
        <span
          key={index}
          className="hashtag-link"
          onClick={(e) => {
            e.stopPropagation();
            onHashtagClick?.(part);
          }}
          role="button"
          tabIndex="0"
          aria-label={`Pesquisar hashtag ${part}`}
        >
          {part}
        </span>
      ) : <React.Fragment key={index}>{part}</React.Fragment>
    ));
  }, [onHashtagClick]);

  /* ======================== Navegação de perfil ======================== */
  const handleProfileClick = useCallback((e) => {
    e.stopPropagation();
    let userId = item?.autor?.id || item?.estabelecimento?.user?.id || item?.grupo?.creator?.id;
    if (userId) {
      onNavigateToProfile?.(userId);
    } else {
      showToast?.('Não foi possível identificar o perfil do autor.', 'error');
    }
  }, [onNavigateToProfile, showToast, item?.autor, item?.estabelecimento, item?.grupo]);

  /* ======================== Reações (otimista + cache) ======================== */
  const currentUserReactionIcon = reacted
    ? (REACTION_TYPES.find(r => r.type === reacted)?.icon || faHeartSolid)
    : faHeartRegular;

  const handleReactionClick = useCallback(async (e, pickedType) => {
    e.stopPropagation();
    if (!objectId || !pickedType) {
      showToast?.('Ação inválida: reação sem alvo ou tipo.', 'error');
      return;
    }

    const prev = reacted;
    const next = (prev === pickedType) ? '' : pickedType;

    // Otimista: alterna estado e ajusta contadores locais
    setReacted(next);
    setReactionCounts((c) => {
      const nc = { ...(c || {}) };
      if (prev) nc[prev] = Math.max(0, (nc[prev] || 0) - 1);
      if (next) nc[next] = (nc[next] || 0) + 1;
      return nc;
    });

    const actionLabel = prev === pickedType ? 'remover reação' : 'reagir';
    const resp = await _handleInteractionApiCall(actionLabel, async () => {
      // Espera-se (ideal) que retorne os contadores atualizados
      return await onReact?.(objectId, modelName, pickedType);
    });

    if (resp === false) {
      // Rollback
      setReacted(prev);
      setReactionCounts((c) => {
        const nc = { ...(c || {}) };
        if (next) nc[next] = Math.max(0, (nc[next] || 0) - 1);
        if (prev) nc[prev] = (nc[prev] || 0) + 1;
        return nc;
      });
    } else if (resp && resp.reacoes_culinarias_counts) {
      // Atualiza com os totais vindos do backend e grava cache
      setReactionCounts(resp.reacoes_culinarias_counts);
      const key = rxCacheKey();
      if (key) {
        try {
          localStorage.setItem(key, JSON.stringify({ counts: resp.reacoes_culinarias_counts, at: Date.now() }));
        } catch { /* ignore */ }
      }
    }
    setShowReactionPicker(false);
  }, [objectId, modelName, reacted, onReact, _handleInteractionApiCall, showToast, rxCacheKey]);

  /* ======================== Like / Favorite (otimista + rollback) ======================== */
  const handleLikeClick = useCallback(async (e) => {
    e.stopPropagation();
    if (!objectId) return;

    const prev = liked;
    setLiked(!prev);
    setLikeCount((c) => c + (prev ? -1 : 1));

    const ok = await _handleInteractionApiCall(
      prev ? 'descurtir' : 'curtir',
      () => onLike?.(objectId, modelName)
    );

    if (ok === false) {
      // rollback
      setLiked(prev);
      setLikeCount((c) => c + (prev ? 1 : -1));
    }
  }, [objectId, modelName, liked, onLike, _handleInteractionApiCall]);

  const handleFavoriteClick = useCallback(async (e) => {
    e.stopPropagation();
    if (!objectId) return;

    const prev = favorited;
    setFavorited(!prev);

    const ok = await _handleInteractionApiCall(prev ? 'desfavoritar' : 'favoritar', () =>
      onFavorite?.(objectId, modelName)
    );

    if (ok === false) {
      // rollback
      setFavorited(prev);
    }
  }, [objectId, modelName, favorited, onFavorite, _handleInteractionApiCall]);

  const handleCommentsClick = useCallback((e) => {
    e.stopPropagation();
    onShowComments?.(item);
  }, [onShowComments, item]);

  /* ======================== Opções ======================== */
  const handleEditClick = useCallback((e) => {
    e.stopPropagation();
    onEdit?.(item);
    setShowOptionsMenu(false);
  }, [onEdit, item]);

  const handleDeleteClick = useCallback(async (e) => {
    e.stopPropagation();
    if (window.confirm('Tem certeza que deseja ocultar este post?')) {
      await _handleInteractionApiCall('excluir post', async () => onDelete?.(objectId, modelName));
    }
    setShowOptionsMenu(false);
  }, [objectId, modelName, onDelete, _handleInteractionApiCall]);

  const handleFollowClick = useCallback(async (e) => {
    e.stopPropagation();

    // Descobre quem é o alvo do “seguir”
    let targetType = null;
    let targetId = null;

    if (item?.estabelecimento?.id) {
      targetType = 'establishment';
      targetId = item.estabelecimento.id;
    } else if (item?.autor?.id) {
      targetType = 'user';
      targetId = item.autor.id;
    } else if (item?.grupo?.id) {
      targetType = 'group';
      targetId = item.grupo.id;
    }

    if (!targetType || !targetId) {
      showToast?.('Não foi possível identificar quem seguir.', 'error');
      return;
    }

    const ok = await _handleInteractionApiCall(
      isFollowingAuthor ? 'deixar de seguir' : 'seguir',
      async () => onFollowToggle?.(targetType, targetId)
    );
    if (ok) setIsFollowingAuthor(prev => !prev);
  }, [item, onFollowToggle, _handleInteractionApiCall, showToast, isFollowingAuthor]);

  const toggleOptionsMenu = useCallback((e) => {
    e.stopPropagation();
    setShowOptionsMenu(prev => !prev);
  }, []);

  const toggleReactionPicker = useCallback((e) => {
    e.stopPropagation();
    setShowReactionPicker(prev => !prev);
  }, []);

  const handleHideContent = useCallback(async (e) => {
    e.stopPropagation();
    if (!currentUser || !isGroupContentModerator) {
      showToast?.('Você não tem permissão para ocultar conteúdo.', 'error');
      return;
    }
    if (window.confirm('Tem certeza que deseja ocultar este conteúdo?')) {
      await _handleInteractionApiCall('ocultar conteúdo', async () =>
        onModerateGroupContent?.(item?.grupo?.id, modelName, objectId, 'hide')
      );
    }
    setShowOptionsMenu(false);
  }, [currentUser, isGroupContentModerator, item?.grupo?.id, objectId, modelName, onModerateGroupContent, showToast, _handleInteractionApiCall]);

  const handleRestoreContent = useCallback(async (e) => {
    e.stopPropagation();
    if (!currentUser || !isGroupContentModerator) {
      showToast?.('Você não tem permissão para restaurar conteúdo.', 'error');
      return;
    }
    if (window.confirm('Tem certeza que deseja restaurar este conteúdo?')) {
      await _handleInteractionApiCall('restaurar conteúdo', async () =>
        onModerateGroupContent?.(item?.grupo?.id, modelName, objectId, 'restore')
      );
    }
    setShowOptionsMenu(false);
  }, [currentUser, isGroupContentModerator, item?.grupo?.id, objectId, modelName, onModerateGroupContent, showToast, _handleInteractionApiCall]);

  /* ======================== Click em todo o card ======================== */
  const handlePostClick = useCallback((e) => {
    const excludedClasses = [
      'hashtag-link', 'carousel-control', 'carousel-dots', 'post-action',
      'reaction-button', 'reaction-option', 'options-button',
      'options-menu button', 'step-media-content', 'step-description',
      'post-avatar', 'post-author-name',
      'follow-button', 'remove-photo-button', 'remove-file-button-small',
      'remove-selected-button'
    ];

    for (const className of excludedClasses) {
      if (e.target.classList.contains(className) || e.target.closest(`.${className}`)) {
        return;
      }
    }
    onShowPostDetail?.(item);
  }, [onShowPostDetail, item]);

  /* ======================== Render de Media ======================== */
  const renderMediaContent = useCallback(() => {
    if (item?.video_url) {
      return (
        <div className="post-media-content" onClick={handlePostClick}>
          <video
            controls
            src={absolutize(item.video_url)}
            className="post-media-video"
            playsInline
            loop
            preload="metadata"
            aria-label="Conteúdo de vídeo"
          />
        </div>
      );
    }

    if (item?.imagens?.length) {
      const currentImage = item.imagens[currentImageIndex];
      return (
        <div
          className="post-media-content"
          ref={carouselRef}
          onClick={handlePostClick}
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
              className="post-media-image"
              loading="lazy"
              aria-label="Imagem do carrossel"
              onError={(e) => { e.currentTarget.src = 'https://placehold.co/800x450?text=Imagem+indispon%C3%ADvel'; }}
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

    if (item?.image_url) {
      return (
        <div className="post-media-content" onClick={handlePostClick}>
          <img
            src={absolutize(item.image_url)}
            alt={item.titulo || 'Imagem da receita'}
            className="post-media-image"
            loading="lazy"
            aria-label="Imagem da receita"
            onError={(e) => { e.currentTarget.src = 'https://placehold.co/800x450?text=Imagem+indispon%C3%ADvel'; }}
          />
        </div>
      );
    }

    return null;
  }, [item, currentImageIndex, navigateCarousel, handlePostClick, handleTouchStart, handleTouchEnd]);

  /* ======================== Render detalhes ======================== */
  const renderDetailsContent = useCallback(() => {
    if (modelName === 'receita') {
      return (
        <div className="post-recipe-content">
          <h2 className="post-title">
            <FontAwesomeIcon icon={faUtensils} /> {item.titulo}
          </h2>
          {item.descricao && (
            <div className="post-section">
              <h3>Descrição</h3>
              <p>{renderTextWithHashtags(item.descricao)}</p>
            </div>
          )}
          <div className="post-section">
            <h3>Ingredientes</h3>
            <p style={{ whiteSpace: 'pre-wrap' }}>{renderTextWithHashtags(item.ingredientes)}</p>
          </div>
          {item.passos && item.passos.length > 0 && (
            <div className="post-section recipe-steps">
              <h3>Instruções (Passo a Passo)</h3>
              {item.passos.map(step => (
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
            {item.tempo_preparo_min && (
              <span><strong>Tempo de Preparo:</strong> {item.tempo_preparo_min} min</span>
            )}
            {item.tempo_cozimento_min && (
              <span><strong>Tempo de Cozimento:</strong> {item.tempo_cozimento_min} min</span>
            )}
            {item.rendimento && <span><strong>Rendimento:</strong> {item.rendimento}</span>}
            {item.dificuldade && <span><strong>Dificuldade:</strong> {item.dificuldade}</span>}
            {item.categoria && (
              <span><strong>Categoria:</strong> {renderTextWithHashtags(item.categoria)}</span>
            )}
          </div>
        </div>
      );
    } else if (modelName === 'publicacao') {
      return (
        <div className="post-publication-content">
          <p className="post-text">{renderTextWithHashtags(item.texto)}</p>
        </div>
      );
    }
    return null;
  }, [item, renderTextWithHashtags, modelName]);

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

  // Ocultações / validações rápidas
  if (!item || (!item.autor && !item.estabelecimento && !item.grupo)) {
    console.warn('FeedItem: Item sem proprietário definido não será renderizado:', item);
    return null;
  }
  if (['estabelecimento', 'user', 'grupo', 'contest', 'meal_plan', 'shopping_list', 'group_event'].includes(item.search_type || item.type)) {
    return null;
  }
  if (modelName === 'receita' && (!item.passos || item.passos.length === 0) && !item.ingredientes) {
    console.warn('FeedItem: Receita sem passos ou ingredientes não será renderizada:', item);
    return null;
  }

  const isAuthor = currentUser && item.autor && currentUser.id === item.autor.id;
  const isEstablishmentOwner = currentUser && item.estabelecimento && currentUser.id === item.estabelecimento.user?.id;
  const isGroupContentCreator = currentUser && item.grupo && currentUser.id === item.grupo.creator?.id;
  const isMyContent = isAuthor || isEstablishmentOwner || isGroupContentCreator;

  const displayAvatar = item.grupo?.photo_url || item.estabelecimento?.profile_picture_url || item.autor?.avatar_url;
  const displayUsername = item.grupo?.name || item.estabelecimento?.name || item.autor?.nome_completo || item.autor?.username;
  const initialForFallback = displayUsername?.charAt(0)?.toUpperCase() || 'U';

  // Fallbacks de data
  const displayDate = item.data_criacao || item.data_publicacao || item.created_at || item.created || item.timestamp || null;

  // Mostrar botão de like apenas se reações não estiverem ativas
  const reactionsEnabled = !!(Object.keys(item?.reacoes_culinarias_counts || {}).length || item?.has_current_user_reacted !== undefined);

  // Pode seguir? (usuário, estabelecimento ou grupo que não seja o próprio)
  const canFollow = currentUser && (
    (item?.autor?.id && currentUser.id !== item.autor.id) ||
    (item?.estabelecimento?.user?.id && currentUser.id !== item.estabelecimento.user.id) ||
    (item?.grupo?.creator?.id && currentUser.id !== item.grupo.creator.id)
  );

  return (
    <div
      className={`feed-item ${modelName}-item ${item.is_hidden_by_moderator ? 'moderated-hidden' : ''}`}
      role="article"
      aria-label={`Publicação ou Receita: ${item.titulo || item.texto?.substring(0, 50) || ''}`}
    >
      {isLoading && <LoadingSpinner overlay small text="Processando..." />}
      {error && (
        <ErrorMessage
          message={error}
          onRetry={() => setError(null)}
          small
        />
      )}

      {item.is_hidden_by_moderator && isGroupContentModerator && (
        <div className="moderation-badge">
          <FontAwesomeIcon icon={faEyeSlash} /> Conteúdo Oculto
        </div>
      )}

      <div className="post-header">
        <img
          src={displayAvatar ? absolutize(displayAvatar) : `https://placehold.co/40x40/cccccc/FFFFFF?text=${initialForFallback}`}
          alt={`Avatar de ${displayUsername}`}
          onClick={handleProfileClick}
          className="post-avatar"
          role="button"
          tabIndex="0"
          aria-label="Ver perfil do autor"
        />

        <div className="post-author-info">
          <h3 className="post-author-name" onClick={handleProfileClick}>
            {displayUsername}
          </h3>
          <span className="post-date">
            {formatPostDate(displayDate)}
          </span>
        </div>

        <div className="post-header-actions">
          {canFollow && (
            <button
              onClick={handleFollowClick}
              className={`follow-button ${isFollowingAuthor ? 'following' : ''}`}
              disabled={isLoading}
              aria-label={isFollowingAuthor ? 'Deixar de seguir' : 'Seguir'}
            >
              <FontAwesomeIcon icon={isFollowingAuthor ? faUserCheck : faUserPlus} />
              <span>{isFollowingAuthor ? 'Seguindo' : 'Seguir'}</span>
            </button>
          )}

          {(isMyContent || isGroupContentModerator) && (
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
                  {isMyContent && (
                    <>
                      {onEdit && (
                        <button onClick={handleEditClick} disabled={isLoading}>
                          <FontAwesomeIcon icon={faEdit} /> Editar
                        </button>
                      )}
                      {onDelete && (
                        <button onClick={handleDeleteClick} disabled={isLoading}>
                          <FontAwesomeIcon icon={faTrashAlt} /> Excluir (Ocultar)
                        </button>
                      )}
                    </>
                  )}

                  {isGroupContentModerator && item.grupo && (
                    item.is_hidden_by_moderator ? (
                      <button onClick={handleRestoreContent} disabled={isLoading}>
                        <FontAwesomeIcon icon={faEye} /> Restaurar Conteúdo
                      </button>
                    ) : (
                      <button onClick={handleHideContent} disabled={isLoading}>
                        <FontAwesomeIcon icon={faEyeSlash} /> Ocultar Conteúdo
                      </button>
                    )
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="post-content" onClick={handlePostClick}>
        {renderMediaContent()}
        <div className="post-text-content">
          {renderDetailsContent()}
        </div>
      </div>

      <div className="post-footer">
        <div className="post-actions">
          {currentUser && (
            <div className="reaction-container" ref={reactionPickerRef}>
              <button
                onClick={toggleReactionPicker}
                className={`post-action reaction-button ${reacted ? 'reacted' : ''}`}
                disabled={isLoading}
                aria-label={
                  reacted
                    ? `Reação: ${REACTION_TYPES.find(r => r.type === reacted)?.display}`
                    : 'Reagir ao post'
                }
              >
                <FontAwesomeIcon icon={currentUserReactionIcon} />
                {/* Mostra total de reações; fallback para 0 se não houver */}
                <span>{totalReactions || 0}</span>
              </button>

              {showReactionPicker && (
                <div className="reaction-picker-menu">
                  {REACTION_TYPES.map(reaction => (
                    <button
                      key={reaction.type}
                      onClick={(e) => handleReactionClick(e, reaction.type)}
                      className={`reaction-option ${reacted === reaction.type ? 'active' : ''}`}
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

          {/* Like só aparece se o sistema de reações NÃO estiver ativo */}
          {!reactionsEnabled && (
            <button
              onClick={handleLikeClick}
              className="post-action like-button"
              disabled={isLoading}
              aria-label={liked ? 'Descurtir' : 'Curtir'}
            >
              <FontAwesomeIcon icon={liked ? faHeartSolid : faHeartRegular} />
              <span>{likeCount}</span>
            </button>
          )}

          <button
            onClick={handleCommentsClick}
            className="post-action comment-button"
            disabled={isLoading}
            aria-label="Ver comentários"
          >
            <FontAwesomeIcon icon={faComment} />
            <span>{commentCount}</span>
          </button>

          {currentUser && (
            <button
              onClick={handleFavoriteClick}
              className={`post-action favorite-button ${favorited ? 'favorited' : ''}`}
              disabled={isLoading}
              aria-label={favorited ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
            >
              <FontAwesomeIcon icon={favorited ? faBookmarkSolid : faBookmarkRegular} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
});

FeedItem.propTypes = {
  item: PropTypes.shape({
    id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    object_id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    type: PropTypes.oneOf(['receita', 'publicacao']),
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
    autor: PropTypes.shape({
      id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
      username: PropTypes.string,
      nome_completo: PropTypes.string,
      avatar_url: PropTypes.string,
      is_following: PropTypes.bool
    }),
    estabelecimento: PropTypes.shape({
      id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
      name: PropTypes.string,
      profile_picture_url: PropTypes.string,
      user: PropTypes.shape({
        id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
      })
    }),
    grupo: PropTypes.shape({
      id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
      name: PropTypes.string,
      photo_url: PropTypes.string,
      creator: PropTypes.shape({
        id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
      }),
      current_user_membership: PropTypes.arrayOf(PropTypes.object),
    }),
    data_criacao: PropTypes.string,
    data_publicacao: PropTypes.string,
    created_at: PropTypes.string,
    created: PropTypes.string,
    timestamp: PropTypes.string,

    has_current_user_liked: PropTypes.bool,
    has_current_user_favorited: PropTypes.bool,
    comentarios_count: PropTypes.number,
    comments_count: PropTypes.number,
    comment_count: PropTypes.number,
    num_comments: PropTypes.number,

    reacoes_culinarias_counts: PropTypes.objectOf(PropTypes.number),
    has_current_user_reacted: PropTypes.string,
    search_type: PropTypes.string,
    is_hidden_by_moderator: PropTypes.bool,
  }).isRequired,
  currentUser: PropTypes.object,
  onEdit: PropTypes.func,
  onDelete: PropTypes.func,
  onModerateGroupContent: PropTypes.func,
  isGroupContentModerator: PropTypes.bool,
};

export default FeedItem;