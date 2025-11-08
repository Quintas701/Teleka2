// saborconecta_project/saborconecta_frontend/src/services/websocketService.js

/**
 * Serviço de WebSocket (Django Channels) com:
 * - Descoberta automática do wsBase (dev/prod) ou via window.__SC_RUNTIME__.wsBase / WS_BASE_URL
 * - Reconexão exponencial com jitter
 * - Fila de mensagens enquanto reconecta (garante envio “assim que abrir”)
 * - Keep-alive (ping) para evitar timeouts ociosos em proxies
 * - Tipagem de eventos simplificada (‘open’, ‘message’, ‘error’, ‘close’)
 * - Token dinâmico por callback (para pegar o token atual no momento da conexão)
 *
 * Rota backend esperada:
 *   ws(s)://<host>/ws/chat/<conversation_id>/?token=<TokenOuJWT>
 */

const DEFAULT_RECONNECT_BASE_MS = 800;      // base do backoff
const DEFAULT_RECONNECT_MAX_MS  = 8000;     // teto do backoff
const DEFAULT_PING_INTERVAL_MS  = 25000;    // keep-alive

class WebsocketService {
  constructor() {
    // socket e estado
    this.socket = null;
    this.currentUrl = null;
    this.manualClose = false;

    // reconexão
    this.reconnectAttempts = 0;
    this.reconnectTimer = null;

    // listeners externos
    this.listeners = new Set();

    // fila para mensagens que chegam enquanto não está OPEN
    this.outbox = [];

    // keep-alive
    this.pingTimer = null;

    // resolvedor do token (opcional, definido pelo app)
    this.tokenResolver = null;
  }

  /** ========= Config ========= */

  /**
   * Defina um resolvedor de token.
   * Ex.: websocketService.setTokenResolver(() => localStorage.getItem('authToken'));
   */
  setTokenResolver(fn) {
    this.tokenResolver = typeof fn === 'function' ? fn : null;
  }

  _resolveWsBase() {
    // 1) runtime
    const runtime = (typeof window !== 'undefined' && window.__SC_RUNTIME__) || {};
    const explicit =
      runtime.wsBase ||                      // chave minúscula (como em versões antigas)
      runtime.WS_BASE_URL ||                 // chave usada no App.js atual
      null;

    if (explicit) return String(explicit).replace(/\/+$/, '');

    // 2) dev (CRA rodando na 3000)
    if (typeof window !== 'undefined' && window.location?.port === '3000') {
      return 'ws://127.0.0.1:8000';
    }

    // 3) prod (segue origin)
    if (typeof window !== 'undefined') {
      const scheme = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${scheme}//${window.location.host}`;
    }

    // 4) fallback
    return 'ws://127.0.0.1:8000';
  }

  _buildChatUrl(conversationId, token) {
    const base = this._resolveWsBase();
    const cid  = encodeURIComponent(conversationId);
    const qp   = token ? `?token=${encodeURIComponent(token)}` : '';
    // precisa da barra final antes do querystring para casar com re_path(r'ws/chat/<id>/')
    return `${base}/ws/chat/${cid}/${qp}`;
  }

  /** ========= Estado ========= */

  isOpen()       { return this.socket && this.socket.readyState === WebSocket.OPEN; }
  isConnecting() { return this.socket && this.socket.readyState === WebSocket.CONNECTING; }

  /** ========= Eventos externos ========= */

  addListener(fn) {
    if (typeof fn === 'function') this.listeners.add(fn);
    return () => this.removeListener(fn);
  }
  removeListener(fn) { this.listeners.delete(fn); }

  _emit(eventName, payload) {
    for (const fn of this.listeners) {
      try { fn(eventName, payload); } catch {} // não propaga para não quebrar app
    }
  }

  /** ========= Conectar / Desconectar ========= */

  async connectToConversation(conversationId, tokenFromCall = null) {
    // token dinâmico (sempre que conectar, pega o mais novo)
    let token = tokenFromCall;
    if (!token && this.tokenResolver) {
      try { token = await Promise.resolve(this.tokenResolver()); } catch {}
    }

    const url = this._buildChatUrl(conversationId, token);
    this._connect(url);
  }

  disconnect() {
    this.manualClose = true;
    this.reconnectAttempts = 0;

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }

    if (this.socket) {
      try { this.socket.close(1000, 'manual'); } catch {}
    }
    this.socket = null;
    this.currentUrl = null;
    this.outbox = [];
  }

  _connect(url) {
    if (this.currentUrl === url && (this.isOpen() || this.isConnecting())) return;

    if (this.socket) {
      try { this.socket.close(1000, 'reconnect'); } catch {}
    }

    this.manualClose = false;
    this.currentUrl = url;
    this.socket = new WebSocket(url);

    this.socket.onopen = () => {
      // reset backoff
      this.reconnectAttempts = 0;
      this._emit('open', { url });

      // flush outbox
      if (this.outbox.length) {
        const pending = [...this.outbox];
        this.outbox = [];
        pending.forEach((p) => this._safeSend(p));
      }

      // inicia keep-alive
      this._startPing();
    };

    this.socket.onmessage = (evt) => {
      let data;
      try { data = JSON.parse(evt.data); } catch { data = evt.data; }
      this._emit('message', data);
    };

    this.socket.onerror = (err) => {
      this._emit('error', err);
    };

    this.socket.onclose = (evt) => {
      // para ping
      this._stopPing();

      this._emit('close', evt);

      // reconectar se não foi “manual”
      if (!this.manualClose) this._scheduleReconnect();
    };
  }

  _scheduleReconnect() {
    if (this.reconnectTimer) return;
    this.reconnectAttempts += 1;

    const base = DEFAULT_RECONNECT_BASE_MS;
    const max  = DEFAULT_RECONNECT_MAX_MS;
    const expo = Math.min(max, Math.round(base * Math.pow(2, this.reconnectAttempts - 1)));
    const jitter = Math.round(Math.random() * base * 0.25);
    const delay = expo + jitter;

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.currentUrl) this._connect(this.currentUrl);
    }, delay);
  }

  _startPing() {
    this._stopPing();
    this.pingTimer = setInterval(() => {
      // ping leve (servidor pode responder com pong ou ignorar)
      this.send({ type: 'ping', ts: Date.now() });
    }, DEFAULT_PING_INTERVAL_MS);
  }
  _stopPing() {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  /** ========= Envio ========= */

  _safeSend(payload) {
    try {
      const data = typeof payload === 'string' ? payload : JSON.stringify(payload);
      this.socket.send(data);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Envia imediatamente se OPEN; senão, enfileira e envia assim que abrir.
   * Retorna true se enviou já; false se foi para fila.
   */
  send(payload) {
    if (this.isOpen()) return this._safeSend(payload);
    // guarda para flush após reconectar
    this.outbox.push(payload);
    return false;
  }

  /** ========= Atalhos semânticos ========= */

  sendMessage(text) {
    if (!text || !String(text).trim()) return false;
    return this.send({ type: 'chat_message', payload: { message: String(text).trim() } });
  }

  // mensagem de mídia (enviar URL já publicado no backend; upload HTTP é separado)
  sendMediaMessage(fileUrl, mediaType, caption = '') {
    if (!fileUrl || !mediaType) return false;
    return this.send({
      type: 'media_message',
      payload: { file_url: fileUrl, media_type: mediaType, caption }
    });
  }

  // eventos de chamada (voice/video) — backend decide o que fazer
  sendCallEvent(action, callType = null) {
    if (!action) return false;
    return this.send({
      type: 'call_event',
      payload: { action, call_type: callType }
    });
  }

  setTyping(isTyping) {
    return this.send({ type: 'typing_status', typing: !!isTyping });
  }
}

export const websocketService = new WebsocketService();
