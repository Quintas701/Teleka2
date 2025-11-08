// saborconecta_project/saborconecta_frontend/src/CommentsModal.js

import React, { useState, useEffect, useCallback, useRef } from 'react';
import PropTypes from 'prop-types';

import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faReply,
  faTimes,
  faEdit,
  faTrashAlt,
  faComment,
} from '@fortawesome/free-solid-svg-icons';
import { faHeart as faHeartRegular } from '@fortawesome/free-regular-svg-icons';
import { faHeart as faHeartSolid } from '@fortawesome/free-solid-svg-icons';

import LoadingSpinner from './components/LoadingSpinner';
import ErrorMessage from './components/ErrorMessage';
import EmptyState from './components/EmptyState';

import { apiService } from './services/api';
import { parseErrorMessage } from './utils/errorParser';
import { API_BASE_URL } from './config';

/* =============================== Utils =============================== */

const formatCommentDate = (dateString) => {
  if (!dateString) return '';
  const options = {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  };
  return new Date(dateString).toLocaleString('pt-PT', options);
};

// Converte lista plana -> árvore (respostas aninhadas)
const buildThread = (flatList) => {
  const byId = Object.create(null);
  flatList.forEach((c) => {
    byId[c.id] = { ...c, nested_replies: [] };
  });

  const roots = [];
  flatList.forEach((c) => {
    const parentId = c.parent_comment;
    if (parentId && byId[parentId]) {
      byId[parentId].nested_replies.push(byId[c.id]);
    } else {
      roots.push(byId[c.id]);
    }
  });

  const sortRec = (arr) =>
    arr
      .sort((a, b) => new Date(a.data_criacao || a.created_at) - new Date(b.data_criacao || b.created_at))
      .map((n) => ({ ...n, nested_replies: sortRec(n.nested_replies || []) }));

  return sortRec(roots);
};

// Extrai modelo e id do item recebido
const extractModelAndId = (item) => {
  if (!item) return { model: null, id: null };
  // 'type' pode ser 'publicacao', 'receita', etc.
  const model = item.type || item.model || item.modelo || null;
  const id = item.id ?? item.pk ?? null;
  return { model, id };
};

// Absolutiza URLs relativas (ex.: avatars)
const absolutize = (url) => {
  if (!url) return url;
  if (/^https?:\/\//i.test(url)) return url;
  const path = url.startsWith('/') ? url : `/${url}`;
  return `${API_BASE_URL}${path}`;
};

/* ========================= CommentItemDisplay ========================= */

const CommentItemDisplay = React.memo(function CommentItemDisplay({
  comment,
  currentUser,
  onAddReply,
  onLikeComment,
  onNavigateToProfile,
  onUpdateComment,
  onDeleteComment,
  showToast,
}) {
  const [replyText, setReplyText] = useState('');
  const [showReplyForm, setShowReplyForm] = useState(false);
  const [showReplies, setShowReplies] = useState(false);
  const [isEditing, setIsEditing] = useState(false);

  // compat: servidor pode enviar 'texto' ou 'text'
  const initialText = comment.texto ?? comment.text ?? '';
  const [editedText, setEditedText] = useState(initialText);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const replyInputRef = useRef(null);

  const isCommentLiked = !!comment?.has_current_user_liked;

  // Autor do comentário: preferir `actor`, cair para `utilizador` ou `user`
  const userObj = comment?.actor || comment?.utilizador || comment?.user || {};
  const isMyComment = currentUser?.id && userObj?.id && currentUser.id === userObj.id;

  const handleReplySubmit = useCallback(async () => {
    if (!replyText.trim()) {
      showToast('A resposta não pode ser vazia.', 'info');
      return;
    }
    if (!currentUser) {
      showToast('Você precisa estar logado para responder.', 'info');
      return;
    }

    setIsSubmitting(true);
    try {
      await onAddReply(replyText, comment.id);
      setReplyText('');
      setShowReplyForm(false);
      setShowReplies(true);
      showToast('Resposta adicionada!', 'success');
    } catch (err) {
      const errorMessage = parseErrorMessage(err);
      showToast(`Erro ao responder: ${errorMessage}`, 'error');
    } finally {
      setIsSubmitting(false);
    }
  }, [replyText, currentUser, onAddReply, comment?.id, showToast]);

  const handleLikeClick = useCallback(async () => {
    if (!currentUser) {
      showToast('Você precisa estar logado para interagir.', 'info');
      return;
    }
    await onLikeComment(comment.id, 'comentario', isCommentLiked);
  }, [currentUser, onLikeComment, comment?.id, isCommentLiked, showToast]);

  const handleProfileClick = useCallback(() => {
    if (userObj?.id) onNavigateToProfile?.(userObj.id);
  }, [userObj?.id, onNavigateToProfile]);

  const handleSaveEdit = useCallback(async () => {
    if (!editedText.trim()) {
      showToast('O comentário não pode ser vazio.', 'info');
      return;
    }
    setIsSubmitting(true);
    try {
      await onUpdateComment(comment.id, editedText);
      setIsEditing(false);
      showToast('Comentário atualizado!', 'success');
    } catch (err) {
      const errorMessage = parseErrorMessage(err);
      showToast(`Erro ao editar comentário: ${errorMessage}`, 'error');
    } finally {
      setIsSubmitting(false);
    }
  }, [editedText, onUpdateComment, comment?.id, showToast]);

  const handleDeleteClick = useCallback(async () => {
    if (!window.confirm('Tem certeza que deseja apagar este comentário?')) return;

    setIsSubmitting(true);
    try {
      await onDeleteComment(comment.id);
      showToast('Comentário apagado.', 'success');
    } catch (err) {
      const errorMessage = parseErrorMessage(err);
      showToast(`Erro ao apagar comentário: ${errorMessage}`, 'error');
    } finally {
      setIsSubmitting(false);
    }
  }, [onDeleteComment, comment?.id, showToast]);

  useEffect(() => {
    if (showReplyForm && replyInputRef.current) {
      replyInputRef.current.focus();
    }
  }, [showReplyForm]);

  if (!userObj) return null;

  const userInitial =
    userObj.nome_completo?.charAt(0)?.toUpperCase() ||
    userObj.username?.charAt(0)?.toUpperCase() ||
    '?';

  const displayName = userObj.nome_completo || userObj.username || 'Utilizador';

  return (
    <div className={`comment-item ${isSubmitting ? 'comment-item--submitting' : ''}`}>
      <img
        src={absolutize(userObj.avatar_url) || `https://placehold.co/40x40/cccccc/FFFFFF?text=${userInitial}`}
        alt={`Avatar de ${displayName}`}
        className="comment-avatar"
        onClick={handleProfileClick}
        aria-label={`Ver perfil de ${displayName}`}
      />

      <div className="comment-content">
        <div className="comment-header">
          <span className="comment-author" onClick={handleProfileClick} aria-label={`Ver perfil de ${displayName}`}>
            {displayName}
          </span>
          <span className="comment-date">{formatCommentDate(comment.data_criacao || comment.created_at)}</span>
        </div>

        {isEditing ? (
          <div className="comment-edit-form">
            <textarea
              value={editedText}
              onChange={(e) => setEditedText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && e.ctrlKey) {
                  e.preventDefault();
                  handleSaveEdit();
                }
              }}
              aria-label="Editar comentário"
              autoFocus
              disabled={isSubmitting}
            />
            <div className="comment-edit-actions">
              <button
                onClick={handleSaveEdit}
                disabled={isSubmitting || !editedText.trim()}
                aria-label="Salvar edição"
              >
                {isSubmitting ? 'Salvando...' : 'Salvar'}
              </button>
              <button onClick={() => setIsEditing(false)} disabled={isSubmitting} aria-label="Cancelar edição">
                Cancelar
              </button>
            </div>
          </div>
        ) : (
          <p className="comment-text">{initialText}</p>
        )}

        <div className="comment-actions">
          {currentUser && (
            <>
              <button
                onClick={handleLikeClick}
                className={`comment-action like-button ${isCommentLiked ? 'liked' : ''}`}
                title={isCommentLiked ? 'Desgostar' : 'Gostar'}
                disabled={isSubmitting}
                aria-label={isCommentLiked ? 'Desgostar comentário' : 'Gostar comentário'}
              >
                <FontAwesomeIcon icon={isCommentLiked ? faHeartSolid : faHeartRegular} />
                {comment.adoros_count > 0 && <span>{comment.adoros_count}</span>}
              </button>

              <button
                onClick={() => setShowReplyForm((v) => !v)}
                title="Responder"
                disabled={isSubmitting}
                aria-label="Responder comentário"
              >
                <FontAwesomeIcon icon={faReply} /> Responder
              </button>
            </>
          )}

          {isMyComment && !isEditing && (
            <>
              <button onClick={() => setIsEditing(true)} title="Editar" disabled={isSubmitting} aria-label="Editar comentário">
                <FontAwesomeIcon icon={faEdit} /> Editar
              </button>
              <button onClick={handleDeleteClick} title="Apagar" disabled={isSubmitting} aria-label="Apagar comentário">
                <FontAwesomeIcon icon={faTrashAlt} /> Apagar
              </button>
            </>
          )}
        </div>

        {showReplyForm && (
          <div className="comment-reply-form">
            <input
              type="text"
              placeholder="Escreva uma resposta..."
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleReplySubmit();
                }
              }}
              ref={replyInputRef}
              disabled={isSubmitting}
              aria-label="Campo de resposta"
            />
            <button onClick={handleReplySubmit} disabled={isSubmitting || !replyText.trim()} aria-label="Comentar">
              {isSubmitting ? 'Enviando...' : 'Comentar'}
            </button>
          </div>
        )}

        {comment.nested_replies?.length > 0 && (
          <button
            onClick={() => setShowReplies((v) => !v)}
            className="view-replies-button"
            disabled={isSubmitting}
            aria-label={showReplies ? `Ocultar ${comment.nested_replies.length} respostas` : `Ver ${comment.nested_replies.length} respostas`}
          >
            <FontAwesomeIcon icon={faComment} />
            {showReplies ? ` Ocultar ${comment.nested_replies.length} respostas` : ` Ver ${comment.nested_replies.length} respostas`}
          </button>
        )}

        {showReplies && comment.nested_replies?.length > 0 && (
          <div className="comment-replies">
            {comment.nested_replies.map((reply) => (
              <CommentItemDisplay
                key={reply.id}
                comment={reply}
                currentUser={currentUser}
                onAddReply={onAddReply}
                onLikeComment={onLikeComment}
                onNavigateToProfile={onNavigateToProfile}
                onUpdateComment={onUpdateComment}
                onDeleteComment={onDeleteComment}
                showToast={showToast}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
});

CommentItemDisplay.propTypes = {
  comment: PropTypes.shape({
    id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
    texto: PropTypes.string,
    text: PropTypes.string,
    data_criacao: PropTypes.string,
    created_at: PropTypes.string,
    has_current_user_liked: PropTypes.bool,
    adoros_count: PropTypes.number,
    nested_replies: PropTypes.array,
    actor: PropTypes.shape({
      id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
      username: PropTypes.string,
      nome_completo: PropTypes.string,
      avatar_url: PropTypes.string,
    }),
    utilizador: PropTypes.object,
    user: PropTypes.object,
    parent_comment: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  }).isRequired,
  currentUser: PropTypes.object,
  onAddReply: PropTypes.func.isRequired,
  onLikeComment: PropTypes.func.isRequired,
  onNavigateToProfile: PropTypes.func,
  onUpdateComment: PropTypes.func.isRequired,
  onDeleteComment: PropTypes.func.isRequired,
  showToast: PropTypes.func.isRequired,
};

/* =============================== Modal =============================== */

function CommentsModal({ item, currentUser, onClose, onNavigateToProfile, onLike, showToast }) {
  const [comments, setComments] = useState([]);
  const [newCommentText, setNewCommentText] = useState('');
  const [loadingComments, setLoadingComments] = useState(true);
  const [error, setError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const commentsListRef = useRef(null);
  const commentInputRef = useRef(null);

  const { model: contentTypeModel, id: objectId } = extractModelAndId(item);

  // Fecha no ESC
  useEffect(() => {
    const onEsc = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [onClose]);

  // Carregar comentários
  const fetchComments = useCallback(async () => {
    setLoadingComments(true);
    setError(null);
    try {
      if (!contentTypeModel || !objectId) {
        setError('Dados do item para comentários incompletos.');
        setLoadingComments(false);
        return;
      }

      const page = await apiService.comments.fetchComments(contentTypeModel, objectId, 1);
      const fetched = Array.isArray(page?.results) ? page.results : Array.isArray(page) ? page : [];
      setComments(buildThread(fetched));
    } catch (err) {
      console.error('Erro ao carregar comentários:', err);
      setError('Não foi possível carregar os comentários. Tente novamente mais tarde.');
      showToast?.('Não foi possível carregar comentários.', 'error');
    } finally {
      setLoadingComments(false);
    }
  }, [contentTypeModel, objectId, showToast]);

  useEffect(() => {
    if (contentTypeModel && objectId) fetchComments();
  }, [fetchComments, contentTypeModel, objectId]);

  // Auto-scroll para o fim quando mudar a lista
  useEffect(() => {
    if (commentsListRef.current) {
      commentsListRef.current.scrollTop = commentsListRef.current.scrollHeight;
    }
  }, [comments]);

  // Ações
  const handleCommentAction = useCallback(
    async (action, payload) => {
      if (!currentUser) {
        showToast?.('Você precisa estar logado para esta ação.', 'info');
        return;
      }

      setIsSubmitting(true);
      try {
        if (action === 'add') {
          if (!payload.text.trim()) {
            showToast?.('O comentário não pode ser vazio.', 'info');
            return;
          }
          // Suporta criar resposta com parent_comment
          const content_type = await apiService.contentTypes.getIdByModel(contentTypeModel);
          const base = { content_type, object_id: objectId, text: payload.text };
          const body = payload.parentId ? { ...base, parent_comment: payload.parentId } : base;

          try {
            await apiService.POST('/comments/', body, true);
          } catch (e1) {
            // Fallback para PT + chave 'texto'
            const bodyPt = { ...body, texto: body.text };
            delete bodyPt.text;
            await apiService.POST('/comentarios/', bodyPt, true);
          }

          setNewCommentText('');
          // 🔔 Notifica Feed/Modal para somarem 1
          try { window.dispatchEvent(new CustomEvent('comment:added', { detail: { objectId } })); } catch {}
        } else if (action === 'update') {
          if (!payload.text.trim()) {
            showToast?.('O comentário não pode ser vazio.', 'info');
            return;
          }
          try {
            await apiService.PATCH(`/comments/${payload.id}/`, { text: payload.text }, true);
          } catch (e1) {
            await apiService.PATCH(`/comentarios/${payload.id}/`, { texto: payload.text }, true);
          }
        } else if (action === 'delete') {
          await apiService.comments.deleteComment(payload.id);
          // 🔔 Notifica Feed/Modal para subtraírem 1
          try { window.dispatchEvent(new CustomEvent('comment:removed', { detail: { objectId } })); } catch {}
        } else {
          throw new Error('Ação desconhecida');
        }

        await fetchComments();
      } catch (err) {
        console.error(`Erro ao ${action} comentário:`, err);
        const errorMessage = parseErrorMessage(err);
        showToast?.(`Erro: ${errorMessage}`, 'error');
      } finally {
        setIsSubmitting(false);
      }
    },
    [currentUser, contentTypeModel, objectId, fetchComments, showToast]
  );

  const handleAddComment = useCallback(
    (text, parentId = null) => handleCommentAction('add', { text, parentId }),
    [handleCommentAction]
  );

  const handleUpdateComment = useCallback(
    (id, text) => handleCommentAction('update', { id, text }),
    [handleCommentAction]
  );

  const handleDeleteComment = useCallback(
    (id) => handleCommentAction('delete', { id }),
    [handleCommentAction]
  );

  const handleLikeComment = useCallback(
    async (commentId, _commentType, hasLiked) => {
      // Padronizado: onLike(modelName, id, hasLiked)
      await onLike?.('comentario', commentId, hasLiked);
      await fetchComments();
    },
    [onLike, fetchComments]
  );

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleAddComment(newCommentText);
    }
  };

  if (!item || (!item.id && !item.pk)) return null;

  const itemTitle =
    item.titulo ||
    (item.texto || item.text || '')
      .substring(0, 30)
      .concat((item.texto || item.text || '').length > 30 ? '...' : '');

  return (
    <div
      className="comments-modal-overlay"
      onClick={(e) => e.target === e.currentTarget && onClose?.()}
      aria-label="Fechar modal de comentários"
      role="dialog"
      aria-modal="true"
    >
      <div className="comments-modal-content">
        <div className="comments-modal-header">
          <h3>Comentários</h3>
          {itemTitle && <small className="comments-item-title">{itemTitle}</small>}
          <button onClick={onClose} className="close-modal-button" aria-label="Fechar">
            <FontAwesomeIcon icon={faTimes} />
          </button>
        </div>

        {loadingComments ? (
          <LoadingSpinner text="A carregar comentários..." />
        ) : error ? (
          <ErrorMessage title="Erro ao carregar comentários" message={error} onRetry={fetchComments} />
        ) : comments.length === 0 ? (
          <EmptyState icon={faComment} title="Nenhum comentário ainda" message="Seja o primeiro a comentar!" />
        ) : (
          <div className="comments-list" ref={commentsListRef}>
            {comments.map((comment) => (
              <CommentItemDisplay
                key={comment.id}
                comment={comment}
                currentUser={currentUser}
                onAddReply={handleAddComment}
                onLikeComment={handleLikeComment}
                onNavigateToProfile={onNavigateToProfile}
                onUpdateComment={handleUpdateComment}
                onDeleteComment={handleDeleteComment}
                showToast={showToast}
              />
            ))}
          </div>
        )}

        {currentUser ? (
          <div className="comment-form">
            <input
              type="text"
              placeholder="Adicione um comentário..."
              value={newCommentText}
              onChange={(e) => setNewCommentText(e.target.value)}
              onKeyDown={handleKeyDown}
              ref={commentInputRef}
              disabled={isSubmitting}
              aria-label="Adicionar novo comentário"
            />
            <button
              onClick={() => handleAddComment(newCommentText)}
              disabled={isSubmitting || !newCommentText.trim()}
              aria-label={isSubmitting ? 'Enviando comentário...' : 'Comentar'}
            >
              {isSubmitting ? 'Enviando...' : 'Comentar'}
            </button>
          </div>
        ) : (
          <div className="comment-login-prompt">
            <p>Faça login para comentar.</p>
          </div>
        )}
      </div>
    </div>
  );
}

CommentsModal.propTypes = {
  item: PropTypes.shape({
    type: PropTypes.string,
    id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    pk: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    titulo: PropTypes.string,
    texto: PropTypes.string,
    text: PropTypes.string,
  }).isRequired,
  currentUser: PropTypes.object,
  onClose: PropTypes.func.isRequired,
  onNavigateToProfile: PropTypes.func,
  // onLike(modelName, id, hasLiked)
  onLike: PropTypes.func.isRequired,
  showToast: PropTypes.func.isRequired,
};

export default CommentsModal;

