// MessagingPage.jsx
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import PropTypes from 'prop-types';

import { apiService } from './services/api';
import './App.css';

import LoadingSpinner from './components/LoadingSpinner';
import ErrorMessage from './components/ErrorMessage';
import EmptyState from './components/EmptyState';
import ConversationList from './ConversationList';
import MessageArea from './MessageArea';
import CreateChatGroupModal from './CreateChatGroupModal';

import { parseErrorMessage } from './utils/errorParser';
import { useInteraction } from './context/InteractionContext';

const POLL_MS = 30000; // 30s para atualizar badge de não lidas

const MessagingPage = ({ currentUser }) => {
  const { showToast, actorContext } = useInteraction();

  const [conversations, setConversations] = useState([]);
  const [activeConversation, setActiveConversation] = useState(null);

  const [loadingConversations, setLoadingConversations] = useState(true);
  const [error, setError] = useState(null);
  const [showCreateChatGroupModal, setShowCreateChatGroupModal] = useState(false);

  const { conversationId } = useParams();
  const navigate = useNavigate();
  const pollRef = useRef(null);

  /* =========================================================
   * Helpers internos de atualização local (lista)
   * =======================================================*/
  const _zeroUnreadLocally = useCallback((convId) => {
    setConversations((prev) =>
      prev.map((c) =>
        String(c.id) === String(convId) ? { ...c, unread_count: 0 } : c
      )
    );
  }, []);

  const _bumpUnreadLocally = useCallback((convId, inc = 1) => {
    setConversations((prev) =>
      prev.map((c) =>
        String(c.id) === String(convId)
          ? { ...c, unread_count: Math.max(0, Number(c.unread_count || 0) + inc) }
          : c
      )
    );
  }, []);

  const _updateLastPreviewLocally = useCallback((convId, lastMessageText, tsISO) => {
    setConversations((prev) =>
      prev
        .map((c) =>
          String(c.id) === String(convId)
            ? {
                ...c,
                ultima_mensagem: c.ultima_mensagem
                  ? { ...c.ultima_mensagem, texto: lastMessageText, data_envio: tsISO || c.ultima_mensagem.data_envio }
                  : { texto: lastMessageText, data_envio: tsISO },
                data_atualizacao: tsISO || c.data_atualizacao,
              }
            : c
        )
        // opcional: ordenar por data_atualizacao desc
        .sort((a, b) => new Date(b.data_atualizacao || 0) - new Date(a.data_atualizacao || 0))
    );
  }, []);

  /* =========================================================
   * Badge global (header) – resumo de não lidas
   * =======================================================*/
  const dispatchUnreadSummary = useCallback(async () => {
    try {
      const summary = await apiService.conversas.unreadSummary();
      window.dispatchEvent(new CustomEvent('chat:unread-summary', { detail: summary }));
    } catch {
      // silencioso
    }
  }, []);

  /* =========================================================
   * Carregar conversas
   * =======================================================*/
  const fetchConversations = useCallback(async () => {
    if (!currentUser) {
      setLoadingConversations(false);
      setConversations([]);
      setActiveConversation(null);
      return;
    }
    setLoadingConversations(true);
    setError(null);
    try {
      const response = await apiService.conversas.fetchList();
      const fetched = response.results || [];
      setConversations(fetched);

      if (conversationId) {
        const found = fetched.find((c) => String(c.id) === String(conversationId));
        if (found) {
          setActiveConversation(found);
        } else {
          navigate('/messages', { replace: true });
          const fallback = fetched[0] || null;
          setActiveConversation(fallback);
          if (!fetched.length) {
            showToast('Sem conversas.', 'info');
          } else {
            showToast('Conversa não encontrada ou sem permissão.', 'error');
          }
        }
      } else {
        if (fetched.length) {
          setActiveConversation(fetched[0]);
          navigate(`/messages/${fetched[0].id}`, { replace: true });
        } else {
          setActiveConversation(null);
        }
      }
    } catch (err) {
      console.error('Erro ao buscar conversas:', err);
      const msg = parseErrorMessage(err);
      setError(`Não foi possível carregar conversas: ${msg}`);
      showToast('Não foi possível carregar conversas.', 'error');
    } finally {
      setLoadingConversations(false);
      dispatchUnreadSummary();
    }
  }, [currentUser, conversationId, navigate, showToast, dispatchUnreadSummary]);

  useEffect(() => {
    fetchConversations();
  }, [fetchConversations]);

  // URL mudou -> reposiciona conversa ativa
  useEffect(() => {
    if (!conversationId || conversations.length === 0) return;
    const found = conversations.find((c) => String(c.id) === String(conversationId));
    setActiveConversation(found || null);
  }, [conversationId, conversations]);

  /* =========================================================
   * Marcar como lida ao entrar na conversa
   * =======================================================*/
  useEffect(() => {
    const mark = async () => {
      if (!activeConversation?.id) return;
      try {
        await apiService.conversas.markRead(activeConversation.id);
        // Otimista: zera localmente
        _zeroUnreadLocally(activeConversation.id);
        // Atualiza o badge global
        dispatchUnreadSummary();
      } catch {
        // não bloquear UI
      }
    };
    mark();
  }, [activeConversation?.id, dispatchUnreadSummary, _zeroUnreadLocally]);

  /* =========================================================
   * Polling do badge global
   * =======================================================*/
  useEffect(() => {
    if (!currentUser) return;
    pollRef.current = setInterval(dispatchUnreadSummary, POLL_MS);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [currentUser, dispatchUnreadSummary]);

  /* =========================================================
   * Eventos vindos do MessageArea (WS)
   *  - chat:history        -> reidratar preview / ordenar lista
   *  - chat:read-ack       -> zera não lidas daquela conversa
   *  - chat:new-message    -> incrementa não lidas se não for a ativa
   *  - chat:update-last    -> atualiza preview (texto e timestamp)
   * =======================================================*/
  useEffect(() => {
    const onHistory = (e) => {
      const { conversaId, lastMessageText, tsISO } = e.detail || {};
      if (!conversaId) return;
      _updateLastPreviewLocally(conversaId, lastMessageText || '—', tsISO);
      // se for a ativa, garantimos não lidas = 0
      if (activeConversation && String(activeConversation.id) === String(conversaId)) {
        _zeroUnreadLocally(conversaId);
      }
    };

    const onReadAck = (e) => {
      const { conversaId } = e.detail || {};
      if (!conversaId) return;
      _zeroUnreadLocally(conversaId);
      dispatchUnreadSummary();
    };

    const onNewMessage = (e) => {
      const { conversaId, preview, tsISO, senderId } = e.detail || {};
      if (!conversaId) return;
      _updateLastPreviewLocally(conversaId, preview || 'Nova mensagem', tsISO);

      // Se a conversa não é a ativa, aumenta não lidas
      const isActive = activeConversation && String(activeConversation.id) === String(conversaId);
      if (!isActive) {
        _bumpUnreadLocally(conversaId, 1);
        dispatchUnreadSummary();
      } else {
        // ativa: marcar lida otimisticamente
        _zeroUnreadLocally(conversaId);
      }
    };

    const onUpdateLast = (e) => {
      const { conversaId, preview, tsISO } = e.detail || {};
      if (!conversaId) return;
      _updateLastPreviewLocally(conversaId, preview || '—', tsISO);
    };

    window.addEventListener('chat:history', onHistory);
    window.addEventListener('chat:read-ack', onReadAck);
    window.addEventListener('chat:new-message', onNewMessage);
    window.addEventListener('chat:update-last', onUpdateLast);

    return () => {
      window.removeEventListener('chat:history', onHistory);
      window.removeEventListener('chat:read-ack', onReadAck);
      window.removeEventListener('chat:new-message', onNewMessage);
      window.removeEventListener('chat:update-last', onUpdateLast);
    };
  }, [_bumpUnreadLocally, _updateLastPreviewLocally, _zeroUnreadLocally, activeConversation, dispatchUnreadSummary]);

  /* =========================================================
   * Handlers de UI
   * =======================================================*/
  const handleSelectConversation = useCallback(
    (conversa) => {
      if (!conversa) return;
      setActiveConversation(conversa);
      // Otimista: zera badge da selecionada
      _zeroUnreadLocally(conversa.id);
      navigate(`/messages/${conversa.id}`);
    },
    [_zeroUnreadLocally, navigate]
  );

  const handleStartNewConversation = useCallback(
    async (otherUserId) => {
      if (!currentUser?.token) {
        showToast('Você precisa estar logado para iniciar uma conversa.', 'info');
        return;
      }
      try {
        const newConversation = await apiService.conversas.startPrivateConversation(otherUserId, actorContext);
        showToast('Conversa iniciada!', 'success');

        await fetchConversations();
        setActiveConversation(newConversation);
        navigate(`/messages/${newConversation.id}`);
      } catch (err) {
        console.error('Erro ao iniciar conversa:', err);
        const errorMessage = parseErrorMessage(err);
        showToast(`Não foi possível iniciar conversa: ${errorMessage}`, 'error');
      }
    },
    [currentUser, actorContext, fetchConversations, navigate, showToast]
  );

  const handleCreateChatGroup = useCallback(
    async (chatData) => {
      if (!currentUser?.token) {
        showToast('Você precisa estar logado para criar um chat em grupo.', 'info');
        return;
      }
      try {
        const newConversation = await apiService.conversas.create(chatData);
        showToast(`Chat "${newConversation.name || 'Grupo'}" criado com sucesso!`, 'success');
        setShowCreateChatGroupModal(false);

        await fetchConversations();
        setActiveConversation(newConversation);
        navigate(`/messages/${newConversation.id}`);
      } catch (err) {
        console.error('Erro ao criar chat em grupo:', err);
        const errorMessage = parseErrorMessage(err);
        showToast(`Não foi possível criar o chat em grupo: ${errorMessage}`, 'error');
        throw err;
      }
    },
    [currentUser, fetchConversations, showToast, navigate]
  );

  if (!currentUser) {
    return (
      <div className="messaging-page">
        <EmptyState
          title="Acesso restrito"
          message="Faça login para acessar suas mensagens."
          icon="envelope"
        />
      </div>
    );
  }

  return (
    <div className="messaging-page">
      {/* Lado esquerdo: lista de conversas */}
      <ConversationList
        conversations={conversations}
        currentUser={currentUser}
        onSelectConversation={handleSelectConversation}
        selectedConversationId={activeConversation?.id}
        onOpenCreateChatGroupModal={() => setShowCreateChatGroupModal(true)}
        loading={loadingConversations}
        errorMsg={error}
      />

      {/* Lado direito: área de mensagens */}
      {activeConversation ? (
        <MessageArea
          key={activeConversation.id} // força re-mount -> reidrata histórico
          conversation={activeConversation}
          currentUser={currentUser}
          showToast={showToast}
          onStartNewConversation={handleStartNewConversation}
          // quando novas mensagens chegam (via ws), atualiza badge
          onMessagesUpdated={dispatchUnreadSummary}
        />
      ) : (
        <div className="message-area-empty">
          {loadingConversations ? (
            <LoadingSpinner text="Carregando conversas..." />
          ) : error ? (
            <ErrorMessage message={error} />
          ) : (
            <EmptyState
              title="Sem conversas"
              message="Selecione uma conversa ou inicie um novo chat."
              icon="comments"
            />
          )}
        </div>
      )}

      {showCreateChatGroupModal && (
        <CreateChatGroupModal
          currentUser={currentUser}
          onClose={() => setShowCreateChatGroupModal(false)}
          onCreateGroup={handleCreateChatGroup}
          showToast={showToast}
        />
      )}
    </div>
  );
};

MessagingPage.propTypes = {
  currentUser: PropTypes.object,
};

export default MessagingPage;
