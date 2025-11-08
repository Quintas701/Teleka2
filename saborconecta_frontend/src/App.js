// saborconecta_project/saborconecta_frontend/src/App.js
import React, { useState, useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';

import './App.css';

import { CartProvider } from './context/CartContext';
import { useAuth } from './hooks/useAuth';
import { InteractionProvider, useInteraction } from './context/InteractionContext';
import { apiService } from './services/api';
import { websocketService } from './services/websocketService'; // ⬅️ NOVO

import Header from './Header';
import AppRoutes from './AppRoutes';
import NotificationToast from './components/NotificationToast';
import CommentsModal from './CommentsModal';
import PostDetailModal from './PostDetailModal';
import LoadingSpinner from './components/LoadingSpinner';

import { initialUiState, uiStateReducer } from './reducers/uiReducer';

/* =========================================================
 * RUNTIME / ENV
 * =======================================================*/
function resolveRuntime() {
  const hostname = window.location.hostname;
  const isLocalHost = /^(localhost|127\.0\.0\.1)$/i.test(hostname);

  const DEBUG =
    String(process.env.REACT_APP_DJANGO_DEBUG || '').toLowerCase() === 'true' ||
    (process.env.NODE_ENV !== 'production' && isLocalHost);

  const explicitApi = (process.env.REACT_APP_API_BASE_URL || '').trim();
  const explicitWs = (process.env.REACT_APP_WS_BASE_URL || '').trim();

  const apiBase = explicitApi
    ? explicitApi.replace(/\/+$/, '')
    : (DEBUG && isLocalHost
        ? 'http://127.0.0.1:8000/api'
        : `${window.location.protocol}//${window.location.host}/api`);

  const deriveWsFrom = explicitWs || apiBase.replace(/\/api\/?$/, '');
  const wsUrl = (() => {
    try {
      const u = new URL(deriveWsFrom);
      const wsProto = u.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${wsProto}//${u.host}`;
    } catch {
      const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${wsProto}//${window.location.host}`;
    }
  })();

  const allowedHosts = (process.env.REACT_APP_DJANGO_ALLOWED_HOSTS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const RUNTIME = {
    DEBUG,
    API_BASE_URL: apiBase,
    WS_BASE_URL: explicitWs ? explicitWs : wsUrl,
    ALLOWED_HOSTS: allowedHosts,
    IS_LOCAL: isLocalHost,
  };

  try { window.__SC_RUNTIME__ = RUNTIME; } catch (_) {}
  return RUNTIME;
}

const RUNTIME = resolveRuntime();
apiService.setBaseUrl(RUNTIME.API_BASE_URL);

/* =========================================================
 * Tema
 * =======================================================*/
function useTheme() {
  const [isDarkMode, setIsDarkMode] = useState(() => {
    try {
      const saved = localStorage.getItem('theme');
      if (saved) return saved === 'dark';
    } catch (_) {}
    return window?.matchMedia?.('(prefers-color-scheme: dark)').matches || false;
  });

  useEffect(() => {
    const cls = 'dark-theme';
    if (isDarkMode) {
      document.body.classList.add(cls);
      localStorage.setItem('theme', 'dark');
    } else {
      document.body.classList.remove(cls);
      localStorage.setItem('theme', 'light');
    }
  }, [isDarkMode]);

  const toggleTheme = useCallback(() => setIsDarkMode((p) => !p), []);
  return { isDarkMode, toggleTheme };
}

/* =========================================================
 * Toasts
 * =======================================================*/
let toastIdSeq = 1;
function useToasts() {
  const [toasts, setToasts] = useState([]);

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback((message, type = 'info', duration = 3000) => {
    const id = toastIdSeq++;
    setToasts((prev) => [...prev, { id, message, type, duration }]);
    return id;
  }, []);

  const ToastHost = useMemo(
    () => (
      <div className="toast-host">
        {toasts.map((t) => (
          <NotificationToast
            key={t.id}
            message={t.message}
            type={t.type}
            duration={t.duration}
            onClose={() => removeToast(t.id)}
          />
        ))}
      </div>
    ),
    [toasts, removeToast]
  );

  return { showToast, ToastHost };
}

/* =========================================================
 * ModalHost
 * =======================================================*/
function ModalHost({ uiState, currentUser, showToast, onCloseComments, onClosePostDetail }) {
  const { onLike, onNavigateToProfile } = useInteraction();

  return (
    <>
      {uiState.commentsModal?.isOpen && (
        <CommentsModal
          item={uiState.commentsModal.item}
          currentUser={currentUser}
          onClose={onCloseComments}
          onNavigateToProfile={onNavigateToProfile}
          onLike={(model, id) => onLike(id, model)}
          showToast={showToast}
        />
      )}

      {uiState.postDetailModal?.isOpen && (
        <PostDetailModal
          item={uiState.postDetailModal.item}
          currentUser={currentUser}
          onClose={onClosePostDetail}
          showToast={showToast}
        />
      )}
    </>
  );
}

/* =========================================================
 * Busca + Notificações (Header) — agora com handlers WS
 * =======================================================*/
function useHeaderData(showToast) {
  // Busca
  const [searchTerm, setSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [loadingSearch, setLoadingSearch] = useState(false);
  const [searchError, setSearchError] = useState('');

  const onSearch = useCallback(
    async (term) => {
      setSearchTerm(term);
      if (!term.trim()) {
        setSearchResults([]);
        setSearchError('');
        return;
      }
      setLoadingSearch(true);
      setSearchError('');
      try {
        const data = await apiService.search.searchContent(term);
        const list = Array.isArray(data?.results) ? data.results : [];
        setSearchResults(list);
      } catch (e) {
        console.error(e);
        setSearchResults([]);
        setSearchError('Falha ao buscar conteúdo.');
        showToast('Não foi possível buscar agora.', 'warning');
      } finally {
        setLoadingSearch(false);
      }
    },
    [showToast]
  );

  const onClearSearch = useCallback(() => {
    setSearchTerm('');
    setSearchResults([]);
    setSearchError('');
  }, []);

  // Notificações
  const [notifications, setNotifications] = useState([]);
  const [unreadMessageCount, setUnreadMessageCount] = useState(0);

  const unreadNotificationCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const markAllNotificationsAsRead = useCallback(async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    const candidates = ['/notifications/mark_all_read/', '/notificacoes/marcar_todas_lidas/'];
    for (const ep of candidates) {
      try {
        await apiService.POST(ep, {}, true);
        break;
      } catch (e) {
        if (!(e?.status && [404, 405].includes(e.status))) break;
      }
    }
  }, []);

  // Polling (fallback)
  const refreshNotificationsAndCounts = useCallback(async () => {
    // notifications
    {
      const candidates = ['/notifications/', '/notificacoes/'];
      for (const ep of candidates) {
        try {
          const data = await apiService.GET(ep, true);
          const list = Array.isArray(data?.results) ? data.results : (Array.isArray(data) ? data : []);
          setNotifications(list);
          break;
        } catch (e) {
          if (!(e?.status && [404, 405].includes(e.status))) {
            console.error('Falha ao buscar notificações', e);
          }
        }
      }
    }
    // unread messages
    {
      const candidatesMsg = ['/messages/unread-count/', '/conversas/unread_count/'];
      for (const ep of candidatesMsg) {
        try {
          const d = await apiService.GET(ep, true);
          const c = d?.count ?? d?.unread ?? 0;
          setUnreadMessageCount(Number(c) || 0);
          break;
        } catch (e) {
          if (!(e?.status && [404, 405].includes(e.status))) {
            console.warn('Falha ao contar mensagens não lidas', e);
          }
        }
      }
    }
  }, []);

  useEffect(() => {
    let alive = true;
    refreshNotificationsAndCounts();
    const id = setInterval(() => alive && refreshNotificationsAndCounts(), 30000);
    return () => { alive = false; clearInterval(id); };
  }, [refreshNotificationsAndCounts]);

  // ======= Handler de eventos vindos do WebSocket (Header) =======
  // Ajuste os nomes/estruturas conforme seu backend.
  const handleWsEvent = useCallback((eventName, data, { isMessagesView, activeConversationId } = {}) => {
    if (eventName !== 'message' || !data) return;

    // 1) contadores diretos do backend (preferenciais)
    if (data.type === 'chat_unread_count') {
      const c = Number(data?.payload?.count ?? data?.count ?? 0);
      setUnreadMessageCount(c >= 0 ? c : 0);
      return;
    }
    if (data.type === 'notification_unread_count') {
      // opcional: apenas force refresh total
      refreshNotificationsAndCounts();
      return;
    }

    // 2) novas mensagens: se não estou na conversa ativa, incrementa 1 (sem “pisar” caso back já mande o count)
    if (data.type === 'chat_message') {
      const convId = String(data?.payload?.conversation_id ?? data?.conversation_id ?? '');
      const preview = data?.payload?.preview || '';
      const isSameConv =
        isMessagesView &&
        activeConversationId &&
        String(activeConversationId) === convId;

      if (!isSameConv) {
        setUnreadMessageCount((c) => (Number.isFinite(c) ? c + 1 : 1));
        // toast opcional
        if (preview) {
          // pequeno throttle: só informa texto curto
          try {
            const txt = String(preview).slice(0, 120);
            // eslint-disable-next-line no-undef
            const evt = new CustomEvent('app:toast', { detail: { message: `Nova mensagem: ${txt}`, type: 'info' } });
            window.dispatchEvent(evt);
          } catch {}
        }
      }
      return;
    }

    // 3) nova notificação
    if (data.type === 'notification_created') {
      const notif = data.payload?.notification || data.notification;
      if (notif) {
        setNotifications((prev) => [{ ...notif, read: false }, ...prev]);
        // toast
        try {
          const txt = String(notif.title || notif.message || 'Nova notificação');
          // eslint-disable-next-line no-undef
          const evt = new CustomEvent('app:toast', { detail: { message: txt, type: 'info' } });
          window.dispatchEvent(evt);
        } catch {}
      } else {
        // se payload não veio, recarrega pelo fallback
        refreshNotificationsAndCounts();
      }
      return;
    }
  }, [refreshNotificationsAndCounts]);

  return {
    // busca
    searchTerm, searchResults, loadingSearch, searchError, onSearch, onClearSearch,
    // notificações
    notifications, unreadNotificationCount,
    unreadMessageCount, markAllNotificationsAsRead,
    // WS
    handleWsEvent,
    refreshNotificationsAndCounts,
    setUnreadMessageCount, // expõe para usos pontuais caso precise
    setNotifications,
  };
}

/* =========================================================
 * AppContent
 * =======================================================*/
function AppContent() {
  const navigate = useNavigate();
  const location = useLocation();

  const { user, loadingAuth, login, register, logout, updateUserProfile } = useAuth();
  const { isDarkMode, toggleTheme } = useTheme();
  const { showToast, ToastHost } = useToasts();
  const header = useHeaderData(showToast);

  const [uiState, dispatch] = useReducer(uiStateReducer, initialUiState);
  const onCloseComments = useCallback(() => dispatch({ type: 'HIDE_COMMENTS_MODAL' }), []);
  const onClosePostDetail = useCallback(() => dispatch({ type: 'HIDE_POST_DETAIL_MODAL' }), []);

  const homeLoggedInRef = useRef(null);

  const [currentMode, setCurrentMode] = useState('personal'); // 'personal' | 'business'
  const activeBusinessId = user?.establishment_info?.id ?? null;

  const onToggleMode = useCallback((nextMode) => {
    const newMode = nextMode === 'business' ? 'business' : 'personal';
    setCurrentMode(newMode);
    showToast(newMode === 'business' ? 'Modo empresarial ativado.' : 'Modo pessoal ativado.', 'info');
    if (newMode === 'business' && activeBusinessId) {
      navigate('/establishment-dashboard');
    } else {
      navigate('/');
    }
  }, [showToast, navigate, activeBusinessId]);

  // handler de expiração
  useEffect(() => {
    apiService.setAuthFailureHandler(() => {
      showToast('Sua sessão expirou. Entre novamente.', 'info', 3500);
      logout();
    });
  }, [logout, showToast]);

  // redireciona para home se já logado e na rota de auth
  const path = location.pathname.toLowerCase();
  const onAuthRoute = /^\/(login|register)(\/|$)/i.test(path) || path.startsWith('/auth');
  useEffect(() => {
    if (!loadingAuth && user && onAuthRoute) {
      navigate('/', { replace: true });
    }
  }, [loadingAuth, user, onAuthRoute, navigate]);

  const handleLogin = useCallback(
    async (credentials) => {
      await login(credentials);
      showToast('Bem-vindo(a)!', 'success');
      navigate('/', { replace: true });
    },
    [login, showToast, navigate]
  );

  const handleRegister = useCallback(
    async (payload) => {
      await register(payload);
      showToast('Conta criada! Faça login para continuar.', 'success');
      navigate('/login', { replace: true });
    },
    [register, navigate, showToast]
  );

  /* ======================== Integração com WebSocket ======================== */
  // 1) resolvedor de token sempre atual
  useEffect(() => {
    websocketService.setTokenResolver(() => user?.token || localStorage.getItem('authToken') || null);
  }, [user?.token]);

  // 2) listener global para eventos do socket → repassa para header.handleWsEvent
  useEffect(() => {
    const onToast = (e) => {
      const { message, type, duration } = e.detail || {};
      if (message) showToast(message, type || 'info', duration || 3000);
    };
    window.addEventListener('app:toast', onToast);

    const unsub = websocketService.addListener((eventName, data) => {
      // contexto de rota / conversa ativa (para não contar mensagens da conversa aberta)
      const isMessagesView = /^\/messages(\/|$)/i.test(location.pathname);
      const activeConversationId = (() => {
        const m = location.pathname.match(/^\/messages\/(\d+)/i);
        return m ? m[1] : null;
      })();

      header.handleWsEvent(eventName, data, { isMessagesView, activeConversationId });
    });

    return () => {
      window.removeEventListener('app:toast', onToast);
      unsub();
    };
  }, [location.pathname, header.handleWsEvent, showToast]);

  return (
    <>
      <InteractionProvider
        showToast={showToast}
        dispatch={dispatch}
        homeLoggedInRef={homeLoggedInRef}
        currentUser={user}
        currentMode={currentMode}
        activeBusinessId={activeBusinessId}
      >
        {!onAuthRoute && (
          <Header
            user={user}
            onLogout={logout}
            onSearch={header.onSearch}
            searchTerm={header.searchTerm}
            searchResults={header.searchResults}
            loadingSearch={header.loadingSearch}
            searchError={header.searchError}
            onClearSearch={header.onClearSearch}
            unreadMessageCount={header.unreadMessageCount}
            notifications={header.notifications}
            unreadNotificationCount={header.unreadNotificationCount}
            markAllNotificationsAsRead={header.markAllNotificationsAsRead}
            isDarkMode={isDarkMode}
            toggleTheme={toggleTheme}
            currentMode={currentMode}
            onToggleMode={onToggleMode}
          />
        )}

        <main className={`main-container ${onAuthRoute ? 'no-header' : ''}`}>
          <AppRoutes
            currentUser={user}
            loadingAuth={loadingAuth}
            handleLogin={handleLogin}
            handleRegister={handleRegister}
            updateUserProfile={updateUserProfile}
            showToast={showToast}
            currentMode={currentMode}
            activeBusinessId={activeBusinessId}
          />
        </main>

        <ModalHost
          uiState={uiState}
          currentUser={user}
          showToast={showToast}
          onCloseComments={onCloseComments}
          onClosePostDetail={onClosePostDetail}
        />
      </InteractionProvider>

      {ToastHost}
    </>
  );
}

/* =========================================================
 * App (Provider de carrinho aqui; o root.render fica no index.js)
 * =======================================================*/
export default function App() {
  return (
    <CartProvider>
      <AppContent />
    </CartProvider>
  );
}
