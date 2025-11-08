// saborconecta_project/saborconecta_frontend/src/MessageArea.js
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { apiService } from './services/api';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faPaperPlane, faImage, faVideoCamera, faPhone, faFile, faTimesCircle
} from '@fortawesome/free-solid-svg-icons';

import LoadingSpinner from './components/LoadingSpinner';
import ErrorMessage from './components/ErrorMessage';
import EmptyState from './components/EmptyState';
import PropTypes from 'prop-types';
import { parseErrorMessage } from './utils/errorParser';
import { useInteraction } from './context/InteractionContext';
import { websocketService } from './services/websocketService';

function absolutize(url) {
  if (!url) return url;
  if (/^https?:\/\//i.test(url)) return url;
  const base = (window.__SC_RUNTIME__ && window.__SC_RUNTIME__.API_BASE_URL) || '';
  const apiRoot = base.replace(/\/api\/?$/, '');
  const path = url.startsWith('/') ? url : `/${url}`;
  return `${apiRoot}${path}`;
}

/** Normaliza qualquer payload de mensagem (API ou WS) para o formato único usado no render */
function normalizeMessage(raw) {
  if (!raw) return null;

  // remetente (suporta {remetente:{id,username}} ou campos soltos)
  const sender =
    raw.remetente && typeof raw.remetente === 'object'
      ? {
          id: raw.remetente.id ?? raw.remetente.user_id ?? raw.remetente_id ?? raw.sender_id ?? null,
          username:
            raw.remetente.username ??
            raw.remetente.nome_de_utilizador ??
            raw.remetente_username ??
            raw.sender_username ??
            '',
        }
      : {
          id: raw.remetente_id ?? raw.sender_id ?? (raw.sender?.id ?? null),
          username: raw.remetente_username ?? raw.sender_username ?? (raw.sender?.username ?? ''),
        };

  // tipo (TEXTO/IMAGEM/VIDEO/AUDIO/ARQUIVO)
  let tipo =
    (raw.tipo_mensagem || raw.media_type || '').toString().toUpperCase();
  if (!tipo) {
    // inferência simples
    if (raw.arquivo || raw.file_url || raw.arquivo_url) tipo = 'ARQUIVO';
    else tipo = 'TEXTO';
  }

  // url de arquivo
  const fileUrl = raw.arquivo_url || raw.file_url || raw.arquivo;
  const arquivo = fileUrl ? absolutize(fileUrl) : null;

  // texto vs caption/message
  const texto = raw.texto ?? raw.message ?? '';
  const legenda = raw.legenda ?? raw.caption ?? '';

  // data
  const data_envio = raw.data_envio || raw.created_at || raw.timestamp || new Date().toISOString();

  // id
  const id = raw.id ?? raw.message_id ?? `${sender.id || 'u'}-${data_envio}`;

  return {
    id,
    remetente: sender,
    texto,
    legenda,
    tipo_mensagem: tipo,
    arquivo,
    data_envio,
    lida: !!raw.lida,
  };
}

function MessageArea({ conversation, currentUser, onMessagesUpdated }) {
  const { showToast, onNavigateToProfile } = useInteraction();

  const [messages, setMessages] = useState([]);
  const [newMessageText, setNewMessageText] = useState('');
  const [loadingMessages, setLoadingMessages] = useState(true);
  const [error, setError] = useState(null);

  const [hasMoreMessages, setHasMoreMessages] = useState(true);
  const [page, setPage] = useState(1);

  const [typingUsers, setTypingUsers] = useState({});
  const [wsReady, setWsReady] = useState(false);

  const messagesBoxRef = useRef(null);
  const messagesEndRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const fileInputRef = useRef(null);
  const fetchingOlderRef = useRef(false);

  // Mídia
  const [mediaFile, setMediaFile] = useState(null);
  const [mediaCaption, setMediaCaption] = useState('');
  const [isUploading, setIsUploading] = useState(false);

  // ===== WebSocket handlers =====
  const handleWebSocketEvent = useCallback((eventName, data) => {
    if (eventName === 'open') {
      setWsReady(true);
      return;
    }
    if (eventName === 'close' || eventName === 'error') {
      setWsReady(false);
      return;
    }
    if (eventName === 'message') {
      if (data?.type === 'chat_message') {
        // Normaliza payload -> adiciona mensagem recebida
        const normalized = normalizeMessage({
          message_id: data.message_id,
          sender_id: data.sender_id,
          sender_username: data.sender_username,
          data_envio: data.data_envio,
          tipo_mensagem: data.tipo_mensagem,
          message: data.message,
          file_url: data.file_url,
          caption: data.caption,
          lida: false,
        });
        if (normalized) {
          setMessages(prev => [...prev, normalized]);
        }

        // apaga indicador de digitação do remetente
        setTypingUsers(prev => {
          const cloned = { ...prev };
          delete cloned[data.sender_id];
          return cloned;
        });

        // scroll suave ao final se já está quase no fim
        requestAnimationFrame(() => {
          const box = messagesBoxRef.current;
          if (!box) return;
          const distanceToBottom = box.scrollHeight - (box.scrollTop + box.clientHeight);
          if (distanceToBottom < 120) {
            messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
          }
        });

        // dispara para atualizar badges de não lidas no Header
        onMessagesUpdated?.();
      } else if (data?.type === 'typing_status') {
        if (String(data.sender_id) !== String(currentUser?.id)) {
          setTypingUsers(prev => ({ ...prev, [data.sender_id]: !!data.typing }));
        }
      }
    }
  }, [currentUser?.id, onMessagesUpdated]);

  // Conectar / desconectar WS
  useEffect(() => {
    if (!conversation?.id || !currentUser?.token) return;

    websocketService.connectToConversation(conversation.id, currentUser.token);
    const remove = websocketService.addListener(handleWebSocketEvent);

    return () => {
      remove();
      websocketService.disconnect();
    };
  }, [conversation?.id, currentUser?.token, handleWebSocketEvent]);

  // ===== Fetch inicial + reset ao trocar de conversa =====
  const fetchMessages = useCallback(
    async (pageToFetch = 1) => {
      if (!conversation?.id) {
        setMessages([]);
        setLoadingMessages(false);
        setHasMoreMessages(false);
        setPage(1);
        return;
      }

      if (pageToFetch > 1) fetchingOlderRef.current = true;
      setError(null);
      if (pageToFetch === 1) setLoadingMessages(true);

      try {
        const resp = await apiService.messaging.fetchMessages(conversation.id, pageToFetch);
        const rawList = resp.results || []; // esperando {results, next}
        const newList = rawList.map(normalizeMessage).filter(Boolean);

        setMessages(prev =>
          pageToFetch === 1
            ? newList
            : [
                // insere no topo sem duplicar
                ...newList.filter(nm => !prev.some(pm => String(pm.id) === String(nm.id))),
                ...prev
              ]
        );

        setHasMoreMessages(!!resp.next);
        setPage(pageToFetch);

        if (pageToFetch === 1) {
          // vai ao final após carregar a primeira página
          setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'auto' }), 50);
        } else {
          // preserva posição ao injetar no topo
          const box = messagesBoxRef.current;
          if (box) {
            const prevHeight = box.scrollHeight;
            setTimeout(() => {
              const diff = box.scrollHeight - prevHeight;
              box.scrollTop = box.scrollTop + diff;
            }, 0);
          }
        }
      } catch (err) {
        const msg = parseErrorMessage(err);
        setError(`Erro ao buscar mensagens: ${msg}`);
        showToast(`Erro ao buscar mensagens: ${msg}`, 'error');
      } finally {
        setLoadingMessages(false);
        fetchingOlderRef.current = false;
      }
    },
    [conversation?.id, showToast]
  );

  // reset quando muda conversa
  useEffect(() => {
    setMessages([]);
    setPage(1);
    setHasMoreMessages(true);
    fetchMessages(1);
  }, [conversation?.id, fetchMessages]);

  // ===== Scroll infinito ao topo para carregar mais =====
  useEffect(() => {
    const box = messagesBoxRef.current;
    if (!box) return;

    const onScroll = () => {
      if (fetchingOlderRef.current || !hasMoreMessages) return;
      if (box.scrollTop <= 0) {
        fetchMessages(page + 1);
      }
    };

    box.addEventListener('scroll', onScroll);
    return () => box.removeEventListener('scroll', onScroll);
  }, [fetchMessages, hasMoreMessages, page]);

  // ===== Typing =====
  const handleTyping = useCallback((e) => {
    setNewMessageText(e.target.value);
    if (!websocketService.isOpen()) return;

    websocketService.setTyping(true);
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      websocketService.setTyping(false);
      typingTimeoutRef.current = null;
    }, 1500);
  }, []);
  useEffect(() => () => {
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }
  }, []);

  // ===== Enviar texto =====
  const sendText = useCallback(() => {
    const trimmed = newMessageText.trim();
    if (!trimmed || !websocketService.isOpen()) return;

    // Otimista
    const tempId = `tmp-${Date.now()}`;
    const nowIso = new Date().toISOString();
    setMessages(prev => ([
      ...prev,
      {
        id: tempId,
        remetente: { id: currentUser.id, username: currentUser.username },
        texto: trimmed,
        legenda: '',
        tipo_mensagem: 'TEXTO',
        arquivo: null,
        data_envio: nowIso,
        lida: true,
        _optimistic: true,
      }
    ]));

    websocketService.sendMessage(trimmed);
    setNewMessageText('');
    websocketService.setTyping(false);

    // rolar ao final
    requestAnimationFrame(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }));
  }, [newMessageText, currentUser]);

  // ===== Enviar mídia =====
  const handleSendMedia = useCallback(async () => {
    if (!mediaFile || !websocketService.isOpen()) return;
    setIsUploading(true);

    // Detecta tipo
    let mediaType = 'ARQUIVO';
    if (mediaFile.type.startsWith('image')) mediaType = 'IMAGEM';
    else if (mediaFile.type.startsWith('video')) mediaType = 'VIDEO';
    else if (mediaFile.type.startsWith('audio')) mediaType = 'AUDIO';

    // Otimista
    const tempId = `tmp-${Date.now()}`;
    const nowIso = new Date().toISOString();
    const localUrl = URL.createObjectURL(mediaFile);
    setMessages(prev => ([
      ...prev,
      {
        id: tempId,
        remetente: { id: currentUser.id, username: currentUser.username },
        texto: '',
        legenda: mediaCaption || '',
        tipo_mensagem: mediaType,
        arquivo: localUrl,
        data_envio: nowIso,
        lida: true,
        _optimistic: true,
      }
    ]));
    requestAnimationFrame(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }));

    try {
      const formData = new FormData();
      formData.append('file', mediaFile);
      formData.append('conversa_id', conversation.id);
      formData.append('caption', mediaCaption);
      formData.append('media_type', mediaType);

      const response = await apiService.chat.uploadMedia(formData);
      const fileUrl = absolutize(response.file_url);

      websocketService.send({
        type: 'media_message',
        payload: { file_url: fileUrl, media_type: mediaType, caption: mediaCaption }
      });

      // limpa seleção
      setMediaFile(null);
      setMediaCaption('');
      if (fileInputRef.current) fileInputRef.current.value = null;
    } catch (error) {
      showToast('Erro ao enviar o arquivo.', 'error');
      // rollback simples: remove o último otimista desse tipo
      setMessages(prev => prev.filter(m => m.id !== tempId));
      console.error('upload media error:', error);
    } finally {
      setIsUploading(false);
    }
  }, [mediaFile, mediaCaption, conversation?.id, currentUser, showToast]);

  // ===== Submit unificado =====
  const handleSubmit = useCallback((e) => {
    e.preventDefault();
    if (mediaFile) {
      if (!isUploading) handleSendMedia();
      return;
    }
    sendText();
  }, [mediaFile, isUploading, handleSendMedia, sendText]);

  // ===== File picker =====
  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) setMediaFile(file);
  };
  const handleCancelMedia = () => {
    setMediaFile(null);
    setMediaCaption('');
    if (fileInputRef.current) fileInputRef.current.value = null;
  };

  const getOtherUser = (conv) =>
    conv?.participantes?.find(p => String(p.id) !== String(currentUser?.id)) || null;

  if (!conversation) {
    return (
      <div className="message-area-placeholder">
        <span>Selecione uma conversa para começar a conversar.</span>
      </div>
    );
  }

  return (
    <div className="message-area">
      {/* Header */}
      <div className="message-area-header">
        {conversation?.is_group ? (
          <>
            <img
              src={
                conversation.group_info?.photo_url ||
                `https://placehold.co/40x40/cccccc/FFFFFF?text=${conversation.group_info?.name?.charAt(0)?.toUpperCase() || 'G'}`
              }
              alt="Grupo"
              className="header-avatar"
            />
            <h3>{conversation.group_info?.name}</h3>
          </>
        ) : (
          (() => {
            const otherUser = getOtherUser(conversation);
            const label = otherUser?.nome_completo || otherUser?.username || '?';
            const initial = label.charAt(0).toUpperCase();
            return (
              <>
                <img
                  src={
                    otherUser?.avatar_url ||
                    `https://placehold.co/40x40/cccccc/FFFFFF?text=${initial}`
                  }
                  alt={otherUser?.username}
                  className="header-avatar"
                  onClick={() => otherUser?.id && onNavigateToProfile(otherUser.id)}
                />
                <h3>{label}</h3>
              </>
            );
          })()
        )}
      </div>

      {/* Caixa de mensagens */}
      <div className="messages-box" ref={messagesBoxRef}>
        {loadingMessages ? (
          <LoadingSpinner text="Carregando mensagens..." />
        ) : error ? (
          <ErrorMessage message={error} />
        ) : messages.length === 0 ? (
          <EmptyState title="Nenhuma mensagem" message="Comece a conversar!" icon={faPaperPlane} />
        ) : (
          <>
            {!hasMoreMessages && (
              <div className="no-more-messages" aria-live="polite">
                — início da conversa —
              </div>
            )}
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`message-item ${String(msg.remetente.id) === String(currentUser?.id) ? 'sent' : 'received'}`}
                aria-live="polite"
              >
                {/* mídia */}
                {msg.tipo_mensagem === 'IMAGEM' && msg.arquivo && (
                  <img src={absolutize(msg.arquivo)} alt={msg.legenda || 'imagem'} className="media-message-image" />
                )}
                {msg.tipo_mensagem === 'VIDEO' && msg.arquivo && (
                  <video controls src={absolutize(msg.arquivo)} className="media-message-video" />
                )}
                {msg.tipo_mensagem === 'AUDIO' && msg.arquivo && (
                  <audio controls src={absolutize(msg.arquivo)} className="media-message-audio" />
                )}
                {msg.tipo_mensagem === 'ARQUIVO' && msg.arquivo && (
                  <a href={absolutize(msg.arquivo)} download>
                    <FontAwesomeIcon icon={faFile} /> {msg.legenda || 'Arquivo'}
                  </a>
                )}

                {/* texto/caption */}
                {msg.tipo_mensagem === 'TEXTO' && msg.texto && (
                  <div className="message-bubble">{msg.texto}</div>
                )}
                {msg.tipo_mensagem !== 'TEXTO' && msg.legenda && (
                  <div className="message-bubble">{msg.legenda}</div>
                )}

                {/* nome do remetente (em grupo) */}
                {conversation.is_group && String(msg.remetente.id) !== String(currentUser?.id) && (
                  <span className="message-sender-name">{msg.remetente.username}</span>
                )}

                <span className="message-time">
                  {new Date(msg.data_envio).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            ))}
            <div ref={messagesEndRef} />
          </>
        )}
      </div>

      {/* Indicador de digitação */}
      {Object.values(typingUsers).some(Boolean) && (
        <div className="typing-indicator" aria-live="polite">
          digitando…
        </div>
      )}

      {/* Pré-visualização de mídia */}
      {mediaFile && (
        <div className="media-preview-area">
          <div className="preview-content">
            {mediaFile.type.startsWith('image') && <img src={URL.createObjectURL(mediaFile)} alt="Pré-visualização" />}
            {mediaFile.type.startsWith('video') && <video src={URL.createObjectURL(mediaFile)} controls />}
            {mediaFile.type.startsWith('audio') && <audio src={URL.createObjectURL(mediaFile)} controls />}
          </div>
          <input
            type="text"
            placeholder="Adicionar legenda..."
            value={mediaCaption}
            onChange={(e) => setMediaCaption(e.target.value)}
          />
          <button onClick={handleCancelMedia} className="cancel-media-button" title="Cancelar anexo">
            <FontAwesomeIcon icon={faTimesCircle} />
          </button>
        </div>
      )}

      {/* Input */}
      <form className="input-area" onSubmit={handleSubmit}>
        <input type="file" ref={fileInputRef} onChange={handleFileChange} style={{ display: 'none' }} />

        <button type="button" onClick={() => fileInputRef.current?.click()} title="Anexar arquivo" aria-label="Anexar arquivo">
          <FontAwesomeIcon icon={faImage} />
        </button>
        <button
          type="button"
          onClick={() => websocketService.send({ type: 'call_event', payload: { action: 'start', call_type: 'VIDEO', conversa_id: conversation.id }})}
          title="Chamada de vídeo"
          aria-label="Chamada de vídeo"
        >
          <FontAwesomeIcon icon={faVideoCamera} />
        </button>
        <button
          type="button"
          onClick={() => websocketService.send({ type: 'call_event', payload: { action: 'start', call_type: 'AUDIO', conversa_id: conversation.id }})}
          title="Chamada de áudio"
          aria-label="Chamada de áudio"
        >
          <FontAwesomeIcon icon={faPhone} />
        </button>

        {!mediaFile ? (
          <input
            type="text"
            placeholder={wsReady ? 'Escreva uma mensagem...' : 'Conectando...'}
            value={newMessageText}
            onChange={handleTyping}
            disabled={!wsReady}
            onBlur={() => websocketService.setTyping(false)}
          />
        ) : (
          <input
            type="text"
            placeholder="Adicionar legenda..."
            value={mediaCaption}
            onChange={(e) => setMediaCaption(e.target.value)}
            disabled={isUploading}
          />
        )}

        <button
          type="submit"
          className="send-button"
          disabled={(!newMessageText.trim() && !mediaFile) || (!wsReady && !mediaFile) || isUploading}
          title={mediaFile ? 'Enviar mídia' : 'Enviar mensagem'}
          aria-label={mediaFile ? 'Enviar mídia' : 'Enviar mensagem'}
        >
          <FontAwesomeIcon icon={faPaperPlane} />
        </button>
      </form>
    </div>
  );
}

MessageArea.propTypes = {
  conversation: PropTypes.object,
  currentUser: PropTypes.object.isRequired,
  onMessagesUpdated: PropTypes.func, // usado para atualizar badge global
};

export default MessageArea;
