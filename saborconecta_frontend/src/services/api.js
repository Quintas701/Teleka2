// saborconecta_project/saborconecta_frontend/src/services/api.js

/**
 * API Service centralizado
 * - DRF TokenAuthentication (Authorization: Token <token>)
 * - Descobre BASE_URL corretamente (env, runtime ou same-origin)
 * - Parse seguro de resposta (JSON/texto)
 * - Evita Content-Type errado para FormData
 * - Fallbacks PT/EN (rotas, campos: text/texto, tipo_reacao/reaction_type, etc.)
 * - ContentType com sinônimos (comentario→comment, publicacao/post/publication→comentario…)
 * - Aliases de compat: social.fetchComments/postComment/updateComment/deleteComment
 * - Helper hasAuthToken()
 */

const TOKEN_KEY = 'authToken';

/* ========= Runtime / Base URLs ========= */
const inferDefaultApiBase = () => {
  if (window.__SC_RUNTIME__?.API_BASE_URL) return window.__SC_RUNTIME__.API_BASE_URL;

  if (process.env.REACT_APP_API_BASE_URL) {
    return process.env.REACT_APP_API_BASE_URL.replace(/\/+$/, '');
  }

  const isDevHost =
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') &&
    window.location.port === '3000';

  if (isDevHost) return 'http://127.0.0.1:8000/api';

  return `${window.location.protocol}//${window.location.host}/api`;
};

let API_BASE_URL = inferDefaultApiBase().replace(/\/+$/, '');

export const setBaseUrl = (baseUrl) => {
  if (typeof baseUrl === 'string' && baseUrl.trim()) {
    API_BASE_URL = baseUrl.replace(/\/+$/, '');
  }
};

/* ========= Auth token helpers ========= */
export const setAuthToken = (tokenOrNull) => {
  try {
    if (tokenOrNull) localStorage.setItem(TOKEN_KEY, tokenOrNull);
    else localStorage.removeItem(TOKEN_KEY);
  } catch (_) {}
};

const getAuthToken = () => {
  try {
    return localStorage.getItem(TOKEN_KEY) || null;
  } catch {
    return null;
  }
};

export const hasAuthToken = () => !!getAuthToken();

/* ========= ContentType cache ========= */
const _contentTypeCache = Object.create(null);

/* ========= Auth failure callback ========= */
let authFailureCallback = () => {};
export const setAuthFailureHandler = (fn) => {
  authFailureCallback = typeof fn === 'function' ? fn : () => {};
};

/* ========= Utils ========= */
export class ApiError extends Error {
  constructor(message, status, data) {
    super(message || 'ApiError');
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

const isFormData = (body) =>
  typeof FormData !== 'undefined' && body instanceof FormData;

const isPlainObject = (v) =>
  v && typeof v === 'object' && !Array.isArray(v) && !isFormData(v);

// Tem Blob/File?
const hasBlobLike = (obj) => {
  if (!obj || typeof obj !== 'object') return false;
  const isBlob = (x) =>
    typeof Blob !== 'undefined' && (x instanceof Blob || (typeof File !== 'undefined' && x instanceof File));
  for (const k of Object.keys(obj)) {
    const v = obj[k];
    if (isBlob(v)) return true;
    if (Array.isArray(v) && v.some(isBlob)) return true;
  }
  return false;
};

// Converte QUALQUER payload em FormData (apenas para endpoints que queremos forçar multipart)
const toFormDataLoose = (payload) => {
  const fd = new FormData();
  if (!payload) return fd;
  Object.entries(payload).forEach(([k, v]) => {
    if (v === undefined || v === null) return;
    if (typeof Blob !== 'undefined' && (v instanceof Blob || (typeof File !== 'undefined' && v instanceof File))) {
      fd.append(k, v);
    } else if (Array.isArray(v)) {
      v.forEach((item) => {
        if (typeof Blob !== 'undefined' && (item instanceof Blob || (typeof File !== 'undefined' && item instanceof File))) {
          fd.append(`${k}[]`, item);
        } else if (typeof item === 'object') {
          fd.append(`${k}[]`, JSON.stringify(item));
        } else {
          fd.append(`${k}[]`, String(item));
        }
      });
    } else if (typeof v === 'object') {
      fd.append(k, JSON.stringify(v));
    } else {
      fd.append(k, String(v));
    }
  });
  return fd;
};

// Converte para FormData APENAS se houver ficheiros
const toFormDataIfFiles = (payload) => {
  if (isFormData(payload)) return payload;
  if (!isPlainObject(payload)) return payload;
  if (!hasBlobLike(payload)) return payload;
  return toFormDataLoose(payload);
};

// Força FormData e duplica aliases PT/EN para evitar 500 no backend
const toLooseFD = (payload = {}) => {
  if (isFormData(payload)) return payload;
  const fd = toFormDataLoose(payload);

  const ensureAlias = (a, b) => {
    const hasA = fd.has(a);
    const hasB = fd.has(b);
    if (hasA && !hasB) fd.append(b, fd.get(a));
    if (hasB && !hasA) fd.append(a, fd.get(b));
  };

  // Publicações/Receitas
  ensureAlias('text', 'texto');
  ensureAlias('content', 'conteudo');
  ensureAlias('title', 'titulo');
  ensureAlias('description', 'descricao');

  // Vínculos
  ensureAlias('group', 'grupo');
  ensureAlias('group_id', 'grupo_id');
  ensureAlias('establishment', 'estabelecimento');
  ensureAlias('establishment_id', 'estabelecimento_id');

  // Imagens/mídia
  ensureAlias('image', 'imagem');
  ensureAlias('images', 'imagens');
  ensureAlias('primary_image', 'imagem_principal');

  // Receitas
  ensureAlias('ingredients', 'ingredientes');
  ensureAlias('steps', 'modo_preparo');
  ensureAlias('category', 'categoria');
  ensureAlias('cuisine', 'cozinha');
  ensureAlias('difficulty', 'dificuldade');
  ensureAlias('prep_time', 'tempo_preparo');
  ensureAlias('cook_time', 'tempo_cozimento');
  ensureAlias('servings', 'porcoes');
  ensureAlias('tags', 'etiquetas');

  return fd;
};



// Garante URL absoluta para paginação/links “next”
const ensureAbsoluteUrl = (maybeRelative) => {
  if (!maybeRelative) return null;
  if (/^https?:\/\//i.test(maybeRelative)) return maybeRelative;
  return `${API_BASE_URL}${maybeRelative.startsWith('/') ? '' : '/'}${maybeRelative}`;
};

// --- Util genérico para tentar múltiplas rotas (fallback em 404/405) ---
async function tryEndpoints(candidates, runner) {
  let lastErr = null;
  for (const path of candidates) {
    try {
      return await runner(path);
    } catch (e) {
      const s = e?.status || e?.httpStatus || e?.response?.status;
      // 404/405 => tenta a próxima; outros erros => propaga
      if (s && s !== 404 && s !== 405) throw e;
      lastErr = e;
    }
  }
  if (lastErr) throw lastErr;
  throw new Error('Nenhuma rota válida encontrada');
}


function toISODate(d) {
  if (!d) return null;
  const dt = (d instanceof Date) ? d : new Date(d);
  if (isNaN(dt)) return null;
  // yyyy-mm-dd
  return dt.toISOString().slice(0, 10);
}
function dropNulls(obj) {
  const out = {};
  Object.entries(obj || {}).forEach(([k, v]) => {
    if (v === undefined || v === null || v === '') return;
    out[k] = v;
  });
  return out;
}

async function tryPayloads(payloads, caller) {
  let lastErr;
  for (const p of payloads) {
    try {
      return await caller(p);
    }
    catch (e) {
      lastErr = e;
      // se o backend respondeu validação (400/422), deixe propagar
      if (e?.status && e.status !== 404 && e.status !== 405 && e.status !== 500) throw e;
      // tenta próxima forma; se 500 repetido em todas, cai no throw final
    }
  }
  throw lastErr;
}


/* ========= Core fetch wrapper ========= */
const parseResponseSafely = async (response) => {
  const contentType = response.headers.get('content-type') || '';
  if (/application\/json|json;?/i.test(contentType)) {
    try {
      return await response.clone().json();
    } catch {
      // cai para texto
    }
  }
  try {
    const text = await response.clone().text();
    return text?.length ? { _raw: text } : null;
  } catch {
    return null;
  }
};

const handleApiResponse = async (response) => {
  const data = await parseResponseSafely(response);

  if (!response.ok) {
    console.error('DEBUG api.js: API call falhou. Status:', response.status, 'Resposta:', data);

    const hadToken = !!getAuthToken();
    const requiresAuth = response?._originalOptions?._requiresAuth === true;

    if ((response.status === 401 || response.status === 403) && hadToken && requiresAuth) {
      if (!window.__authFailureTriggered) {
        window.__authFailureTriggered = true;
        try {
          authFailureCallback && authFailureCallback();
        } finally {
          setTimeout(() => (window.__authFailureTriggered = false), 1200);
        }
      }
    }

    const detail =
      (data && (data.detail || data.error || data.message)) ||
      response.statusText ||
      'Erro na API';

    throw new ApiError(detail, response.status, data);
  }

  return data ?? {};
};

const apiCall = async (endpoint, options = {}, requiresAuth = true) => {
  const isAbsolute = /^https?:\/\//i.test(endpoint);
  let url = isAbsolute
    ? endpoint
    : `${API_BASE_URL}${endpoint.startsWith('/') ? '' : '/'}${endpoint}`;

  // Proteção extra: evita duplicar /api/api/
  url = url.replace(/\/api\/api\//, '/api/');

  const method = (options.method || 'GET').toUpperCase();
  const bodyProvided = options.body !== undefined && options.body !== null;

  // Começa pelos headers vindos do caller
  const headers = { ...(options.headers || {}) };

  // Accept default
  if (!headers['Accept']) headers['Accept'] = 'application/json';

  // Se for corpo JSON (não FormData), define Content-Type
  if (method !== 'GET' && bodyProvided && !isFormData(options.body)) {
    if (!headers['Content-Type']) headers['Content-Type'] = 'application/json';
  }

  // Auth
  if (requiresAuth) {
    const token = getAuthToken();
    if (token) headers['Authorization'] = `Token ${token}`;
  }

  // Se o corpo for FormData, garantimos que NÃO há Content-Type manual
  if (isFormData(options.body)) {
    delete headers['Content-Type'];
  }

  // Monta as opções (nossas opções prevalecem)
  const computed = {
    ...options,
    method,
    headers,
    body:
      bodyProvided && !isFormData(options.body)
        ? JSON.stringify(options.body)
        : bodyProvided
          ? options.body
          : undefined,
  };

  const resp = await fetch(url, computed);
  resp._originalOptions = { ...computed, _requiresAuth: !!requiresAuth };
  return handleApiResponse(resp);
};

// Atalhos HTTP
const GET = (endpoint, requiresAuth = true) =>
  apiCall(endpoint, { method: 'GET' }, requiresAuth);
const POST = (endpoint, body, requiresAuth = true) =>
  apiCall(endpoint, { method: 'POST', body }, requiresAuth);
const PATCH = (endpoint, body, requiresAuth = true) =>
  apiCall(endpoint, { method: 'PATCH', body }, requiresAuth);
const PUT = (endpoint, body, requiresAuth = true) =>
  apiCall(endpoint, { method: 'PUT', body }, requiresAuth);
const DELETE_REQ = (endpoint, requiresAuth = true) =>
  apiCall(endpoint, { method: 'DELETE' }, requiresAuth);

/* ========= ModelName normalizer (sinônimos) ========= */

// --- POST com multipart/form-data ---
async function POST_FORM(endpoint, formData, auth = false) {
  const url = API_BASE_URL.replace(/\/+$/, '') + '/' + endpoint.replace(/^\/+/, '');
  const headers = {};

  // não define Content-Type manualmente — o browser seta o boundary certo
  if (auth) {
    const token = localStorage.getItem('authToken');
    if (token) headers['Authorization'] = `Token ${token}`;
  }

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: formData,
  });
  return handleApiResponse(res);
}


const MODEL_SYNONYMS = {
  // PT → EN
  comentario: 'comment',
  comentarios: 'comment',
  publicacao: 'post',
  publicacoes: 'post',
  receita: 'recipe',
  receitas: 'recipe',
  utilizador: 'user',
  utilizadores: 'user',
  usuario: 'user',
  usuarios: 'user',
  estabelecimento: 'establishment',
  estabelecimentos: 'establishment',
  grupo: 'group',
  grupos: 'group',
  concurso: 'contest',
  concursos: 'contest',
  conversa: 'conversation',
  conversas: 'conversation',
  mensagem: 'message',
  mensagens: 'message',
  reacao: 'reaction',
  reacoes: 'reaction',
  favorito: 'favorite',
  favoritos: 'favorite',
  curtida: 'like',
  curtidas: 'like',

  // EN plurais → singular
  comments: 'comment',
  posts: 'post',
  recipes: 'recipe',
  users: 'user',
  establishments: 'establishment',
  groups: 'group',
  contests: 'contest',
  conversations: 'conversation',
  messages: 'message',
  reactions: 'reaction',
  favorites: 'favorite',
  likes: 'like',
};

const normalizeModelName = (name) => {
  const key = String(name || '').trim().toLowerCase();
  if (!key) return key;
  return MODEL_SYNONYMS[key] || key;
};

/* ========= Content Types ========= */
const _CT_ALIAS = {
  publicacao: ['comentario', 'comment', 'post', 'publication', 'feedpost', 'feed'],
  publicacoes: ['comentario', 'comment', 'posts', 'publications', 'feedposts'],

  post: ['comentario', 'comment', 'publication', 'feedpost', 'feed'],
  posts: ['comentario', 'comment', 'publications', 'feedposts'],

  publication: ['comentario', 'comment', 'post'],
  publications: ['comentario', 'comment', 'posts'],
};

const contentTypes = {
  async list() {
    const candidates = ['/contenttypes/', '/content_types/', '/content-types/', '/content-type/'];
    let resp;
    let lastErr;
    for (const ep of candidates) {
      try {
        resp = await GET(ep, false);
        break;
      } catch (e) {
        lastErr = e;
      }
    }
    if (!resp && lastErr) throw lastErr;

    if (Array.isArray(resp)) return resp;

    let all = [];
    if (resp?.results?.length) all = all.concat(resp.results);

    let next = resp?.next;
    while (next) {
      const absoluteNext = ensureAbsoluteUrl(next);
      const pageResp = await apiCall(absoluteNext, { method: 'GET' }, false);
      if (pageResp?.results?.length) {
        all = all.concat(pageResp.results);
      }
      next = pageResp?.next;
    }
    return all;
  },

  setAlias(fromName, toName) {
    const from = normalizeModelName(fromName);
    const to = normalizeModelName(toName);
    if (!from || !to) return;
    const arr = _CT_ALIAS[from] || [];
    if (!arr.includes(to)) arr.unshift(to);
    _CT_ALIAS[from] = arr;
  },

  getKnownAliases(name) {
    const raw = String(name || '').trim().toLowerCase();
    const out = new Set();

    const add = (v) => {
      if (!v) return;
      out.add(String(v).toLowerCase());
    };

    const addBothWithPlural = (v) => {
      if (!v) return;
      const vv = String(v).toLowerCase();
      add(vv);
      const nv = normalizeModelName(vv);
      add(nv);
      const alt = vv.endsWith('s') ? vv.slice(0, -1) : `${vv}s`;
      add(alt);
      const altNv = nv.endsWith('s') ? nv.slice(0, -1) : `${nv}s`;
      add(altNv);
    };

    (_CT_ALIAS[raw] || []).forEach(addBothWithPlural);

    const syn = MODEL_SYNONYMS[raw];
    if (syn) {
      addBothWithPlural(syn);
      (_CT_ALIAS[syn] || []).forEach(addBothWithPlural);
    }

    addBothWithPlural(raw);

    return Array.from(out);
  },

  async getIdByModel(modelName) {
    const raw = String(modelName || '').trim().toLowerCase();
    if (!raw) throw new Error(`Nome de modelo inválido: '${modelName}'`);

    if (_contentTypeCache[raw]) return _contentTypeCache[raw];

    const list = await this.list();
    const allModels = list.map((i) => String(i?.model || '').toLowerCase());

    const normalized = normalizeModelName(raw);
    const candidates = [];
    const push = (v) => { if (v && !candidates.includes(v)) candidates.push(v); };

    push(raw);
    if (normalized !== raw) push(normalized);
    this.getKnownAliases(raw).forEach(push);
    if (normalized !== raw) this.getKnownAliases(normalized).forEach(push);

    let found = null;
    for (const key of candidates) {
      const idx = allModels.indexOf(key);
      if (idx >= 0) {
        found = list[idx];
        break;
      }
    }

    if (!found) {
      throw new Error(
        `ContentType para modelo '${modelName}' não encontrado. ` +
        `Tente um alias conhecido (ex.: 'publicacao'→'post'/'publication'). ` +
        `Disponíveis (amostra): ${allModels.slice(0, 20).join(', ')}`
      );
    }

    _contentTypeCache[raw] = found.id;
    if (normalized !== raw) _contentTypeCache[normalized] = found.id;

    return found.id;
  },
};

// Publicação deve apontar para o próprio modelo de publicação
contentTypes.setAlias('publicacao', 'publicacao');
contentTypes.setAlias('publicacoes', 'publicacao');
contentTypes.setAlias('post', 'publicacao');
contentTypes.setAlias('posts', 'publicacao');
contentTypes.setAlias('publication', 'publicacao');
contentTypes.setAlias('publications', 'publicacao');

/* ========= Auth ========= */
const normalizeLoginPayload = (credentials) => {
  if (!credentials || typeof credentials !== 'object') {
    return { login_identifier: '', password: '' };
  }
  const login_identifier =
    credentials.login_identifier ||
    credentials.email ||
    credentials.username ||
    '';
  const password = credentials.password || '';
  return { login_identifier, password };
};

const auth = {
  async me() {
    return GET('/auth/me/', true);
  },

  async getCurrentUser() {
    return GET('/auth/me/', true);
  },

  async updateUser(formDataOrJson) {
    const options = isFormData(formDataOrJson)
      ? { method: 'PATCH', body: formDataOrJson }
      : { method: 'PATCH', body: formDataOrJson };
    return apiCall('/auth/me/', options, true);
  },

  async login(credentials) {
    const payload = normalizeLoginPayload(credentials);

    try {
      return await POST('/auth/login/', payload, false);
    } catch (e) {
      if (e?.status === 404) {
        return POST('/auth/token/login/', payload, false);
      }
      throw e;
    }
  },

  async register(data) {
    try {
      return await POST('/auth/register/', data, false);
    } catch (e) {
      if (e?.status === 404) {
        return POST('/auth/signup/', data, false);
      }
      throw e;
    }
  },
};

/* ========= Users ========= */
const users = {
  async fetchUserDetail(userId) {
    return GET(`/users/${userId}/`, true);
  },
  
  // NOVO: Adiciona a funcionalidade de buscar os badges do utilizador
  async fetchBadges(userId) {
    const candidates = [
        `/users/${userId}/badges/`,
        `/users/${userId}/conquistas/`,
        `/badges/?user_id=${userId}`,
    ];
    let lastErr;
    for (const ep of candidates) {
        try { return await GET(ep, true); }
        catch (e) {
            lastErr = e;
            if (e?.status && ![404, 405].includes(e.status)) throw e;
        }
    }
    return { results: [] };
  },
  async searchUsers(query = '') {
    const qs = buildQuery({ search: query });
    return GET(`/users/${qs}`, true);
  },

  async getOwnedEstablishments(userId) {
    const candidates = [
      `/users/${userId}/owned-establishments/`,
      `/users/${userId}/owned_establishments/`,
    ];
    for (const ep of candidates) {
      try {
        return await GET(ep, true);
      } catch (e) {
        if (e?.status && e.status !== 404) throw e;
      }
    }
    const qs = buildQuery({ owner_id: userId });
    const listCandidates = [
      `/estabelecimentos/${qs}`,
      `/establishments/${qs}`,
    ];
    let lastErr;
    for (const ep of listCandidates) {
      try {
        return await GET(ep, true);
      } catch (e) {
        lastErr = e;
        if (e?.status && e.status !== 404) throw e;
      }
    }
    throw lastErr || new ApiError('Owned establishments não encontrados.', 404, null);
  },

  async getManagedGroups(userId) {
    const candidates = [
      `/users/${userId}/managed-groups/`,
      `/users/${userId}/managed_groups/`,
    ];
    for (const ep of candidates) {
      try {
        return await GET(ep, true);
      } catch (e) {
        if (e?.status && e.status !== 404) throw e;
      }
    }
    const qs = buildQuery({ admin_id: userId });
    const listCandidates = [
      `/grupos/${qs}`,
      `/groups/${qs}`,
    ];
    let lastErr;
    for (const ep of listCandidates) {
      try {
        return await GET(ep, true);
      } catch (e) {
        lastErr = e;
        if (e?.status && e.status !== 404) throw e;
      }
    }
    throw lastErr || new ApiError('Managed groups não encontrados.', 404, null);
  },

  async getMyGroups(userId) {
    const qs = buildQuery({ member_id: userId });
    const candidates = [
      `/users/${userId}/my-groups/`,
      `/users/${userId}/groups/`,
      `/groups/my/`,
      `/grupos/meus/`,
      `/groups/${qs}`,
      `/grupos/${qs}`,
    ];

    for (const ep of candidates) {
      try {
        const resp = await GET(ep, true);
        return resp;
      } catch (e) {
        if (e?.status && e.status !== 404) throw e;
      }
    }
    return { results: [] };
  },

  // NOVO: Adiciona a funcionalidade de buscar os badges do utilizador
  async fetchBadges(userId) {
    const candidates = [
        `/users/${userId}/badges/`,
        `/users/${userId}/conquistas/`,
        `/badges/?user_id=${userId}`,
    ];
    let lastErr;
    for (const ep of candidates) {
        try { return await GET(ep, true); }
        catch (e) {
            lastErr = e;
            if (e?.status && ![404, 405].includes(e.status)) throw e;
        }
    }
    return { results: [] };
  },
  async toggleFollow(followedUserId) {
    const body = { followed_id: followedUserId };
    const candidates = [
      '/follows/toggle-follow/',
      '/follows/toggle_follow/',
      '/follows/toggle/',
      '/follow/toggle/',
      '/seguidores/toggle/',
    ];
    let lastErr;
    for (const ep of candidates) {
      try {
        return await POST(ep, body, true);
      } catch (e) {
        lastErr = e;
        if (!(e?.status && [404, 405, 415, 500].includes(e.status))) throw e;
      }
    }
    throw lastErr || new ApiError('Não foi possível alternar follow.', 400, null);
  },
};

/* ========= Estabelecimentos ========= */
const establishments = {
  async createEstablishment(formDataOrJson) {
    const body = toFormDataIfFiles(formDataOrJson ?? {});
    const options = isFormData(body)
      ? { method: 'POST', body }
      : { method: 'POST', body: formDataOrJson ?? {} };
    try {
      return await apiCall('/estabelecimentos/', options, true);
    } catch {
      return apiCall('/establishments/', options, true);
    }
  },

  // NOVO: Adiciona a funcionalidade de check-in
  async checkIn(establishmentId, location) {
    const payload = {
        establishment_id: establishmentId,
        latitude: location.latitude,
        longitude: location.longitude,
    };
    const candidates = [
        '/establishments/check-in/',
        '/estabelecimentos/checkin/',
    ];
    let lastErr;
    for (const ep of candidates) {
        try { return await POST(ep, payload, true); }
        catch (e) {
            lastErr = e;
            if (e?.status && ![404, 405, 415].includes(e.status)) throw e;
        }
    }
    throw lastErr || new ApiError('Não foi possível fazer check-in.', 400, null);
  },

  async fetchNearby() {
    const candidates = [
      '/establishments/perto-de-mim/',
      '/estabelecimentos/perto-de-mim/',
      '/estabelecimentos/nearby/',
      '/establishments/nearby/',
    ];
    let lastErr;
    for (const ep of candidates) {
      try {
        return await GET(ep, true);
      } catch (e) {
        lastErr = e;
        if (e?.status && ![404, 405].includes(e.status)) throw e;
      }
    }
    throw lastErr || new ApiError('Endpoint de estabelecimentos “perto de mim” não encontrado.', 404, null);
  },

  async fetchDetail(id) {
    try {
      return await GET(`/estabelecimentos/${id}/`, true);
    } catch {
      return GET(`/establishments/${id}/`, true);
    }
  },

  async fetchReviews(id) {
    try {
      return await GET(`/estabelecimentos/${id}/reviews/`, true);
    } catch {
      return GET(`/establishments/${id}/reviews/`, true);
    }
  },



  // ✅ ADICIONE ESTAS FUNÇÕES PARA GERIR O MENU
  async fetchMenu(establishmentId) {
    const ep = `/establishments/${establishmentId}/menu-items/`;
    try {
      const data = await GET(ep, true);
      return Array.isArray(data) ? data : data.results || [];
    } catch (e) {
      if (e?.status === 404) { // Fallback para nome em português
        const fallbackEp = `/estabelecimentos/${establishmentId}/menu-items/`;
        const data = await GET(fallbackEp, true);
        return Array.isArray(data) ? data : data.results || [];
      }
      throw e;
    }
  },

  async addMenuItem(establishmentId, formData) {
    const ep = `/establishments/${establishmentId}/menu-items/add/`;
    return apiCall(ep, { method: 'POST', body: formData }, true);
  },

  async updateMenuItem(establishmentId, menuItemId, formData) {
    const ep = `/establishments/${establishmentId}/menu-items/${menuItemId}/`;
    return apiCall(ep, { method: 'PATCH', body: formData }, true);
  },

  async deleteMenuItem(establishmentId, menuItemId) {
    const ep = `/establishments/${establishmentId}/menu-items/${menuItemId}/`;
    return DELETE_REQ(ep, true);
  }
};


/* ========= Marketplace (Local Vendors) ========= */
const marketplace = {
  async fetchVendors(params = {}) {
    const qs = buildQuery(params);
    const candidates = [
      `/local-vendors/${qs}`,
      `/marketplace/local-vendors/${qs}`,
      `/vendors/local/${qs}`,
      `/vendors/${qs}`,
    ];
    let lastErr;
    for (const ep of candidates) {
      try {
        const resp = await GET(ep, true);
        return Array.isArray(resp) ? { results: resp } : resp;
      } catch (e) {
        lastErr = e;
        if (e?.status && ![404, 405].includes(e.status)) throw e;
      }
    }
    throw lastErr || new ApiError('Endpoint de vendedores locais não encontrado.', 404, null);
  },

  async fetchVendorDetail(id) {
    const candidates = [
      `/local-vendors/${id}/`,
      `/vendors/${id}/`,
      `/marketplace/vendors/${id}/`,
    ];
    let lastErr;
    for (const ep of candidates) {
      try { return await GET(ep, true); }
      catch (e) {
        lastErr = e;
        if (e?.status && ![404, 405].includes(e.status)) throw e;
      }
    }
    throw lastErr || new ApiError('Vendedor não encontrado.', 404, null);
  },

  async fetchVendorProducts(vendorId, params = {}) {
    const qs = buildQuery(params);
    const candidates = [
      `/local-vendors/${vendorId}/products/${qs}`,
      `/vendors/${vendorId}/products/${qs}`,
    ];
    let lastErr;
    for (const ep of candidates) {
      try {
        const resp = await GET(ep, true);
        return Array.isArray(resp) ? { results: resp } : resp;
      } catch (e) {
        lastErr = e;
        if (e?.status && ![404, 405].includes(e.status)) throw e;
      }
    }
    throw lastErr || new ApiError('Produtos do vendedor não encontrados.', 404, null);
  },
};

// ---------------- Vendors / Local Vendors ----------------
const vendors = {
  async me() {
    const candidates = [
      '/marketplace/vendors/me/',
      '/marketplace/local-vendors/me/',
      '/vendors/me/',
      '/local-vendors/me/',
    ];
    return tryEndpoints(candidates, (p) => GET(p, true));
  },

  async listMine() {
    const candidates = [
      '/marketplace/vendors/?mine=1',
      '/marketplace/local-vendors/?mine=1',
      '/vendors/?mine=1',
      '/local-vendors/?mine=1',
    ];
    return tryEndpoints(candidates, (p) => GET(p, true));
  },

  async create(payload) {
    const candidates = [
      '/marketplace/local-vendors/',
      '/marketplace/vendors/',
      '/local-vendors/',
      '/vendors/',
    ];
    return tryEndpoints(candidates, (p) => POST(p, payload, true));
  },

  async fetchProducts(vendorId, qs = '') {
    const q = typeof qs === 'string' ? (qs.startsWith('?') ? qs : `?${qs}`) : '';
    const candidates = [
      `/marketplace/vendors/${vendorId}/products/${q}`,
      `/marketplace/local-vendors/${vendorId}/products/${q}`,
      `/vendors/${vendorId}/products/${q}`,
      `/local-vendors/${vendorId}/products/${q}`,
    ];
    return tryEndpoints(candidates, (p) => GET(p, false));
  },

  async updateProduct(vendorId, productId, formData) {
    const candidates = [
      `/marketplace/vendors/${vendorId}/products/${productId}/`,
      `/marketplace/local-vendors/${vendorId}/products/${productId}/`,
      `/vendors/${vendorId}/products/${productId}/`,
      `/local-vendors/${vendorId}/products/${productId}/`,
    ];
    return tryEndpoints(candidates, (p) => PUT(p, formData, true));
  },

  async createProduct(vendorId, formData) {
    const candidates = [
      `/marketplace/vendors/${vendorId}/products/`,
      `/marketplace/local-vendors/${vendorId}/products/`,
      `/vendors/${vendorId}/products/`,
      `/local-vendors/${vendorId}/products/`,
    ];
    return tryEndpoints(candidates, (p) => POST(p, formData, true));
  },

  async deleteProduct(vendorId, productId) {
    const candidates = [
      `/marketplace/vendors/${vendorId}/products/${productId}/`,
      `/marketplace/local-vendors/${vendorId}/products/${productId}/`,
      `/vendors/${vendorId}/products/${productId}/`,
      `/local-vendors/${vendorId}/products/${productId}/`,
    ];
    return tryEndpoints(candidates, (p) => DELETE_REQ(p, true));
  },
};



/* ========= Products ========= */
const products = {
  async search(query = '') {
    const qs =
      typeof query === 'string'
        ? (query.startsWith('?') ? query : query ? `?${query}` : '')
        : buildQuery(query || {});

    const candidates = [
      `/marketplace/products/${qs}`,
      `/products/${qs}`,
      `/produtos/${qs}`,
      `/items/${qs}`,
      `/itens/${qs}`,
    ];

    let lastErr;
    for (const ep of candidates) {
      try {
        const data = await GET(ep, true);
        if (Array.isArray(data)) return { results: data };
        return data ?? { results: [] };
      } catch (e) {
        lastErr = e;
        if (e?.status && ![404, 405].includes(e.status)) throw e;
      }
    }
    return { results: [] };
  },

  async fetchDetail(idOrSlug) {
    const id = encodeURIComponent(idOrSlug);
    const candidates = [
      `/marketplace/products/${id}/`,
      `/products/${id}/`,
      `/produtos/${id}/`,
      `/items/${id}/`,
      `/itens/${id}/`,
    ];
    let lastErr;
    for (const ep of candidates) {
      try {
        return await GET(ep, true);
      } catch (e) {
        lastErr = e;
        if (e?.status && ![404, 405].includes(e.status)) throw e;
      }
    }
    throw lastErr || new ApiError('Produto não encontrado.', 404, null);
  },

  async listCategories() {
    const candidates = [
      '/products/categories/',
      '/produtos/categorias/',
      '/marketplace/categories/',
      '/marketplace/products/categories/',
    ];
    let lastErr;
    for (const ep of candidates) {
      try {
        const data = await GET(ep, true);
        if (Array.isArray(data?.results)) return data.results;
        if (Array.isArray(data)) return data;
        if (Array.isArray(data?.categories)) return data.categories;
        return [];
      } catch (e) {
        lastErr = e;
        if (e?.status && ![404, 405].includes(e.status)) throw e;
      }
    }
    return [];
  },

  async fetchByVendor(vendorId, extraQuery = '') {
    const qs = typeof extraQuery === 'string'
      ? (extraQuery.startsWith('?') ? extraQuery : extraQuery ? `?${extraQuery}` : '')
      : buildQuery(extraQuery || {});

    const id = encodeURIComponent(vendorId);
    const candidates = [
      `/marketplace/vendors/${id}/products/${qs}`,
      `/vendors/${id}/products/${qs}`,
      `/local_vendors/${id}/products/${qs}`,
      `/local-vendors/${id}/products/${qs}`,
      `/establishments/${id}/products/${qs}`,
      `/estabelecimentos/${id}/produtos/${qs}`,
      `/fornecedores/${id}/produtos/${qs}`,
      `/produtores/${id}/produtos/${qs}`,
    ];

    let lastErr;
    for (const ep of candidates) {
      try {
        const data = await GET(ep, true);
        if (Array.isArray(data)) return { results: data };
        return data ?? { results: [] };
      } catch (e) {
        lastErr = e;
        if (e?.status && ![404, 405].includes(e.status)) throw e;
      }
    }
    return { results: [] };
  },
};

// ---------------- Carrinho ----------------

/* ========= Checkout / Pedidos ========= */
const checkout = {
  async createOrder(payload) {
    const candidates = [
      ['/checkout/create-order/', payload],
      ['/orders/create/', payload],
      ['/pedidos/criar/', payload],
    ];
    let lastErr;
    for (const [ep, body] of candidates) {
      try { return await POST(ep, body, true); }
      catch (e) {
        lastErr = e;
        if (e?.status && ![404,405,415].includes(e.status)) throw e;
      }
    }
    throw lastErr || new ApiError('Não foi possível criar o pedido.', 400, null);
  },

  async payWithWallet(orderId) {
    const candidates = [
      `/checkout/orders/${orderId}/pay/wallet/`,
      `/orders/${orderId}/pay/wallet/`,
      `/pedidos/${orderId}/pagar/carteira/`,
    ];
    let lastErr;
    for (const ep of candidates) {
      try { return await POST(ep, {}, true); }
      catch (e) {
        lastErr = e;
        if (e?.status && ![404,405,415].includes(e.status)) throw e;
      }
    }
    throw lastErr || new ApiError('Não foi possível processar o pagamento com a carteira.', 400, null);
  },



  async createQuickOrder(payload) {
    // payload: { product_id: <int>, quantity: <int> }
    // O backend deduzirá o restante (usuário, endereço, etc.) do perfil.
    const candidates = [
      ['/checkout/quick-order/', payload],
      ['/orders/quick-create/', payload],
    ];
    let lastErr;
    for (const [ep, body] of candidates) {
      try { return await POST(ep, body, true); }
      catch (e) {
        lastErr = e;
        if (e?.status && ![404,405,415].includes(e.status)) throw e;
      }
    }
    throw lastErr || new ApiError('Não foi possível processar o pedido rápido.', 400, null);
  },




};

/* ========= Orders / Meus Pedidos ========= */
const orders = {
  async fetchList(query = '') {
    const prefix = query ? (query.startsWith('?') ? query : `?${query}`) : '';
    const candidates = [`/orders/${prefix}`, `/pedidos/${prefix}`];
    let lastErr;
    for (const ep of candidates) {
      try {
        const data = await GET(ep, true);
        if (Array.isArray(data)) return { results: data };
        return data ?? { results: [] };
      } catch (e) {
        lastErr = e;
        if (e?.status && ![404,405].includes(e.status)) throw e;
      }
    }
    return { results: [] };
  },

  async fetchDetail(id) {
    const candidates = [
      `/marketplace/local-vendors/${id}/`,
      `/local-vendors/${id}/`,
    ];
    let lastErr;
    for (const ep of candidates) {
      try { return await GET(ep, true); }
      catch (e) {
        lastErr = e;
        if (e?.status && ![404,405].includes(e.status)) throw e;
      }
    }
    throw lastErr || new ApiError('Pedido não encontrado.', 404, null);
  },

  async cancel(id) {
    const candidates = [
      `/orders/${id}/cancel/`,
      `/pedidos/${id}/cancelar/`,
    ];
    let lastErr;
    for (const ep of candidates) {
      try { return await POST(ep, {}, true); }
      catch (e) {
        lastErr = e;
        if (e?.status && ![404,405,415].includes(e.status)) throw e;
      }
    }
    throw lastErr || new ApiError('Não foi possível cancelar o pedido.', 400, null);
  },
};

/* ========= Helpers comuns ========= */
const _SOFT_404 = new Set([404, 405]); // tratar 404/405 como "tente o próximo endpoint"

function _normalizePaginatedList(resp) {
  if (!resp) return { results: [], next: null };
  if (Array.isArray(resp)) return { results: resp, next: null };
  return {
    results: Array.isArray(resp.results) ? resp.results : [],
    next: resp.next ?? null,
  };
}

/* Monta query string com "?" automaticamente */
function buildQuery(params = {}) {
  const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== null);
  if (!entries.length) return '';
  const qs = new URLSearchParams(entries).toString();
  return `?${qs}`;
}

/* ========= CHAT E MÍDIA (ATUALIZADO) ========= */
const chat = {
  async uploadMedia(formData) {
    const body = (typeof FormData !== 'undefined' && formData instanceof FormData)
      ? formData
      : (typeof toFormDataLoose === 'function' ? toFormDataLoose(formData) : formData);

    const candidates = [
      '/chat/upload-media/',
      '/chat/upload/',
      '/mensagens/upload-media/',
    ];

    let lastErr;
    for (const ep of candidates) {
      try {
        // usa POST_FORM para multipart/form-data
        return await POST_FORM(ep, body, true);
      } catch (e) {
        lastErr = e;
        if (!(e?.status && _SOFT_404.has(e.status))) throw e;
      }
    }
    throw lastErr || new ApiError('Não foi possível fazer o upload do arquivo.', 400, null);
  },

  startCall(conversationId, callType) {
    console.log(`Signal: Iniciar chamada de ${callType} para a conversa ${conversationId}`);
  },

  acceptCall(callId) {
    console.log(`Signal: Aceitar chamada ${callId}`);
  },

  endCall(callId) {
    console.log(`Signal: Encerrar chamada ${callId}`);
  },
};

/* ========= Conversas & Mensagens ========= */
const conversas = {
  // Lista de conversas do usuário (normalizada)
  async fetchList() {
    const candidates = ['/conversas/', '/conversations/', '/messages/conversations/'];
    let lastErr;
    for (const ep of candidates) {
      try {
        const data = await GET(ep, true);
        return _normalizePaginatedList(data);
      } catch (e) {
        lastErr = e;
        if (!(e?.status && _SOFT_404.has(e.status))) throw e;
      }
    }
    if (lastErr) throw lastErr;
    return { results: [], next: null };
  },

  // Iniciar conversa privada (DM)
  async startPrivateConversation(otherUserId, actorContext = { type: 'user' }) {
    if (!otherUserId) throw new Error('otherUserId é obrigatório');
    const body = { other_user_id: otherUserId, actor: actorContext };

    const candidates = [
      '/conversas/start-private/',
      '/conversations/start-private/',
      '/dm/start/',
    ];
    let lastErr;
    for (const ep of candidates) {
      try {
        return await POST(ep, body, true);
      } catch (e) {
        lastErr = e;
        if (!(e?.status && _SOFT_404.has(e.status))) throw e;
      }
    }
    throw lastErr || new ApiError('Não foi possível iniciar a conversa.', 400, null);
  },

  // Criar conversa de grupo
  async create(chatData) {
    const candidates = ['/conversas/', '/conversations/'];
    let lastErr;
    for (const ep of candidates) {
      try {
        return await POST(ep, chatData, true);
      } catch (e) {
        lastErr = e;
        if (!(e?.status && _SOFT_404.has(e.status))) throw e;
      }
    }
    throw lastErr || new ApiError('Não foi possível criar a conversa.', 400, null);
  },

  // Marcar conversa como lida
  async markRead(conversationId) {
    const candidates = [
      `/conversas/${conversationId}/mark_read/`,          // <- underscore (alinha com backend)
      `/conversations/${conversationId}/mark_read/`,
      `/mensagens/mark_read/?conversation_id=${conversationId}`,
      `/conversas/${conversationId}/mark-read/`,          // fallback com hífen
      `/conversations/${conversationId}/mark-read/`,
    ];
    let lastErr;
    for (const ep of candidates) {
      try {
        return await POST(ep, {}, true);
      } catch (e) {
        lastErr = e;
        if (!(e?.status && _SOFT_404.has(e.status))) throw e;
      }
    }
    throw lastErr || new ApiError('Falha ao marcar mensagens como lidas.', 400, null);
  },

  // Resumo de não lidas (preferível para o badge do Header)
  async unreadSummary() {
    const candidates = [
      '/conversas/unread_summary/',
      '/conversations/unread-summary/',
      '/messages/unread-summary/',
    ];
    let lastErr;
    for (const ep of candidates) {
      try {
        return await GET(ep, true);
      } catch (e) {
        lastErr = e;
        if (!(e?.status && _SOFT_404.has(e.status))) throw e;
      }
    }

    // Fallback: tentar apenas um "count" legado e mapear
    try {
      const d = await messaging.getUnreadCount();
      const count = d?.count ?? d?.total ?? 0;
      return { total_unread: Number(count) || 0, by_conversation: {} };
    } catch (_) {
      // fallback “zero”
      return { total_unread: 0, by_conversation: {} };
    }
  },

  // (Opcional) Atalho para buscar mensagens via objeto messaging
  async fetchMessages(conversationId, page = 1) {
    const resp = await messaging.fetchMessages(conversationId, page);
    return Array.isArray(resp?.results) ? resp.results : (resp?.results ?? []);
  },
};

const messaging = {
  // Lista paginada de mensagens de uma conversa (normalizado)
  async fetchMessages(conversationId, page = 1) {
    const qs = buildQuery({ page });
    const candidates = [
      `/conversas/${conversationId}/messages/${qs}`,      // rota principal (ViewSet action)
      `/conversations/${conversationId}/messages/${qs}`,
      `/mensagens/?conversa=${conversationId}&page=${page}`, // legado
      `/messages/?conversation_id=${conversationId}&page=${page}`,
      `/dm/${conversationId}/messages/${qs}`,
    ];
    let lastErr;
    for (const ep of candidates) {
      try {
        const data = await GET(ep, true);
        return _normalizePaginatedList(data);
      } catch (e) {
        lastErr = e;
        if (!(e?.status && _SOFT_404.has(e.status))) throw e;
      }
    }
    if (lastErr) throw lastErr;
    return { results: [], next: null };
  },

  // Contagem global de não lidas (legado); prefira conversas.unreadSummary()
  async getUnreadCount() {
    try {
      return await GET('/conversas/unread_count/', true);
    } catch (e1) {
      try { return await GET('/messages/unread-count/', true); }
      catch (e2) { throw e1; }
    }
  },
};


/* ========= Publicações / Receitas (com multipart + aliases + fallbacks) ========= */
const publicacoes = {
  async fetchList(query = '') {
    const prefix = query ? (query.startsWith('?') ? query : `?${query}`) : '';
    try {
      return await GET(`/publicacoes/${prefix}`, true);
    } catch {
      // fallbacks caso backend exponha /posts/
      return GET(`/posts/${prefix}`, true);
    }
  },

  async fetchDetail(id) {
    const candidates = [
      `/publicacoes/${id}/`,
      `/posts/${id}/`,
      `/feed/posts/${id}/`,
    ];
    let lastErr;
    for (const ep of candidates) {
      try { return await GET(ep, true); }
      catch (e) { lastErr = e; if (e?.status && ![404,405].includes(e.status)) throw e; }
    }
    throw lastErr || new ApiError('Publicação não encontrada.', 404, null);
  },
 async create(data) {
    const fd = toLooseFD(data || {});
    // NOVO: Adiciona a rota correta ao início da lista de candidatos
    const candidates = [
      '/publicacoes/',
      '/posts/',
      '/feed/posts/',
    ];
    let lastErr;
    for (const ep of candidates) {
      try {
        return await apiCall(ep, { method: 'POST', body: fd }, true);
      } catch (e) {
        lastErr = e;
        if (!(e?.status && [400, 404, 405, 415, 500].includes(e.status))) throw e;
      }
    }
    throw lastErr || new ApiError('Não foi possível criar a publicação.', 400, null);
  },

  async update(id, data) {
    const fd = toLooseFD(data || {});
    const candidates = [
      `/publicacoes/${id}/`,
      `/posts/${id}/`,
      `/feed/posts/${id}/`,
    ];
    let lastErr;
    for (const ep of candidates) {
      try {
        return await apiCall(ep, { method: 'PATCH', body: fd }, true);
      } catch (e) {
        lastErr = e;
        if (!(e?.status && [400, 404, 405, 415, 500].includes(e.status))) throw e;
      }
    }
    throw lastErr || new ApiError('Não foi possível atualizar a publicação.', 400, null);
  },

  async delete(id) {
    const candidates = [
      `/publicacoes/${id}/`,
      `/posts/${id}/`,
      `/feed/posts/${id}/`,
    ];
    let lastErr;
    for (const ep of candidates) {
      try { return await DELETE_REQ(ep, true); }
      catch (e) { lastErr = e; if (e?.status && ![404,405].includes(e.status)) throw e; }
    }
    throw lastErr || new ApiError('Não foi possível excluir a publicação.', 400, null);
  },
};

const receitas = {
  async fetchList(query = '') {
    const prefix = query ? (query.startsWith('?') ? query : `?${query}`) : '';
    try {
      return await GET(`/receitas/${prefix}`, true);
    } catch {
      return GET(`/recipes/${prefix}`, true);
    }
  },

  async fetchDetail(id) {
    const candidates = [
      `/receitas/${id}/`,
      `/recipes/${id}/`,
    ];
    let lastErr;
    for (const ep of candidates) {
      try { return await GET(ep, true); }
      catch (e) { lastErr = e; if (e?.status && ![404,405].includes(e.status)) throw e; }
    }
    throw lastErr || new ApiError('Receita não encontrada.', 404, null);
  },

  async create(data) {
    const fd = toLooseFD(data || {});
    // NOVO: Adiciona a rota correta ao início da lista de candidatos
    const candidates = ['/receitas/', '/recipes/'];
    let lastErr;
    for (const ep of candidates) {
      try {
        return await apiCall(ep, { method: 'POST', body: fd }, true);
      } catch (e) {
        lastErr = e;
        if (!(e?.status && [400, 404, 405, 415, 500].includes(e.status))) throw e;
      }
    }
    throw lastErr || new ApiError('Não foi possível criar a receita.', 400, null);
  },

  async update(id, data) {
    const fd = toLooseFD(data || {});
    const candidates = [
      `/receitas/${id}/`,
      `/recipes/${id}/`,
    ];
    let lastErr;
    for (const ep of candidates) {
      try {
        return await apiCall(ep, { method: 'PATCH', body: fd }, true);
      } catch (e) {
        lastErr = e;
        if (!(e?.status && [400, 404, 405, 415, 500].includes(e.status))) throw e;
      }
    }
    throw lastErr || new ApiError('Não foi possível atualizar a receita.', 400, null);
  },

  async delete(id) {
    const candidates = [
      `/receitas/${id}/`,
      `/recipes/${id}/`,
    ];
    let lastErr;
    for (const ep of candidates) {
      try { return await DELETE_REQ(ep, true); }
      catch (e) { lastErr = e; if (e?.status && ![404,405].includes(e.status)) throw e; }
    }
    throw lastErr || new ApiError('Não foi possível excluir a receita.', 400, null);
  },


  async fetchMapaCulinario(params = {}) {
    const qs = new URLSearchParams(params).toString();
    const paths = [
      `/receitas/mapa-culinario/?${qs}`,
      `/receitas/mapa/?${qs}`,
      `/culinary-map/?${qs}`,
    ];
    for (const p of paths) {
      try {
        return await GET(p, true); // sua função GET existente já prefixa /api
      } catch (e) {
        const status = e?.status || e?.httpStatus || e?.response?.status;
        if (status && status !== 404) throw e; // só ignora se for 404
      }
    }
    throw new ApiError(404, 'Not Found');
  },
};

/* ========= Concursos / Contests ========= */
const contests = {
  async fetchList(query = '') {
    const prefix = query ? (query.startsWith('?') ? query : `?${query}`) : '';
    try {
      return await GET(`/contests/${prefix}`, true);
    } catch {
      return GET(`/concursos/${prefix}`, true);
    }
  },
  async fetchDetail(id) {
    try {
      return await GET(`/contests/${id}/`, true);
    } catch {
      return GET(`/concursos/${id}/`, true);
    }
  },
  async fetchSubmissions(contestId) {
    const candidates = [
      `/contests/${contestId}/submissions/`,
      `/concursos/${contestId}/submissions/`,
      `/concursos/${contestId}/submissoes/`,
    ];
    let lastErr;
    for (const ep of candidates) {
      try {
        return await GET(ep, true);
      } catch (e) {
        lastErr = e;
        if (e?.status && ![404, 405].includes(e.status)) throw e;
      }
    }
    throw lastErr || new ApiError('Endpoint de submissões do concurso não encontrado.', 404, null);
  },
  async toggleVote(submissionId) {
    const candidates = [
      `/contests/submissions/${submissionId}/vote/toggle/`,
      `/concursos/submissoes/${submissionId}/vote/toggle/`,
      `/concursos/submissoes/${submissionId}/toggle_vote/`,
    ];
    let lastErr;
    for (const ep of candidates) {
      try {
        return await POST(ep, {}, true);
      } catch (e) {
        lastErr = e;
        if (e?.status && ![404, 405].includes(e.status)) throw e;
      }
    }
    throw lastErr || new ApiError('Endpoint de voto do concurso não encontrado.', 404, null);
  },
  async fetchRanking(contestId) {
    const candidates = [
      `/contests/${contestId}/ranking/`,
      `/concursos/${contestId}/ranking/`,
    ];
    let lastErr;
    for (const ep of candidates) {
      try {
        return await GET(ep, true);
      } catch (e) {
        lastErr = e;
        if (e?.status && ![404, 405].includes(e.status)) throw e;
      }
    }
    throw lastErr || new ApiError('Endpoint de ranking do concurso não encontrado.', 404, null);
  },
};


/* ========= Favoritos ========= */
const favorites = {
  async fetchList(query = '') {
    const prefix = query ? (query.startsWith('?') ? query : `?${query}`) : '';
    const candidates = [
      `/favorites/${prefix}`,
      `/favoritos/${prefix}`,
      `/interactions/favorites/${prefix}`,
    ];
    let lastErr;
    for (const ep of candidates) {
      try { 
        return await GET(ep, true); 
      } catch (e) {
        lastErr = e;
        // se não for “rota não encontrada/indisponível”, propagamos o erro
        if (e?.status && ![404, 405].includes(e.status)) throw e;
      }
    }
    // fallback caso o backend não tenha endpoint de lista
    return { results: [] };
  },
};



/* ========= Groups / Grupos ========= */
const groups = {
  async fetchList(query = '') {
    const prefix = query ? (query.startsWith('?') ? query : `?${query}`) : '';
    try {
      return await GET(`/groups/${prefix}`, true);
    } catch {
      return GET(`/grupos/${prefix}`, true);
    }
  },

  async fetchDetail(id) {
    try {
      return await GET(`/groups/${id}/`, true);
    } catch {
      return GET(`/grupos/${id}/`, true);
    }
  },

  // Força multipart para evitar erros com arquivos/imagens
  async create(data) {
    const fd = toFormDataLoose(data || {});
    const candidates = ['/groups/', '/grupos/'];
    let lastErr;
    for (const ep of candidates) {
      try {
        return await apiCall(ep, { method: 'POST', body: fd }, true);
      } catch (e) {
        lastErr = e;
        if (e?.status && ![400, 404, 405, 415].includes(e.status)) {
          throw e;
        }
      }
    }
    throw lastErr || new ApiError('Não foi possível criar o grupo.', 400, null);
  },

  async update(id, formDataOrJson) {
    const body = toFormDataIfFiles(formDataOrJson ?? {});
    const options = isFormData(body)
      ? { method: 'PATCH', body }
      : { method: 'PATCH', body: formDataOrJson ?? {} };

    try {
      return await apiCall(`/groups/${id}/`, options, true);
    } catch {
      return apiCall(`/grupos/${id}/`, options, true);
    }
  },

  // Membership / adesões
  async fetchMembershipRequests(groupId) {
    try {
      return await GET(`/groups/${groupId}/membership_requests/`, true);
    } catch {
      return GET(`/grupos/${groupId}/membership_requests/`, true);
    }
  },

  async processJoinRequest(groupId, requestId, action) {
    try {
      return await POST(`/groups/${groupId}/membership_requests/${requestId}/${action}/`, {}, true);
    } catch {
      try {
        return await POST(`/groups/${groupId}/membership_requests/${requestId}/`, { action }, true);
      } catch {
        return POST(`/grupos/${groupId}/membership_requests/${requestId}/`, { action }, true);
      }
    }
  },

  async sendJoinRequest(groupId) {
    try {
      return await POST(`/groups/${groupId}/join_request/`, {}, true);
    } catch {
      return POST(`/grupos/${groupId}/join_request/`, {}, true);
    }
  },

  async addMember(groupId, userId) {
    try {
      return await POST(`/groups/${groupId}/members/`, { user_id: userId }, true);
    } catch {
      return POST(`/grupos/${groupId}/members/`, { user_id: userId }, true);
    }
  },

  async removeMember(groupId, userId) {
    try {
      return await DELETE_REQ(`/groups/${groupId}/members/${userId}/`, true);
    } catch {
      try {
        return await DELETE_REQ(`/grupos/${groupId}/members/${userId}/`, true);
      } catch {
        try {
          return await POST(`/groups/${groupId}/remove_member/`, { user_id: userId }, true);
        } catch {
          return await POST(`/grupos/${groupId}/remove_member/`, { user_id: userId }, true);
        }
      }
    }
  },

  async updateMemberRole(groupId, userId, role) {
    try {
      return await PATCH(`/groups/${groupId}/members/${userId}/`, { role }, true);
    } catch {
      try {
        return await POST(`/groups/${groupId}/update_member_role/`, { user_id: userId, role }, true);
      } catch {
        return POST(`/grupos/${groupId}/update_member_role/`, { user_id: userId, role }, true);
      }
    }
  },

  // Eventos
  async fetchEvents(groupId) {
    try {
      return await GET(`/groups/${groupId}/events/`, true);
    } catch {
      return GET(`/grupos/${groupId}/events/`, true);
    }
  },

  async createEvent(groupId, data) {
    try {
      return await POST(`/groups/${groupId}/events/`, data, true);
    } catch {
      return POST(`/grupos/${groupId}/events/`, data, true);
    }
  },

  async updateEvent(groupId, eventId, data) {
    try {
      return await PATCH(`/groups/${groupId}/events/${eventId}/`, data, true);
    } catch {
      return PATCH(`/grupos/${groupId}/events/${eventId}/`, data, true);
    }
  },

  async deleteEvent(groupId, eventId) {
    try {
      return await DELETE_REQ(`/groups/${groupId}/events/${eventId}/`, true);
    } catch {
      return DELETE_REQ(`/grupos/${groupId}/events/${eventId}/`, true);
    }
  },

  async joinLeaveEvent(groupId, eventId, action) {
    try {
      return await POST(`/groups/${groupId}/events/${eventId}/${action}/`, {}, true);
    } catch {
      return POST(`/grupos/${groupId}/events/${eventId}/${action}/`, {}, true);
    }
  },

  // Conteúdos do grupo
  async fetchGroupMealPlans(groupId) {
    try {
      return await GET(`/groups/${groupId}/meal_plans/`, true);
    } catch {
      return GET(`/grupos/${groupId}/meal_plans/`, true);
    }
  },

  async fetchGroupShoppingLists(groupId) {
    try {
      return await GET(`/groups/${groupId}/shopping_lists/`, true);
    } catch {
      return GET(`/grupos/${groupId}/shopping_lists/`, true);
    }
  },
};





/* ========= Search ========= */
const search = {
  async searchContent(q, type = '', extraQuery = '') {
    const baseQs = buildQuery({ q, type: (type || '').trim() || undefined });
    const extra = (extraQuery || '').trim().replace(/^\?/, '');
    const qs = extra ? (baseQs ? `${baseQs}&${extra}` : `?${extra}`) : baseQs;
    try {
      return await GET(`/search/content/${qs}`, true);
    } catch {
      return GET(`/busca/${qs}`, true);
    }
  },
};





// ===== Helpers exclusivos do módulo de Meal Plans (UNIQUE – manter só este bloco) =====
const mpToISODate = (d) => {
  if (!d) return null;
  if (d instanceof Date) return d.toISOString().slice(0, 10);
  const dt = new Date(d);
  return Number.isNaN(dt.getTime()) ? null : dt.toISOString().slice(0, 10);
};

const mpNormalizeMealItem = (it = {}) => {
  const date =
    mpToISODate(it.date ?? it.data ?? it.day ?? it.dia) ||
    (typeof it.date === 'string' ? it.date : null);

  const mealRaw = it.meal ?? it.refeicao ?? it.meal_type ?? it.tipo ?? 'lunch';
  const meal = String(mealRaw).toLowerCase();

  const recipe_id =
    it.recipe_id ?? it.recipeId ?? it.receita_id ?? it.receitaId ??
    it.recipe?.id ?? it.receita?.id ?? null;

  const notes = it.notes ?? it.observacoes ?? it.obs ?? '';
  const quantity = Number(it.quantity ?? it.qtd ?? 1) || 1;

  return { date, meal, recipe_id, notes, quantity };
};

// ATENÇÃO: sem campo "public". Somente privado (default) ou colaborativo (is_collaborative).
const mpNormalizeMealPlan = (plan = {}) => {
  const name = plan.name ?? plan.title ?? plan.nome ?? 'Plano de Refeições';
  const description = plan.description ?? plan.descricao ?? '';

  const start_date = mpToISODate(
    plan.start_date ?? plan.startDate ?? plan.data_inicio ?? plan.inicio
  );
  const end_date = mpToISODate(
    plan.end_date ?? plan.endDate ?? plan.data_fim ?? plan.fim
  );

  const itemsArray = Array.isArray(plan.items)
    ? plan.items
    : Array.isArray(plan.meals)
    ? plan.meals
    : Array.isArray(plan.itens)
    ? plan.itens
    : [];

  const items = itemsArray.map(mpNormalizeMealItem);
  const filteredItems = items.filter(
    (i) => i.date && (i.recipe_id != null || i.notes || i.meal)
  );

  // Somente “colaborativo” (boolean) e, opcionalmente, collaborators / group
  const is_collaborative = !!(plan.is_collaborative ?? plan.colaborativo);
  const collaborators = Array.isArray(plan.collaborators) ? plan.collaborators : undefined;
  const group = plan.group ?? plan.group_id ?? plan.grupo ?? undefined;

  return { name, description, start_date, end_date, items: filteredItems, is_collaborative, collaborators, group };
};

// ================== Meal Plans API (único – manter só este objeto) ==================
const mealPlans = {
  async fetchList(query = '') {
    // SE não vier nenhum filtro, force scope=mine
    const qs =
      typeof query === 'string'
        ? (query.trim()
            ? (query.startsWith('?') ? query : `?${query}`)
            : '?scope=mine')
        : (() => {
            const obj = query || {};
            if (!('scope' in obj)) obj.scope = 'mine';
            return buildQuery(obj);
          })();

    const candidates = [
      `/meal-plans/${qs}`,
      `/planos_refeicao/${qs}`,
      `/planos-refeicao/${qs}`,
    ];
    let lastErr;
    for (const ep of candidates) {
      try {
        const data = await GET(ep, true);
        if (Array.isArray(data)) return { results: data };
        return data ?? { results: [] };
      } catch (e) {
        lastErr = e;
        const s = e?.status;
        if (s && s !== 404 && s !== 405) throw e;
      }
    }
    return { results: [] };
  },


  // Açúcares
  fetchMine()   { return this.fetchList({ scope: 'mine'   }); },
  fetchCollab() { return this.fetchList({ scope: 'collab' }); },
  fetchAll()    { return this.fetchList({ scope: 'all'    }); },

  async fetchDetail(id) {
    const candidates = [
      `/meal-plans/${id}/`,
      `/planos_refeicao/${id}/`,
      `/planos-refeicao/${id}/`,
    ];
    let lastErr;
    for (const ep of candidates) {
      try { return await GET(ep, true); }
      catch (e) {
        lastErr = e;
        const s = e?.status;
        if (s && s !== 404 && s !== 405) throw e;
      }
    }
    throw lastErr || new ApiError('Plano de refeição não encontrado.', 404, null);
  },

  async create(plan) {
    const base = mpNormalizeMealPlan(plan);

    const payloads = [
      { body: base, isForm: false },
      { body: { ...base, meals: base.items, items: undefined }, isForm: false }, // compat legada
      { body: (() => {
          const fd = new FormData();
          Object.entries(base).forEach(([k, v]) => {
            if (v == null) return;
            if (k === 'items' || k === 'collaborators') {
              fd.append(k, JSON.stringify(v));
            } else {
              fd.append(k, v);
            }
          });
          return fd;
        })(), isForm: true
      },
    ];

    const endpoints = ['/meal-plans/', '/planos_refeicao/', '/planos-refeicao/'];

    let lastErr;
    for (const p of payloads) {
      for (const ep of endpoints) {
        try {
          if (p.isForm) return await POST_FORM(ep, p.body, true);
          return await POST(ep, p.body, true);
        } catch (e) {
          lastErr = e;
          const s = e?.status;
          if (s && s !== 404 && s !== 405) throw e;
        }
      }
    }
    throw lastErr || new ApiError('Não foi possível criar o plano de refeição.', 500, null);
  },

  async update(id, plan) {
    const base = mpNormalizeMealPlan(plan);
    const endpoints = [
      `/meal-plans/${id}/`,
      `/planos_refeicao/${id}/`,
      `/planos-refeicao/${id}/`,
    ];
    let lastErr;
    for (const ep of endpoints) {
      try { return await PATCH(ep, base, true); }
      catch (e) {
        lastErr = e;
        const s = e?.status;
        if (s && s !== 404 && s !== 405) throw e;
      }
    }
    throw lastErr || new ApiError('Não foi possível atualizar o plano de refeição.', 500, null);
  },

  async remove(id) {
    const endpoints = [
      `/meal-plans/${id}/`,
      `/planos_refeicao/${id}/`,
      `/planos-refeicao/${id}/`,
    ];
    let lastErr;
    for (const ep of endpoints) {
      try { return await DELETE_REQ(ep, true); }
      catch (e) {
        lastErr = e;
        const s = e?.status;
        if (s && s !== 404 && s !== 405) throw e;
      }
    }
    throw lastErr || new ApiError('Não foi possível remover o plano de refeição.', 500, null);
  },

  // alias compat com páginas que chamam "delete"
  async delete(id) { return this.remove(id); },

  // Detalhes do plano: receitas, mutações e geração de lista
  async addRecipeToPlan(planId, payload) {
    const candidates = [
      `/meal-plans/${planId}/add-recipe/`,
      `/planos_refeicao/${planId}/add-recipe/`,
      `/planos-refeicao/${planId}/add-recipe/`,
    ];
    return tryEndpoints(candidates, (ep) => POST(ep, payload, true));
  },

  async removeRecipeFromPlan(planId, recipeInPlanId) {
    const candidates = [
      `/meal-plans/${planId}/recipes/${recipeInPlanId}/remove/`,
      `/planos_refeicao/${planId}/recipes/${recipeInPlanId}/remove/`,
      `/planos-refeicao/${planId}/recipes/${recipeInPlanId}/remove/`,
    ];
    return tryEndpoints(candidates, (ep) => DELETE_REQ(ep, true));
  },

  async generateShoppingList(planId) {
    const candidates = [
      `/meal-plans/${planId}/generate-shopping-list/`,
      `/planos_refeicao/${planId}/generate-shopping-list/`,
      `/planos-refeicao/${planId}/generate-shopping-list/`,
    ];
    return tryEndpoints(candidates, (ep) => POST(ep, {}, true));
  },
};



/* ========= WALLET / CARTEIRA (Versão Atualizada) ========= */

const wallet = {
    /**
     * Helper interno para tentar uma lista de endpoints sequencialmente.
     * @param {'GET'|'POST'|'PATCH'|'DELETE'} method - O método HTTP.
     * @param {string[]} candidates - Array de caminhos de endpoint para tentar.
     * @param {object} [payload] - O corpo da requisição para POST/PATCH.
     * @param {object} [options] - Opções extras para a chamada de API (ex: headers).
     * @returns {Promise<any>} - O resultado da primeira chamada bem-sucedida.
     * @private
     */


    async getTransactions({ page } = {}) {
        const qs = buildQuery({ page });
        // ATUALIZADO: A primeira opção agora é o endpoint correto.
        const candidates = [
            `/wallet/transactions/${qs}`, // Caminho correto
            `/carteira/transacoes/${qs}`,
            `/carteira/movimentos/${qs}`
        ];
        const data = await this._tryEndpoints('GET', candidates);
        if (Array.isArray(data)) return { results: data, next: null };
        return data ?? { results: [], next: null };
    },
    async _tryEndpoints(method, candidates, payload = null, options = {}) {
        let lastErr;
        for (const endpoint of candidates) {
            try {
                switch (method.toUpperCase()) {
                    case 'GET':
                        return await GET(endpoint, true);
                    case 'POST':
                        return await apiCall(endpoint, { method: 'POST', body: payload, ...options }, true);
                    case 'PATCH':
                        return await apiCall(endpoint, { method: 'PATCH', body: payload, ...options }, true);
                    case 'DELETE':
                        return await DELETE_REQ(endpoint, true);
                    default:
                        throw new Error(`Método HTTP não suportado: ${method}`);
                }
            } catch (e) {
                lastErr = e;
                // Continua para o próximo candidato apenas em erros de "não encontrado" ou "método não permitido".
                if (e?.status && ![404, 405].includes(e.status)) {
                    throw e; // Lança outros erros (ex: 400, 401, 500) imediatamente.
                }
            }
        }
        // Se todas as tentativas falharem, lança o último erro capturado.
        throw lastErr || new ApiError('Endpoint da carteira não encontrado.', 404, null);
    },

    /**
     * Busca o resumo da carteira do usuário logado.
     * @returns {Promise<{available_cents: number, pending_cents: number, currency: string}>}
     */
    async getSummary() {
        const candidates = ['/wallet/summary/', '/carteira/resumo/'];
        return this._tryEndpoints('GET', candidates);
    },

    /**
     * Busca o histórico de transações do usuário, com suporte a paginação.
     * @param {{page?: number}} params - Parâmetros de paginação.
     * @returns {Promise<{results: any[], next: string|null}>}
     */
    async getTransactions({ page } = {}) {
        const qs = buildQuery({ page });
        const candidates = [
            `/wallet/transactions/${qs}`,
            `/carteira/transacoes/${qs}`,
            `/carteira/movimentos/${qs}`
        ];
        const data = await this._tryEndpoints('GET', candidates);
        
        // Normaliza a resposta para garantir o formato paginado
        if (Array.isArray(data)) return { results: data, next: null };
        return data ?? { results: [], next: null };
    },

    /**
     * Inicia uma intenção de depósito na carteira.
     * @param {{amount_cents: number, method: string, currency?: string, metadata?: object, idempotencyKey?: string}} params
     * @returns {Promise<any>}
     */
    async createDepositIntent({ amount_cents, method = 'pix', currency = 'AOA', metadata, idempotencyKey }) {
        const body = { amount_cents, method, currency, metadata };
        const candidates = ['/wallet/deposits/intent/', '/carteira/depositos/intent/'];
        const options = { headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined };
        return this._tryEndpoints('POST', candidates, body, options);
    },

    /**
     * Busca os métodos de saque salvos pelo usuário.
     * @returns {Promise<{results: any[]}>}
     */
    async getWithdrawalMethods() {
        const candidates = ['/wallet/withdrawal_methods/', '/carteira/metodos_saque/'];
        const data = await this._tryEndpoints('GET', candidates);
        return data ?? { results: [] };
    },

    /**
     * Solicita um saque da carteira.
     * @param {{amount_cents: number, method_id: string, currency?: string, metadata?: object, idempotencyKey?: string}} params
     * @returns {Promise<any>}
     */
    async requestWithdrawal({ amount_cents, method_id, currency = 'AOA', metadata, idempotencyKey }) {
        const body = { amount_cents, method_id, currency, metadata };
        const candidates = ['/wallet/withdrawals/', '/carteira/saques/'];
        const options = { headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined };
        return this._tryEndpoints('POST', candidates, body, options);
    },

    /**
     * Transfere fundos para outro usuário da plataforma.
     * @param {{to_user_id: number, amount_cents: number, memo?: string, idempotencyKey?: string}} params
     * @returns {Promise<any>}
     */
    async transfer({ to_user_id, amount_cents, memo, idempotencyKey }) {
        const body = { to_user_id, amount_cents, memo }; // Corrigido para incluir 'memo'
        const candidates = ['/wallet/transfer/', '/carteira/transferir/'];
        const options = { headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined };
        return this._tryEndpoints('POST', candidates, body, options);
    },
};

/* ========= Shopping Lists ========= */
const shoppingLists = {
    async fetchList(query = '') {
      const qs =
        typeof query === 'string'
          ? (query.startsWith('?') ? query : query ? `?${query}` : '')
          : buildQuery(query || {});
      const candidates = [
        `/shopping-lists/${qs}`,
        `/listas_compra/${qs}`,
        `/listas-de-compras/${qs}`,
      ];
      let lastErr;
      for (const ep of candidates) {
        try {
          const data = await GET(ep, true);
          if (Array.isArray(data)) return { results: data };
          return data ?? { results: [] };
        } catch (e) {
          lastErr = e;
          if (e?.status && ![404, 405].includes(e.status)) throw e;
        }
      }
      return { results: [] };
    },
    
    async fetchDetail(id) {
      const candidates = [
        `/shopping-lists/${id}/`,
        `/listas_compra/${id}/`,
        `/listas-de-compras/${id}/`,
      ];
      let lastErr;
      for (const ep of candidates) {
        try { return await GET(ep, true); }
        catch (e) { lastErr = e; if (e?.status && ![404, 405].includes(e.status)) throw e; }
      }
      throw lastErr || new ApiError('Lista de compras não encontrada.', 404, null);
    },
    
    async create(payload) {
      const candidates = ['/shopping-lists/', '/listas_compra/', '/listas-de-compras/'];
      let lastErr;
      for (const ep of candidates) {
        try { return await POST(ep, payload, true); }
        catch (e) { lastErr = e; if (e?.status && ![404, 405].includes(e.status)) throw e; }
      }
      throw lastErr || new ApiError('Não foi possível criar a lista de compras.', 400, null);
    },
    
    async update(id, payload) {
      const candidates = [
        `/shopping-lists/${id}/`,
        `/listas_compra/${id}/`,
        `/listas-de-compras/${id}/`,
      ];
      let lastErr;
      for (const ep of candidates) {
        try { return await PATCH(ep, payload, true); }
        catch (e) { lastErr = e; if (e?.status && ![404, 405, 415].includes(e.status)) throw e; }
      }
      throw lastErr || new ApiError('Não foi possível atualizar a lista.', 400, null);
    },
    
    async delete(id) {
      const candidates = [
        `/shopping-lists/${id}/`,
        `/listas_compra/${id}/`,
        `/listas-de-compras/${id}/`,
      ];
      let lastErr;
      for (const ep of candidates) {
        try { return await DELETE_REQ(ep, true); }
        catch (e) { lastErr = e; if (e?.status && ![404, 405].includes(e.status)) throw e; }
      }
      const postFallbacks = [
        `/shopping-lists/${id}/delete/`,
        `/listas_compra/${id}/apagar/`,
        `/listas-de-compras/${id}/delete/`,
      ];
      for (const ep of postFallbacks) {
        try { return await POST(ep, {}, true); }
        catch (e) { lastErr = e; if (e?.status && ![404, 405].includes(e.status)) throw e; }
      }
      throw lastErr || new ApiError('Não foi possível excluir a lista.', 400, null);
    },
    
    async addItemToList(listId, itemData) {
      const candidates = [
        `/shopping-lists/${listId}/items/add/`,
        `/listas_compra/${listId}/adicionar_item/`,
      ];
      let lastErr;
      for (const ep of candidates) {
        try { return await POST(ep, itemData, true); }
        catch (e) { lastErr = e; if (e?.status && ![404, 405].includes(e.status)) throw e; }
      }
      throw lastErr || new ApiError('Não foi possível adicionar o item à lista.', 400, null);
    },
    
    async updateItemInList(listId, itemId, itemData) {
      const candidates = [
        `/shopping-lists/${listId}/items/${itemId}/`,
        `/listas_compra/${listId}/items/${itemId}/`,
      ];
      let lastErr;
      for (const ep of candidates) {
        try { return await PATCH(ep, itemData, true); }
        catch (e) { lastErr = e; if (e?.status && ![404, 405].includes(e.status)) throw e; }
      }
      const fallbacks = [`/shopping-lists/${listId}/items/${itemId}/mark-checked/`];
      for (const ep of fallbacks) {
        try { return await POST(ep, itemData, true); }
        catch (e) { lastErr = e; if (e?.status && ![404, 405].includes(e.status)) throw e; }
      }
      throw lastErr || new ApiError('Não foi possível atualizar o item na lista.', 400, null);
    },
    
    async removeItemFromList(listId, itemId) {
      const candidates = [
        `/shopping-lists/${listId}/items/${itemId}/`,
        `/listas_compra/${listId}/items/${itemId}/`,
        `/shopping-lists/${listId}/items/${itemId}/remove/`,
        `/listas_compra/${listId}/remover_item/`,
      ];
      let lastErr;
      for (const ep of candidates) {
        try { return await DELETE_REQ(ep, true); }
        catch (e) { lastErr = e; if (e?.status && ![404, 405].includes(e.status)) throw e; }
      }
      throw lastErr || new ApiError('Não foi possível remover o item da lista.', 400, null);
    },
};

/* ========= AI Generator ========= */
const aiGenerator = {
  async generateRecipe(payload) {
    const candidates = ['/gerador/gerar/', '/generator/generate/'];
    let lastErr;
    for (const ep of candidates) {
      try { return await POST(ep, payload, true); }
      catch (e) {
        lastErr = e;
        if (e?.status && ![404, 405, 415].includes(e.status)) throw e;
      }
    }
    throw lastErr || new ApiError('Não foi possível gerar a receita.', 400, null);
  },

  async fetchHistory() {
    const candidates = ['/gerador/historico/', '/generator/history/'];
    let lastErr;
    for (const ep of candidates) {
      try { return await GET(ep, true); }
      catch (e) {
        lastErr = e;
        if (e?.status && ![404, 405].includes(e.status)) throw e;
      }
    }
    return { results: [] };
  },
};

/* ========= Social (likes, favoritos, reações, follow) ========= */
const _SOFT_FALLBACK_STATUS = new Set([404, 405, 415, 500]);

// --- helpers de normalização (mantém o front feliz com qualquer variação do backend) ---
function _toBool(v) {
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v !== 0;
  if (typeof v === "string") return ["1", "true", "yes", "on", "following"].includes(v.toLowerCase());
  return false;
}

function _num(v, d = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
}

function _sumObjValues(obj) {
  return Object.values(obj || {}).reduce((a, v) => a + (Number(v) || 0), 0);
}

function normalizeFollowResponse(res) {
  const raw = res || {};

  // evita misturar ?? com ||
  const statusIsFollowing = (raw.status === "following") || (raw.status === "followed");

  const followingCandidate =
    (raw.is_following ?? raw.following ?? raw.isFollowing);

  const is_following = _toBool(
    (followingCandidate ?? statusIsFollowing ?? false)
  );

  const followersCandidate =
    (raw.followers_count ?? raw.followersCount ?? raw.followers ?? raw.count ?? 0);

  const followers_count = _num(followersCandidate, 0);

  return {
    is_following,
    followers_count,
    _raw: res
  };
}


function normalizeReactionResponse(res) {
  const my_reaction =
    (res && (
      res.my_reaction ??
      res.reaction ??
      res.user_reaction ??
      res.current ??
      res.tipo_reacao ??
      res.reaction_type
    )) ?? null;

  const reactions_summary =
    (res && (
      res.reactions_summary ??
      res.summary ??
      res.counts ??
      res.reacoes ??
      res.reactions
    )) ?? {};

  const total_reactions =
    (res && (
      res.total_reactions ??
      res.total ??
      res.totalCount
    )) ?? _sumObjValues(reactions_summary);

  return {
    my_reaction: my_reaction || null,
    reactions_summary: reactions_summary || {},
    total_reactions: _num(total_reactions, _sumObjValues(reactions_summary)),
    _raw: res
  };
}

function normalizeLikeResponse(res) {
  const liked =
    (res && (
      res.liked ??
      res.is_liked ??
      res.curtido ??
      res.active
    )) ?? null;

  const likes_count =
    (res && (
      res.likes_count ??
      res.likes ??
      res.count
    )) ?? null;

  return {
    liked: typeof liked === "boolean" ? liked : null,
    likes_count: likes_count != null ? _num(likes_count, 0) : null,
    _raw: res
  };
}

function normalizeFavoriteResponse(res) {
  const favorited =
    (res && (
      res.favorited ??
      res.is_favorited ??
      res.favorito ??
      res.active
    )) ?? null;

  const favorites_count =
    (res && (
      res.favorites_count ??
      res.favoritos ??
      res.count
    )) ?? null;

  return {
    favorited: typeof favorited === "boolean" ? favorited : null,
    favorites_count: favorites_count != null ? _num(favorites_count, 0) : null,
    _raw: res
  };
}

// --------------------------------------------------

const social = {
  async toggleLike(objectId, modelName, actorContext) {
    const content_type = await contentTypes.getIdByModel(modelName);
    const body = {
      content_type,
      object_id: objectId,
      actor_type: actorContext?.type || 'user',
      actor_id: actorContext?.id || null,
    };

    const candidates = [
      '/likes/toggle-like/',
      '/likes/toggle/',
      '/curtidas/toggle-like/',
      '/curtidas/toggle/',
      '/interactions/like/toggle/',
      '/interactions/like/',
      '/likes/',
    ];

    let lastErr;
    for (const ep of candidates) {
      try {
        const res = await POST(ep, body, true);
        return normalizeLikeResponse(res);
      } catch (e) {
        lastErr = e;
        if (!(e?.status && _SOFT_FALLBACK_STATUS.has(e.status))) throw e;
      }
    }
    throw lastErr || new ApiError('Não foi possível alternar like.', 400, null);
  },

  async toggleFavorite(objectId, modelName, actorContext) {
    const content_type = await contentTypes.getIdByModel(modelName);
    const body = {
      content_type,
      object_id: objectId,
      actor_type: actorContext?.type || 'user',
      actor_id: actorContext?.id || null,
    };

    const candidates = [
      '/favoritos/toggle-favorite/',
      '/favorites/toggle-favorite/',
      '/favorites/toggle/',
      '/interactions/favorite/toggle/',
      '/interactions/favorite/',
      '/favorites/',
      '/favoritos/',
    ];

    let lastErr;
    for (const ep of candidates) {
      try {
        const res = await POST(ep, body, true);
        return normalizeFavoriteResponse(res);
      } catch (e) {
        lastErr = e;
        if (!(e?.status && _SOFT_FALLBACK_STATUS.has(e.status))) throw e;
      }
    }
    throw lastErr || new ApiError('Não foi possível alternar favorito.', 400, null);
  },

  async toggleReaction(objectId, modelName, reactionType, actorContext) {
    const content_type = await contentTypes.getIdByModel(modelName);
    const body = {
      content_type,
      object_id: objectId,
      reaction_type: reactionType,
      tipo_reacao: reactionType,
      actor_type: actorContext?.type || 'user',
      actor_id: actorContext?.id || null,
    };

    const candidates = [
      '/reacoes/toggle-reaction/',
      '/reacoes/toggle/',
      '/reacoes/toggle_reaction/',
      '/reacoes/toggleReaction/',
      '/reacoes/',
      '/reactions/toggle-reaction/',
      '/reactions/toggle/',
      '/reactions/',
      '/interactions/react/toggle/',
      '/interactions/react/',
      '/interactions/reaction/toggle/',
      '/interactions/reaction/',
      '/social/reactions/toggle/',
      '/social/reactions/',
    ];

    let lastErr;
    for (const ep of candidates) {
      try {
        const res = await POST(ep, body, true);
        return normalizeReactionResponse(res);
      } catch (e) {
        lastErr = e;
        if (!(e?.status && _SOFT_FALLBACK_STATUS.has(e.status))) throw e;
      }
    }
    throw lastErr || new ApiError('Não foi possível alternar reação.', 400, null);
  },

  async toggleFollow(followedType, followedId, actorContext) {
    const body = {
      followed_type: followedType, // 'user', 'establishment', etc.
      followed_id: followedId,
      actor_type: actorContext?.type || 'user',
      actor_id: actorContext?.id || null,
    };

    const candidates = [
      '/follows/toggle-follow/',
      '/follows/toggle_follow/',
      '/seguidores/toggle/',
      '/social/follow/toggle/',
      '/social/follow/',
    ];

    let lastErr;
    for (const ep of candidates) {
      try {
        const res = await POST(ep, body, true);
        return normalizeFollowResponse(res);
      } catch (e) {
        lastErr = e;
        if (!(e?.status && [400, 404, 405, 415, 500].includes(e.status))) throw e;
      }
    }
    throw lastErr || new ApiError('Não foi possível alternar follow.', 400, null);
  },
};

/* ========= Interações (compat clássico) ========= */
const interactions = {
  async addLike(modelName, objectId) {
    const content_type = await contentTypes.getIdByModel(modelName);
    const res = await POST('/interactions/like/', { content_type, object_id: objectId }, true);
    return normalizeLikeResponse(res);
  },
  async addFavorite(modelName, objectId) {
    const content_type = await contentTypes.getIdByModel(modelName);
    const res = await POST('/interactions/favorite/', { content_type, object_id: objectId }, true);
    return normalizeFavoriteResponse(res);
  },
  async addReaction(modelName, objectId, reactionType) {
    const content_type = await contentTypes.getIdByModel(modelName);
    const res = await POST('/interactions/react/', {
      content_type, object_id: objectId,
      reaction_type: reactionType, tipo_reacao: reactionType
    }, true);
    return normalizeReactionResponse(res);
  },
};

// Exporte social e interactions conforme já fazias
export { social, interactions };


/* ========= Comentários (com fallbacks PT/EN) ========= */
const comments = {
  async fetchComments(modelName, objectId, page = 1) {
    const content_type = await contentTypes.getIdByModel(modelName);
    const qs = buildQuery({ content_type, object_id: objectId, page });
    const candidates = [
      `/comments/${qs}`,
      `/comentarios/${qs}`,
      `/comments/list/${qs}`,
      `/comentarios/list/${qs}`,
    ];
    let lastErr;
    for (const ep of candidates) {
      try {
        return await GET(ep, true);
      } catch (e) {
        lastErr = e;
        if (!(e?.status && _SOFT_FALLBACK_STATUS.has(e.status))) throw e;
      }
    }
    throw lastErr || new ApiError('Endpoint de comentários não encontrado.', 404, null);
  },

  async addComment(modelName, objectId, text, parentId = null) {
    const content_type = await contentTypes.getIdByModel(modelName);
    try {
      return await POST('/comments/', { content_type, object_id: objectId, text, parent_comment: parentId || undefined }, true);
    } catch (e) {
      try {
        return await POST('/comentarios/', { content_type, object_id: objectId, texto: text, parent_comment: parentId || undefined }, true);
      } catch (e2) {
        const payload = { content_type, object_id: objectId, text, texto: text, parent_comment: parentId || undefined };
        const extra = ['/comments/create/', '/comentarios/criar/', '/comentarios/create/'];
        let lastErr = e2;
        for (const ep of extra) {
          try {
            return await POST(ep, payload, true);
          } catch (e3) {
            lastErr = e3;
            if (!(e3?.status && _SOFT_FALLBACK_STATUS.has(e3.status))) throw e3;
          }
        }
        throw lastErr;
      }
    }
  },

  async updateComment(commentId, data) {
    const text = isPlainObject(data) ? (data.text || data.texto || '') : String(data ?? '');
    if (!text.trim()) throw new ApiError('Texto de comentário vazio', 400, null);
    return comments.updateComment(commentId, text);
  },

  async deleteComment(commentId) {
    const candidates = [
      `/comments/${commentId}/`,
      `/comentarios/${commentId}/`,
      `/comments/${commentId}/delete/`,
      `/comentarios/${commentId}/apagar/`,
      `/comentarios/${commentId}/delete/`,
    ];
    let lastErr;
    for (const ep of candidates) {
      try {
        if (ep.endsWith('/delete/') || ep.includes('/apagar/')) {
          return await POST(ep, {}, true);
        }
        return await DELETE_REQ(ep, true);
      } catch (e) {
        lastErr = e;
        if (!(e?.status && _SOFT_FALLBACK_STATUS.has(e.status))) throw e;
      }
    }
    throw lastErr || new ApiError('Não foi possível apagar o comentário.', 400, null);
  },
};

/* ========= Pantry / Despensa ========= */
const pantry = {
  async fetchList(query = '') {
    const qs =
      typeof query === 'string'
        ? (query.startsWith('?') ? query : query ? `?${query}` : '')
        : buildQuery(query || {});

    const candidates = [
      `/pantry/items/${qs}`,
      `/pantry/${qs}`,
      `/despensa/itens/${qs}`,
      `/despensa/items/${qs}`,
      `/despensa/${qs}`,
    ];

    let lastErr;
    for (const ep of candidates) {
      try {
        const data = await GET(ep, true);
        if (Array.isArray(data)) return { results: data };
        return data ?? { results: [] };
      } catch (e) {
        lastErr = e;
        if (e?.status && ![404, 405].includes(e.status)) throw e;
      }
    }
    return { results: [] };
  },

  async create(payload) {
    const body = toFormDataIfFiles(payload ?? {});
    const options = isFormData(body)
      ? { method: 'POST', body }
      : { method: 'POST', body: payload ?? {} };

    const candidates = [
      `/pantry/items/`,
      `/pantry/`,
      `/despensa/itens/`,
      `/despensa/items/`,
      `/despensa/`,
    ];

    let lastErr;
    for (const ep of candidates) {
      try {
        return await apiCall(ep, options, true);
      } catch (e) {
        lastErr = e;
        if (e?.status && ![404, 405, 415].includes(e.status)) throw e;
      }
    }
    throw lastErr || new ApiError('Não foi possível criar o item da despensa.', 400, null);
  },

  async update(id, payload) {
    const body = toFormDataIfFiles(payload ?? {});
    const options = isFormData(body)
      ? { method: 'PATCH', body }
      : { method: 'PATCH', body: payload ?? {} };

    const candidates = [
      `/pantry/items/${id}/`,
      `/pantry/${id}/`,
      `/despensa/itens/${id}/`,
      `/despensa/items/${id}/`,
      `/despensa/${id}/`,
    ];

    let lastErr;
    for (const ep of candidates) {
      try {
        return await apiCall(ep, options, true);
      } catch (e) {
        lastErr = e;
        if (e?.status && ![404, 405, 415].includes(e.status)) throw e;
      }
    }
    throw lastErr || new ApiError('Não foi possível atualizar o item da despensa.', 400, null);
  },

  async delete(id) {
    const candidates = [
      `/pantry/items/${id}/`,
      `/pantry/${id}/`,
      `/despensa/itens/${id}/`,
      `/despensa/items/${id}/`,
      `/despensa/${id}/`,
    ];

    let lastErr;
    for (const ep of candidates) {
      try {
        return await DELETE_REQ(ep, true);
      } catch (e) {
        lastErr = e;
        if (e?.status && ![404, 405].includes(e.status)) throw e;
      }
    }

    const fallbacks = [
      `/pantry/items/${id}/delete/`,
      `/despensa/itens/${id}/apagar/`,
      `/despensa/items/${id}/delete/`,
    ];
    for (const ep of fallbacks) {
      try {
        return await POST(ep, {}, true);
      } catch (e) {
        lastErr = e;
        if (e?.status && ![404, 405].includes(e.status)) throw e;
      }
    }
    throw lastErr || new ApiError('Não foi possível excluir o item da despensa.', 400, null);
  },

  async findRecipes(paramsOrItems = {}) {
    const qs = isPlainObject(paramsOrItems) ? buildQuery(paramsOrItems) : '';
    const candidatesGET = [
      `/pantry/recipes/${qs}`,
      `/despensa/receitas/${qs}`,
      `/recipes/from-pantry/${qs}`,
    ];
    for (const ep of candidatesGET) {
      try {
        return await GET(ep, true);
      } catch (e) {
        if (e?.status && ![404, 405].includes(e.status)) throw e;
      }
    }

    const candidatesPOST = [
      `/pantry/recipes/`,
      `/despensa/receitas/`,
      `/recipes/from-pantry/`,
    ];
    let lastErr;
    for (const ep of candidatesPOST) {
      try {
        return await POST(ep, paramsOrItems, true);
      } catch (e) {
        lastErr = e;
        if (e?.status && ![404, 405].includes(e.status)) throw e;
      }
    }
    return { results: [] };
  },
};

/* ========= Aliases de compat: social.* -> comments.* (legado) ========= */
social.fetchComments = async function (...args) {
  let model, objectId, page = 1;

  if (args.length >= 2) {
    const [a, b, c] = args;
    const aIsModel = typeof a === 'string';
    const bIsId = typeof b === 'number' || (typeof b === 'string' && b.trim() !== '');
    if (aIsModel && bIsId) {
      model = a; objectId = b; page = c ?? 1;
    } else {
      model = b; objectId = a; page = c ?? 1;
    }
  } else if (args[0] && typeof args[0] === 'object') {
    const { model: m, type, object_id, objectId: oid, page: p } = args[0];
    model = m || type; objectId = oid || object_id; page = p ?? 1;
  }

  if (!model || !objectId) throw new ApiError('Parâmetros inválidos para fetchComments', 400, null);
  return comments.fetchComments(model, objectId, page);
};

social.postComment = async function (arg1, arg2, arg3, arg4) {
  if (isPlainObject(arg1)) {
    const payload = { ...arg1 };
    if (!payload.text && payload.texto) payload.text = payload.texto;

    try {
      return await POST('/comments/', payload, true);
    } catch {
      const pt = { ...payload };
      if (!pt.texto && pt.text) pt.texto = pt.text;
      delete pt.text;
      return POST('/comentarios/', pt, true);
    }
  }

  const [modelName, objectId, text, parentId] = [arg1, arg2, arg3, arg4];
  if (!modelName || !objectId) throw new ApiError('Parâmetros inválidos para postComment', 400, null);
  return comments.addComment(modelName, objectId, text, parentId);
};

social.updateComment = async function (commentId, data) {
  const text = isPlainObject(data) ? (data.text || data.texto || '') : String(data ?? '');
  if (!text.trim()) throw new ApiError('Texto de comentário vazio', 400, null);
  return comments.updateComment(commentId, text);
};

social.deleteComment = async function (commentId) {
  return comments.deleteComment(commentId);
};

/* ========= Feed helpers ========= */
const feed = {
  async fetchGlobal({ page, page_size } = {}) {
    const qs = buildQuery({ exclude_grouped: 1, page, page_size });
    const [pubs, recs] = await Promise.all([
      publicacoes.fetchList(qs),
      receitas.fetchList(qs),
    ]);
    return { publicacoes: pubs, receitas: recs };
  },

  async fetchGroup(groupId, { page, page_size } = {}) {
    const qs = buildQuery({ group_id: groupId, page, page_size });
    const [pubs, recs] = await Promise.all([
      publicacoes.fetchList(qs),
      receitas.fetchList(qs),
    ]);
    return { publicacoes: pubs, receitas: recs };
  },
};

/* ========= Export ========= */
export const apiService = {
  // config
  setBaseUrl,
  setAuthToken,
  setAuthFailureHandler,
  hasAuthToken,

  // módulos
  auth,
  users,
  establishments,
  marketplace,
  vendors,

  conversas,
  messaging,

  publicacoes,
  receitas,
  contests,
  chat,
  groups,
  search,
  mealPlans,
  shoppingLists,
  pantry,

  interactions,
  social,
  products,
  
  checkout,
  orders,
  comments,
  contentTypes,
  aiGenerator,
  feed,
  wallet,
  favorites,

  // atalho para compatibilidade:
  async fetchMapaCulinario(params) {
    return receitas.fetchMapaCulinario(params);
  },
  // helpers úteis
  GET,
  POST,
  PATCH,
  PUT,
  DELETE: DELETE_REQ,

  // alias utilitário
  getContentTypeId: (modelName) => contentTypes.getIdByModel(modelName),
};

export default apiService;

// Expor em dev para facilitar debugging no console do browser
if (typeof window !== 'undefined' && process.env.NODE_ENV !== 'production') {
  window.apiService = apiService;
}

