// saborconecta_project/saborconecta_frontend/src/EstablishmentDashboard.js

// Libs
import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useState,
} from 'react';
import PropTypes from 'prop-types';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faBoxOpen,
  faChartBar,
  faClipboardList,
  faEdit,
  faFloppyDisk,
  faGlobe,
  faImage,
  faNewspaper,
  faPhone,
  faPlusCircle,
  faStar,
  faTrash,
  faUtensils,
  faXmark,
} from '@fortawesome/free-solid-svg-icons';

// Serviços e utils
import { apiService } from './services/api';
import { useInteraction } from './context/InteractionContext';

// Componentes
import LoadingSpinner from './components/LoadingSpinner';
import ErrorMessage from './components/ErrorMessage';
import EmptyState from './components/EmptyState';
import FeedItem from './FeedItem';
import PublicacaoForm from './PublicacaoForm';

const PLACEHOLDER_COVER = 'https://via.placeholder.com/1200x300?text=Capa';
const PLACEHOLDER_PROFILE = 'https://via.placeholder.com/150x150?text=Perfil';
const PLACEHOLDER_PRODUCT = 'https://placehold.co/600x400?text=Produto';

/* ==========================
   Helpers de preço / payload
========================== */
const centsToBRL = (c) =>
  (Number(c || 0) / 100).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });

const parseBRLToCents = (s) => {
  if (typeof s === 'number') return Math.round(s * 100);
  if (!s) return 0;
  const raw = String(s).replace(/\./g, '').replace(',', '.').replace(/[^\d.]/g, '');
  const num = parseFloat(raw);
  return Number.isFinite(num) ? Math.round(num * 100) : 0;
};

// Constrói FormData com sinônimos que o backend pode aceitar
const buildProductFormData = (data) => {
  const fd = new FormData();
  const {
    name,
    description,
    priceBRL,
    price_cents,
    unit,
    stock,
    stock_qty,
    category,
    photos, // FileList | File[] | single File
    image,
    active = true,
    visible = true,
    discount_percent,
  } = data || {};

  fd.append('name', name ?? '');
  fd.append('nome', name ?? '');

  if (description != null) {
    fd.append('description', description);
    fd.append('descricao', description);
  }

  const cents = price_cents != null ? Number(price_cents) : parseBRLToCents(priceBRL);
  fd.append('price_cents', cents);
  fd.append('preco_centavos', cents);
 
// Serializer espera 'price' (Decimal). Converte centavos -> decimal "xx.yy"
  const priceDecimal = Number.isFinite(cents) ? (cents / 100).toFixed(2) : '0.00';  
  fd.append('price', priceDecimal);
  fd.append('preco', priceDecimal);

 // Opcional: se houver desconto, manda 'sale_price'
 if (discount_percent != null && discount_percent !== '') {
    const sale = (parseFloat(priceDecimal) * (1 - Number(discount_percent) / 100)).toFixed(2);
    fd.append('sale_price', sale);
    fd.append('preco_promocional', sale);
  }
  if (unit) {
    fd.append('unit', unit);
    fd.append('unidade', unit);
  }

  const qty = stock != null ? Number(stock) : Number(stock_qty ?? 0);
  fd.append('stock', qty);
  fd.append('stock_qty', qty);
  fd.append('quantidade', qty);

  if (category) {
    fd.append('category', category);
    fd.append('categoria', category);
  }

  if (discount_percent != null) {
    fd.append('discount_percent', Number(discount_percent));
    fd.append('desconto_percentual', Number(discount_percent));
  }

  // Flags de visibilidade
  fd.append('active', active ? '1' : '0');
  fd.append('visible', visible ? '1' : '0');

  // Imagens
  const appendFile = (key, file) => {
    if (!file) return;
    fd.append(key, file);
  };

  if (photos) {
    if (Array.isArray(photos)) {
      photos.forEach((f) => appendFile('photos[]', f));
    } else if (photos instanceof FileList) {
      Array.from(photos).forEach((f) => appendFile('photos[]', f));
    } else {
      appendFile('photos', photos);
    }
  }
  if (image) {
    appendFile('image', image);
    fd.append('foto', image);
  }

  return fd;
};

/* ==========================
   Subcomponente: ProductForm
========================== */
function ProductForm({ initial, onCancel, onSave }) {
  const [form, setForm] = useState(() => ({
    name: initial?.name || initial?.nome || '',
    description: initial?.description || initial?.descricao || '',
    priceBRL:
      initial?.price_cents != null
        ? (Number(initial.price_cents) / 100).toLocaleString('pt-BR', {
            style: 'currency',
            currency: 'BRL',
          })
        : '',
    unit: initial?.unit || initial?.unidade || '',
    stock: Number(initial?.stock ?? initial?.stock_qty ?? initial?.quantidade ?? 0),
    category: initial?.category || initial?.categoria || '',
    discount_percent: initial?.discount_percent ?? initial?.desconto_percentual ?? '',
    image: null,
    photos: null,
    active: initial?.active ?? true,
    visible: initial?.visible ?? true,
  }));
  const [saving, setSaving] = useState(false);

  const onChange = useCallback((e) => {
    const { name, value, type, checked, files } = e.target;
    if (type === 'checkbox') {
      setForm((p) => ({ ...p, [name]: !!checked }));
    } else if (type === 'file') {
      setForm((p) => ({ ...p, [name]: files?.length > 1 ? Array.from(files) : files?.[0] || null }));
    } else {
      setForm((p) => ({ ...p, [name]: value }));
    }
  }, []);

  const handleSubmit = useCallback(
    async (e) => {
      e.preventDefault();
      setSaving(true);
      try {
        const fd = buildProductFormData({
          ...form,
          price_cents: form.priceBRL ? parseBRLToCents(form.priceBRL) : undefined,
        });
        await onSave(fd);
      } finally {
        setSaving(false);
      }
    },
    [form, onSave]
  );

  return (
    <div className="card" style={{ marginTop: 12 }}>
      <form onSubmit={handleSubmit} className="form-grid">
        <div className="form-row">
          <label>Nome</label>
          <input
            name="name"
            value={form.name}
            onChange={onChange}
            placeholder="Ex.: X-Burger artesanal"
            required
          />
        </div>

        <div className="form-row">
          <label>Descrição</label>
          <textarea
            name="description"
            value={form.description}
            onChange={onChange}
            placeholder="Descrição breve do produto..."
            rows={3}
          />
        </div>

        <div className="form-row-3col">
          <div>
            <label>Preço (BRL)</label>
            <input
              name="priceBRL"
              value={form.priceBRL}
              onChange={onChange}
              placeholder="R$ 25,90"
              inputMode="decimal"
            />
          </div>
          <div>
            <label>Unidade</label>
            <input name="unit" value={form.unit} onChange={onChange} placeholder="ex.: un, kg, combo" />
          </div>
          <div>
            <label>Estoque</label>
            <input name="stock" value={form.stock} onChange={onChange} type="number" min="0" />
          </div>
        </div>

        <div className="form-row-3col">
          <div>
            <label>Categoria</label>
            <input
              name="category"
              value={form.category}
              onChange={onChange}
              placeholder="Ex.: Hambúrguer, Vegetais…"
            />
          </div>
          <div>
            <label>Desconto (%)</label>
            <input
              name="discount_percent"
              value={form.discount_percent}
              onChange={onChange}
              type="number"
              min="0"
              max="90"
            />
          </div>
          <div className="checkbox">
            <label>
              <input type="checkbox" name="active" checked={!!form.active} onChange={onChange} /> Ativo
            </label>
            <label style={{ marginLeft: 12 }}>
              <input type="checkbox" name="visible" checked={!!form.visible} onChange={onChange} /> Visível
            </label>
          </div>
        </div>

        <div className="form-row-2col">
          <div>
            <label>
              <FontAwesomeIcon icon={faImage} /> Imagem principal
            </label>
            <input name="image" type="file" accept="image/*" onChange={onChange} />
          </div>
          <div>
            <label>Fotos adicionais</label>
            <input name="photos" type="file" accept="image/*" multiple onChange={onChange} />
          </div>
        </div>

        <div className="form-actions">
          <button type="button" className="action-button" onClick={onCancel}>
            <FontAwesomeIcon icon={faXmark} /> Cancelar
          </button>
          <button type="submit" className="primary-button" disabled={saving}>
            <FontAwesomeIcon icon={faFloppyDisk} /> {saving ? 'Salvando...' : 'Salvar Produto'}
          </button>
        </div>
      </form>
    </div>
  );
}

ProductForm.propTypes = {
  initial: PropTypes.object,
  onCancel: PropTypes.func.isRequired,
  onSave: PropTypes.func.isRequired,
};

/* ==========================
   Dashboard
========================== */
const EstablishmentDashboard = forwardRef(({ currentUser, activeBusinessId }, ref) => {
  const {
    onNavigateToProfile,
    onNavigateToEstablishment,
    showToast,
    refreshPageData,
    ...interactionProps // Captura o resto das interações
  } = useInteraction();

  const [establishment, setEstablishment] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // POSTS
  const [establishmentPosts, setEstablishmentPosts] = useState([]);
  const [loadingPosts, setLoadingPosts] = useState(false);

  // REVIEWS
  const [reviews, setReviews] = useState([]);

  // PRODUTOS
  const [products, setProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [productFilters, setProductFilters] = useState({ q: '', category: '' });
  const [showProductForm, setShowProductForm] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);

  const [activeTab, setActiveTab] = useState('posts');
  const [showCreatePostForm, setShowCreatePostForm] = useState(false);
  const [editingPost, setEditingPost] = useState(null);

  // NOVO: estado para o ID do meu LocalVendor
  const [myVendorId, setMyVendorId] = useState(null);
  
  // NOVO: ID do estabelecimento (do modo empresarial) com fallback
  const [fallbackEstablishmentId, setFallbackEstablishmentId] = useState(null);
  const establishmentId = activeBusinessId ?? fallbackEstablishmentId;

const vendorId = (
  myVendorId ??
   currentUser?.local_vendor_profile?.id ??          // novo
   currentUser?.establishment_info?.vendor_id ??
   currentUser?.vendor?.id ??                        // cobrir outras formas
   currentUser?.vendor_id ??
   null
);

  useImperativeHandle(ref, () => ({
    fetchDashboardData: () => {
      fetchEstablishmentDetails();
      fetchEstablishmentPosts();
      fetchReviews();
      fetchProducts();
    },
  }));
  
  // NOVO: Adiciona um helper para garantir o vendorId
const ensureVendorId = useCallback(async () => {
  // 1) já temos?
  if (myVendorId || vendorId) return myVendorId || vendorId;

  // 2) tentar /me (com fallback interno)
  try {
    const me = await apiService.vendors.me();
    if (me?.id) {
      setMyVendorId(me.id);
      return me.id;
    }
  } catch (e) {
    const status = e?.status || e?.httpStatus || e?.response?.status;
    if (status && status !== 404 && status !== 405) throw e;
  }

  // 3) tentar lista mine=1
  try {
    const list = await apiService.vendors.listMine();
    const first = Array.isArray(list?.results) ? list.results[0] : Array.isArray(list) ? list[0] : list;
    if (first?.id) {
      setMyVendorId(first.id);
      return first.id;
    }
  } catch {
    /* ignora 404 */
  }

  // 4) criar automaticamente
  const estName =
    currentUser?.establishment_info?.name ||
    currentUser?.establishment_info?.nome ||
    'Meu Negócio';

  const ok = window.confirm('Você ainda não possui um vendedor. Deseja criar agora?');
  if (!ok) return null;

  try {
    const created = await apiService.vendors.create({ name: estName });
    if (created?.id) {
      setMyVendorId(created.id);
      showToast('Vendedor criado com sucesso!', 'success');
      return created.id;
    }
  } catch (e) {
    console.error('Falha ao criar vendedor:', e);
    showToast('Não foi possível criar o vendedor.', 'error');
  }
  return null;
}, [myVendorId, vendorId, currentUser, showToast]);

  useEffect(() => {
    if (!activeBusinessId && currentUser?.id) {
      (async () => {
        try {
          const data = await apiService.users.getOwnedEstablishments(currentUser.id);
          const first = Array.isArray(data?.results) ? data.results[0] : (Array.isArray(data) ? data[0] : data);
          if (first?.id) setFallbackEstablishmentId(first.id);
        } catch (e) {
          console.warn('Nenhum estabelecimento do utilizador encontrado (fallback).', e);
        }
      })();
    }
  }, [activeBusinessId, currentUser?.id]);
  
  useEffect(() => {
    (async () => {
      try {
        const me = await apiService.GET('/marketplace/local-vendors/me/', true)
          .catch(() => apiService.GET('/local-vendors/me/', true));
        if (me?.id) setMyVendorId(me.id);
      } catch {}
    })();
  }, []);

  const fetchEstablishmentDetails = useCallback(async () => {
    if (!establishmentId) {
  setEstablishment(null);
   setLoading(false); // deixa a UI cair no EmptyState
   return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await apiService.establishments.fetchDetail(establishmentId);
      setEstablishment(data || null);
    } catch (err) {
      setEstablishment(null);
      setError('Não foi possível carregar os detalhes do estabelecimento.');
      console.error('Erro ao carregar detalhes do estabelecimento:', err);
      showToast('Não foi possível carregar os detalhes do estabelecimento.', 'error');
    } finally {
      setLoading(false);
    }
  }, [establishmentId, showToast]);


  const fetchEstablishmentPosts = useCallback(async () => {
    if (!establishmentId) {
      setEstablishmentPosts([]);
      setLoadingPosts(false);
      return;
    }
    setLoadingPosts(true);
    try {
      // fetchEstablishmentPosts
       const pubData = await apiService.publicacoes.fetchList(`estabelecimento_id=${establishmentId}`);

      
      const mappedPublicacoes = (pubData?.results ?? []).map((item) => ({
        ...item,
        type: 'publicacao',
        date_sort: new Date(item.data_publicacao),
      }));

      mappedPublicacoes.sort((a, b) => b.date_sort - a.date_sort);

      setEstablishmentPosts(mappedPublicacoes);
    } catch (err) {
      console.error('Erro ao carregar posts do estabelecimento:', err);
      setEstablishmentPosts([]);
      showToast('Erro ao carregar publicações do estabelecimento.', 'error');
    } finally {
      setLoadingPosts(false);
    }
  }, [establishmentId, showToast]);


  const fetchReviews = useCallback(async () => {
    if (!establishmentId) {
      setReviews([]);
      return;
    }
    try {
      const data = await apiService.establishments.fetchReviews(establishmentId);
      setReviews(data?.results || data || []);
    } catch (err) {
      console.error('Erro ao carregar avaliações:', err);
      setReviews([]);
      showToast('Erro ao carregar avaliações.', 'error');
    }
  }, [establishmentId, showToast]);

  // NOVO: fetchProducts ajustado para aceitar um ID
const fetchProducts = useCallback(
  async (id = vendorId, extra = {}) => {
    if (!id) { setProducts([]); return; }
    setLoadingProducts(true);
    try {
      const query = {
        ...(productFilters.q ? { q: productFilters.q } : {}),
        ...(productFilters.category ? { category: productFilters.category } : {}),
        ...(extra || {}),
      };
      const resp = await apiService.vendors.fetchProducts(id, query);
      const list = Array.isArray(resp?.results) ? resp.results : Array.isArray(resp) ? resp : [];
      setProducts(list);
    } catch (err) {
      console.error('Erro ao carregar produtos:', err);
      setProducts([]);
      showToast('Erro ao carregar produtos.', 'error');
    } finally {
      setLoadingProducts(false);
    }
  },
  [vendorId, productFilters.q, productFilters.category, showToast]
);

  useEffect(() => {
  fetchEstablishmentDetails();
  fetchEstablishmentPosts();
  fetchReviews();
}, [fetchEstablishmentDetails, fetchEstablishmentPosts, fetchReviews]);

   // assim que vendorId OU establishmentId existir, busca produtos 
useEffect(() => {
  if (vendorId || establishmentId) {
    fetchProducts(vendorId);
  }
}, [vendorId, establishmentId, fetchProducts]);

  /* ====== Posts handlers ====== */
  const handleOpenPostForm = useCallback((postToEdit = null) => {
    setEditingPost(postToEdit);
    setShowCreatePostForm(true);
  }, []);

  const handleCancelPostForm = useCallback(() => {
    setEditingPost(null);
    setShowCreatePostForm(false);
  }, []);

  const handleCreateEstablishmentPost = useCallback(
    async (postData) => {
      if (!currentUser?.token || !establishmentId) {
        showToast('Erro: Usuário ou estabelecimento não definidos para criar publicação.', 'error');
        return;
      }
      try {
         postData.append('estabelecimento_id', establishmentId);
        await apiService.publicacoes.create(postData);
        showToast('Publicação do estabelecimento criada com sucesso!', 'success');
        setShowCreatePostForm(false);
        setEditingPost(null);
        fetchEstablishmentPosts();
        if (typeof refreshPageData === 'function') refreshPageData();
      } catch (err) {
        console.error('Erro ao criar post do estabelecimento:', err);
        showToast('Não foi possível criar a publicação.', 'error');
      }
    },
    [currentUser, establishmentId, fetchEstablishmentPosts, showToast, refreshPageData]
  );

const handleEditEstablishmentPost = useCallback(
  async (postId, postData) => {
    if (!currentUser?.token || !postId || !establishmentId) {
      showToast('Erro: Dados do post ou usuário/estabelecimento ausentes para edição.', 'error');
      return;
    }
    try {
      postData.append('estabelecimento_id', establishmentId);
      await apiService.publicacoes.update(postId, postData);
      showToast('Publicação do estabelecimento atualizada com sucesso!', 'success');
      setShowCreatePostForm(false);
      setEditingPost(null);
      fetchEstablishmentPosts();
      if (typeof refreshPageData === 'function') refreshPageData();
    } catch (err) {
      console.error('Erro ao editar post do estabelecimento:', err);
      showToast('Não foi possível atualizar a publicação.', 'error');
    }
  },
  [currentUser, establishmentId, fetchEstablishmentPosts, showToast, refreshPageData]
);


  const handleDeleteEstablishmentPost = useCallback(
    async (postId, postType) => {
      if (!currentUser?.token || !postId) {
        showToast('Erro: Dados do post ou usuário ausentes para exclusão.', 'error');
        return;
      }
      if (window.confirm('Tem certeza que deseja excluir esta publicação?')) {
        try {
          if (postType === 'publicacao') {
            await apiService.publicacoes.delete(postId);
            showToast('Publicação excluída com sucesso!', 'success');
            fetchEstablishmentPosts();
            if (typeof refreshPageData === 'function') refreshPageData();
          } else {
            showToast('Tipo de post não suportado.', 'error');
          }
        } catch (err) {
          console.error('Erro ao excluir post do estabelecimento:', err);
          showToast('Não foi possível excluir a publicação.', 'error');
        }
      }
    },
    [currentUser, fetchEstablishmentPosts, showToast, refreshPageData]
  );

  /* ====== Produtos handlers ====== */
  const isOwner = useMemo(
    () => !!(currentUser?.id && establishment?.user?.id && currentUser.id === establishment.user.id),
    [currentUser, establishment]
  );

  const openCreateProduct = useCallback(() => {
    setEditingProduct(null);
    setShowProductForm(true);
  }, []);
  const openEditProduct = useCallback((p) => {
    setEditingProduct(p || null);
    setShowProductForm(true);
  }, []);
  const closeProductForm = useCallback(() => {
    setEditingProduct(null);
    setShowProductForm(false);
  }, []);

  const handleSaveProduct = useCallback(
    async (formData) => {
      const effectiveVendorId = await ensureVendorId();
      if (!effectiveVendorId) {
        showToast('Você ainda não possui um vendedor. Crie seu estabelecimento primeiro.', 'warning');
        return;
      }

      try {
        if (editingProduct?.id != null || editingProduct?.product_id != null) {
          const pid = editingProduct.id ?? editingProduct.product_id;
          await apiService.vendors.updateProduct(effectiveVendorId, pid, formData);
          showToast('Produto atualizado!', 'success');
        } else {
          await apiService.vendors.createProduct(effectiveVendorId, formData);
          showToast('Produto criado!', 'success');
        }
        closeProductForm();
        await fetchProducts(effectiveVendorId);
      } catch (err) {
        console.error('Erro ao salvar produto:', err);
        showToast('Erro ao salvar produto.', 'error');
      }
    },
    [ensureVendorId, editingProduct, fetchProducts, showToast, closeProductForm]
  );

  const handleDeleteProduct = useCallback(
    async (p) => {
      const pid = p?.id ?? p?.product_id;
      if (!pid) return;
      if (!window.confirm('Apagar este produto?')) return;
      try {
        const effectiveVendorId = await ensureVendorId();
        if (!effectiveVendorId) {
          showToast('Você ainda não possui um vendedor. Crie seu estabelecimento primeiro.', 'warning');
          return;
        }

        await apiService.vendors.deleteProduct(effectiveVendorId, pid);
        showToast('Produto removido.', 'success');
        await fetchProducts(effectiveVendorId);
      } catch (err) {
        console.error('Erro ao apagar produto:', err);
        showToast('Erro ao apagar produto.', 'error');
      }
    },
    [ensureVendorId, fetchProducts, showToast]
  );

  /* ====== UI ====== */

  if (loading) {
    return (
      <div className="main-middle">
        <LoadingSpinner text="Carregando estabelecimento..." />
      </div>
    );
  }

  if (error) {
    return (
      <div className="main-middle">
        <ErrorMessage title="Erro no Estabelecimento" message={error} onRetry={fetchEstablishmentDetails} />
      </div>
    );
  }

  if (!establishment) {
    return (
      <div className="main-middle">
        <EmptyState
          title="Nenhum estabelecimento selecionado"
          message="Registe um estabelecimento ou selecione o seu negócio para ver o painel."
          icon={faUtensils}
          actionText={establishmentId ? 'Abrir detalhe' : null}
          onAction={establishmentId ? () => onNavigateToEstablishment(establishmentId) : null}
        />
    </div>
    );
  }

  const safeEst = establishment && typeof establishment === 'object' ? establishment : {};

  const renderStars = (rating) => {
    const stars = [];
    for (let i = 1; i <= 5; i++) {
      stars.push(<FontAwesomeIcon key={i} icon={faStar} className={i <= rating ? 'star-filled' : 'star-empty'} />);
    }
    return <div className="star-rating-display">{stars}</div>;
  };

  return (
    <div className="establishment-dashboard-container">
      {/* Header */}
      <div className="establishment-header-section">
        <img
          src={safeEst?.cover_photo_url || PLACEHOLDER_COVER}
          alt="Foto de capa do estabelecimento"
          className="establishment-cover-photo"
        />
        <div className="establishment-profile-picture-wrapper">
          <img
            src={safeEst?.profile_picture_url || PLACEHOLDER_PROFILE}
            alt="Foto de perfil do estabelecimento"
            className="establishment-profile-picture"
          />
        </div>

        <div className="establishment-header-content">
          <h1>{safeEst?.name || '—'}</h1>
          {safeEst?.is_fast_food && <span className="badge">Fast-Food</span>}
          {safeEst?.description && <p>{safeEst.description}</p>}

          {Number(safeEst?.average_rating) > 0 && (
            <div className="establishment-rating-summary">
              {renderStars(Number(safeEst.average_rating))}
              <span>
                ({Number(safeEst.average_rating).toFixed(1)} de 5 estrelas, {safeEst?.total_reviews || 0} avaliações)
              </span>
            </div>
          )}

          <div className="establishment-header-actions">
            {isOwner && (
              <button onClick={() => onNavigateToEstablishment(safeEst.id)} className="action-button edit-establishment-button">
                <FontAwesomeIcon icon={faEdit} /> Editar Perfil
              </button>
            )}
            {safeEst?.website && (
              <a href={safeEst.website} target="_blank" rel="noopener noreferrer" className="action-button secondary-button">
                <FontAwesomeIcon icon={faGlobe} /> Website
              </a>
            )}
            {safeEst?.phone_number && (
              <a href={`tel:${safeEst.phone_number}`} className="action-button secondary-button">
                <FontAwesomeIcon icon={faPhone} /> Ligar
              </a>
            )}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="establishment-tabs">
        <button onClick={() => setActiveTab('posts')} className={`tab-button ${activeTab === 'posts' ? 'active' : ''}`}>
          Publicações
        </button>
        <button
          onClick={() => setActiveTab('products')}
          className={`tab-button ${activeTab === 'products' ? 'active' : ''}`}
        >
          Produtos
        </button>
        <button
          onClick={() => setActiveTab('reviews')}
          className={`tab-button ${activeTab === 'reviews' ? 'active' : ''}`}
        >
          Avaliações
        </button>
        <button
          onClick={() => setActiveTab('orders')}
          className={`tab-button ${activeTab === 'orders' ? 'active' : ''}`}
        >
          Pedidos
        </button>
        <button
          onClick={() => setActiveTab('insights')}
          className={`tab-button ${activeTab === 'insights' ? 'active' : ''}`}
        >
          Insights
        </button>
      </div>

      {/* Conteúdo da aba */}
      <div className="tab-content">
        {/* POSTS */}
        {activeTab === 'posts' && (
          <div className="establishment-posts-section">
            <h3>Suas Publicações</h3>
            {isOwner && (
              <button onClick={() => handleOpenPostForm(null)} className="action-button create-post-button">
                <FontAwesomeIcon icon={faPlusCircle} /> Nova Publicação
              </button>
            )}

            {showCreatePostForm && (
              <PublicacaoForm
                onSave={editingPost ? (data) => handleEditEstablishmentPost(editingPost.id, data) : handleCreateEstablishmentPost}
                currentUser={currentUser}
                editingPublicacao={editingPost}
                onCancel={handleCancelPostForm}
                 establishmentId={establishmentId}
              />
            )}

            {loadingPosts ? (
              <LoadingSpinner text="Carregando publicações..." />
            ) : establishmentPosts.length === 0 ? (
              <EmptyState
                title="Nenhuma publicação ainda"
                message="Crie o seu primeiro post para o seu estabelecimento!"
                icon={faNewspaper}
                actionText={isOwner ? 'Criar Publicação' : null}
                onAction={isOwner ? () => handleOpenPostForm(null) : null}
              />
            ) : (
              <div className="feed-list">
                {establishmentPosts.map((post) => (
                  <FeedItem
                    key={`${post.type}-${post.id}`}
                    item={post}
                    currentUser={currentUser}
                    onEdit={isOwner ? () => handleOpenPostForm(post) : null}
                    onDelete={isOwner ? () => handleDeleteEstablishmentPost(post.id, post.type) : null}
                    {...interactionProps}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* PRODUTOS */}
        {activeTab === 'products' && (
          <div className="establishment-products-section">
            <div className="products-header">
              <h3>
                <FontAwesomeIcon icon={faBoxOpen} /> Produtos
              </h3>
              <div className="toolbar-group">
                <input
                  className="input"
                  placeholder="Buscar produto..."
                  value={productFilters.q}
                  onChange={(e) => setProductFilters((p) => ({ ...p, q: e.target.value }))}
                  onKeyDown={(e) => e.key === 'Enter' && fetchProducts()}
                />
                <input
                  className="input"
                  placeholder="Categoria"
                  value={productFilters.category}
                  onChange={(e) => setProductFilters((p) => ({ ...p, category: e.target.value }))}
                  onKeyDown={(e) => e.key === 'Enter' && fetchProducts()}
                />
                <button className="action-button" onClick={() => fetchProducts()}>
                  Filtrar
                </button>
                {isOwner && (
                  <button className="primary-button" onClick={openCreateProduct}>
                    <FontAwesomeIcon icon={faPlusCircle} /> Novo Produto
                  </button>
                )}
              </div>
            </div>

            {showProductForm && (
              <ProductForm
                initial={editingProduct}
                onCancel={closeProductForm}
                onSave={handleSaveProduct}
              />
            )}

            {loadingProducts ? (
              <LoadingSpinner text="Carregando produtos..." />
            ) : products.length === 0 ? (
              <EmptyState
                title="Nenhum produto"
                message="Cadastre seu primeiro produto para aparecer no Marketplace."
                icon={faBoxOpen}
                actionText={isOwner ? 'Adicionar Produto' : null}
                onAction={isOwner ? openCreateProduct : null}
              />
            ) : (
              <div className="product-grid">
                {products.map((p) => {
                  const pid = p.id ?? p.product_id;
                  const title = p.name ?? p.nome ?? 'Produto';
                  const desc = p.description ?? p.descricao ?? '';
                  const priceCents = p.price_cents ?? p.preco_centavos ?? 0;
                  const imageUrl =
                    p.image_url ||
                    p.photo_url ||
                    p.cover ||
                    p.thumbnail ||
                    (Array.isArray(p.photos) && p.photos[0]?.url) ||
                    PLACEHOLDER_PRODUCT;

                  return (
                    <div key={pid} className="product-card">
                      <div className="product-thumb">
                        <img src={imageUrl} alt={title} />
                        {Number(p.discount_percent || p.desconto_percentual) > 0 && (
                          <div className="product-badges">
                            <span className="badge badge-discount">
                              -{Number(p.discount_percent || p.desconto_percentual)}%
                            </span>
                          </div>
                        )}
                      </div>
                      <div className="product-body">
                        <h4 className="product-title">{title}</h4>
                        {desc && <div className="product-desc">{desc}</div>}
                        <div className="product-price">
                          <span className="price-now">{centsToBRL(priceCents)}</span>
                          {Number(p.compare_at_price_cents) > 0 && (
                            <span className="price-old">{centsToBRL(p.compare_at_price_cents)}</span>
                          )}
                        </div>
                        <div className="product-meta-row">
                          {p.unit && <span className="product-unit chip">{p.unit}</span>}
                          {(p.stock ?? p.stock_qty) != null && (
                            <span className="chip">{Number(p.stock ?? p.stock_qty)} un</span>
                          )}
                          {p.category && <span className="chip">{p.category}</span>}
                        </div>

                        {isOwner && (
                          <div className="product-actions-row">
                            <button className="action-button" onClick={() => openEditProduct(p)}>
                              <FontAwesomeIcon icon={faEdit} /> Editar
                            </button>
                            <button className="action-button" onClick={() => handleDeleteProduct(p)}>
                              <FontAwesomeIcon icon={faTrash} /> Apagar
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* REVIEWS */}
        {activeTab === 'reviews' && (
          <div className="establishment-reviews-section">
            <h3>Avaliações</h3>
            {reviews.length === 0 ? (
              <EmptyState
                title="Nenhuma avaliação ainda"
                message="Este estabelecimento ainda não tem avaliações."
                icon={faStar}
              />
            ) : (
              <div className="reviews-list">
                {reviews.map((review) => (
                  <div key={review.id} className="review-item">
                    <div className="review-header">
                      <img
                        src={review.user?.avatar_url || 'https://placehold.co/40x40/cccccc/FFFFFF?text=?'}
                        alt={review.user?.username || 'Usuário'}
                        className="review-user-avatar"
                        onClick={() => review.user?.id && onNavigateToProfile(review.user.id)}
                      />
                      <div className="review-meta">
                        <span
                          className="review-username"
                          onClick={() => review.user?.id && onNavigateToProfile(review.user.id)}
                        >
                          {review.user?.username || 'Usuário'}
                        </span>
                        {(() => {
                          const r = Number(review.rating || 0);
                          const stars = [];
                          for (let i = 1; i <= 5; i++) {
                            stars.push(
                              <FontAwesomeIcon key={i} icon={faStar} className={i <= r ? 'star-filled' : 'star-empty'} />
                            );
                          }
                          return <div className="star-rating-display">{stars}</div>;
                        })()}
                        <span className="review-date">
                          {review.created_at ? new Date(review.created_at).toLocaleDateString() : ''}
                        </span>
                      </div>
                    </div>
                    {review.comment && <p className="review-comment">{review.comment}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ORDERS */}
        {activeTab === 'orders' && (
          <div className="establishment-orders-section">
            <h3>Pedidos Recentes</h3>
            <EmptyState
              title="Nenhum pedido recente"
              message="Os pedidos aparecerão aqui quando a funcionalidade de pedidos estiver ativa."
              icon={faClipboardList}
            />
          </div>
        )}

        {/* INSIGHTS */}
        {activeTab === 'insights' && (
          <div className="establishment-insights-section">
            <h3>Insights e Estatísticas</h3>
            <EmptyState
              title="Insights em breve"
              message="Dados de desempenho e estatísticas do seu negócio aparecerão aqui."
              icon={faChartBar}
            />
          </div>
        )}
      </div>
    </div>
  );
});

EstablishmentDashboard.propTypes = {
  currentUser: PropTypes.object,
  activeBusinessId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
};

EstablishmentDashboard.displayName = 'EstablishmentDashboard';

export default EstablishmentDashboard;