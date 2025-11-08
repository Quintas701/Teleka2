// src/pages/VendorDetailPage.js
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import apiService from '../services/api';
import { useCart } from '../context/CartContext';
import ProductCard from '../components/ProductCard';
import LoadingSpinner from '../components/LoadingSpinner';

import EmptyState from '../components/EmptyState';
import ErrorMessage from '../components/ErrorMessage';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faMapMarkerAlt,
  faShoppingCart,
  faArrowLeft,
  faRotate,
  faFilter,
  faTag,
  faStar,
  faTruck,
  faStore,
  faLocationDot,
  faPercent,
  faCalendarDays,
} from '@fortawesome/free-solid-svg-icons';

const centsToBRL = (c) =>
  (Number(c || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

function normalizeVendor(v) {
  if (!v) return {};
  return {
    id: v.id ?? v.vendor_id ?? v.establishment_id,
    name: v.name || v.nome || v.title || 'Vendedor',
    description: v.description || v.descricao || '',
    image: v.banner_url || v.cover_url || v.image_url || v.logo_url,
    address: v.address || v.endereco || v.location || '',
    region:
      v.region ||
      v.regiao ||
      v.city ||
      v.cidade ||
      v.state ||
      v.estado ||
      v.address ||
      v.endereco ||
      '',
    rating: v.rating ?? v.avaliacao ?? null,
    delivery_radius_km:
      v.delivery_radius_km ?? v.radius_km ?? v.entrega_km ?? v.raio_entrega_km ?? null,
  };
}

function ensureArrayTags(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

function pickFirstNumber(...vals) {
  for (const v of vals) {
    const n = Number(v);
    if (!Number.isNaN(n)) return n;
  }
  return null;
}

function normalizeProduct(p) {
  const price_cents = p.price_cents ?? Math.round((p.price || 0) * 100) ?? 0;
  const sale_cents =
    p.sale_price_cents ??
    p.promotional_price_cents ??
    p.preco_promocional_centavos ??
    (p.sale_price ? Math.round(p.sale_price * 100) : null);

  const discount_percent =
    sale_cents && price_cents > 0 ? Math.round((1 - sale_cents / price_cents) * 100) : null;

  const category =
    p.category?.slug ||
    p.category?.name ||
    p.categoria?.slug ||
    p.categoria?.nome ||
    p.category ||
    p.categoria ||
    '';

  const available =
    (typeof p.available !== 'undefined' ? !!p.available : undefined) ??
    (typeof p.in_stock !== 'undefined' ? !!p.in_stock : undefined) ??
    (typeof p.stock !== 'undefined' ? Number(p.stock) > 0 : undefined) ??
    (typeof p.estoque !== 'undefined' ? Number(p.estoque) > 0 : undefined) ??
    true;

  const rating =
    typeof p.rating === 'number'
      ? p.rating
      : typeof p.avaliacao === 'number'
      ? p.avaliacao
      : typeof p.average_rating === 'number'
      ? p.average_rating
      : null;

  const tags = ensureArrayTags(p.tags || p.etiquetas || p.labels);

  const sales =
    p.sales ?? p.total_sold ?? p.vendidos ?? p.orders_count ?? p.total_orders ?? null;

  const free_shipping =
    !!(p.free_shipping ?? p.fretegratis ?? p.frete_gratis ?? p.envio_gratis);

  const pickup_available =
    !!(p.pickup ?? p.coleta_local ?? p.retirada_local ?? p.local_pickup);

  const delivery_radius_km = pickFirstNumber(
    p.delivery_radius_km,
    p.radius_km,
    p.entrega_km,
    p.raio_entrega_km
  );

  const coupons = ensureArrayTags(p.coupons || p.cupoms || p.cupons);

  // disponibilidade/“sazonalidade”
  const available_from =
    p.available_from || p.disponivel_de || p.season_start || p.inicio_temporada || null;
  const available_until =
    p.available_until || p.disponivel_ate || p.season_end || p.fim_temporada || null;

  const available_dates =
    p.available_dates ||
    p.datas_disponiveis ||
    p.dates ||
    (Array.isArray(p.calendar) ? p.calendar : null) ||
    null;

  const origin =
    p.origin ||
    p.origem ||
    p.origin_region ||
    p.regiao_origem ||
    p.producer_region ||
    p.regiao_produtor ||
    '';

  return {
    id: p.id ?? p.product_id,
    title: p.title || p.name || p.nome || 'Produto',
    image_url: p.image_url || p.image || p.thumbnail,
    price_cents,
    sale_cents: sale_cents || undefined,
    discount_percent,
    category: String(category || '').toLowerCase(),
    available,
    rating,
    tags: tags.map((t) => t.toLowerCase()),
    free_shipping,
    pickup_available,
    sales: typeof sales === 'number' ? sales : null,
    vendor_id: p.vendor_id || p.establishment_id || p.seller_id || null,
    created_at: p.created_at || p.data_criacao || null,
    delivery_radius_km,
    coupons,
    available_from,
    available_until,
    available_dates: Array.isArray(available_dates) ? available_dates : null,
    origin: String(origin || ''),
    _raw: p,
  };
}

function toISODate(d) {
  try {
    const x = new Date(d);
    if (Number.isNaN(x.getTime())) return '';
    return x.toISOString().slice(0, 10);
  } catch {
    return '';
  }
}

function isAvailableOnDate(product, dateISO) {
  if (!dateISO) return true;
  // lista explícita de datas
  if (Array.isArray(product.available_dates) && product.available_dates.length) {
    return product.available_dates.includes(dateISO);
  }
  // intervalo
  const fromISO = product.available_from ? toISODate(product.available_from) : '';
  const untilISO = product.available_until ? toISODate(product.available_until) : '';
  if (fromISO && dateISO < fromISO) return false;
  if (untilISO && dateISO > untilISO) return false;
  return true;
}

export default function VendorDetailPage() {
  const { id } = useParams();
  const { addToCart } = useCart();

  const [vendor, setVendor] = useState(null);
  const [products, setProducts] = useState([]);
  const [allProducts, setAllProducts] = useState([]);
  const [nextUrl, setNextUrl] = useState(null);
  const [loading, setLoading] = useState({ vendor: true, products: true, more: false });
  const [error, setError] = useState(null);

  // 🔎 FILTROS (inclui novos campos)
  const [filters, setFilters] = useState({
    q: '',
    category: 'all',
    availableOnly: false,
    priceMin: '',
    priceMax: '',
    tags: [],
    ratingMin: '',
    ratingMax: '',
    freeShipping: false,
    pickup: false,
    sort: 'relevance', // relevance | price_asc | price_desc | newest | best | rating_desc

    // NOVOS:
    origin: '', // texto/livre (cidade, região, estado etc.)
    maxDistanceKm: '', // filtra por raio de entrega do vendedor/produto
    promoOnly: false,
    minDiscountPct: '',
    availableOn: '', // YYYY-MM-DD
  });

  const categories = useMemo(() => {
    const set = new Set();
    (allProducts.length ? allProducts : products).forEach((p) => {
      const c = (p.category || '').trim();
      if (c) set.add(c);
    });
    return Array.from(set).sort();
  }, [allProducts, products]);

  const tagOptions = useMemo(() => {
    const set = new Set();
    (allProducts.length ? allProducts : products).forEach((p) => {
      (p.tags || []).forEach((t) => set.add(String(t).toLowerCase()));
    });
    return Array.from(set).sort();
  }, [allProducts, products]);

  const buildServerQuery = useCallback(() => {
    const q = {};
    if (filters.q.trim()) q.q = filters.q.trim();
    if (filters.category && filters.category !== 'all') q.category = filters.category;
    if (filters.availableOnly) q.available = 1;

    const min = parseFloat(filters.priceMin);
    if (!isNaN(min) && min >= 0) q.price_min_cents = Math.round(min * 100);

    const max = parseFloat(filters.priceMax);
    if (!isNaN(max) && max >= 0) q.price_max_cents = Math.round(max * 100);

    if (filters.tags?.length) q.tags = filters.tags.join(',');
    const rmin = parseFloat(filters.ratingMin);
    const rmax = parseFloat(filters.ratingMax);
    if (!isNaN(rmin)) q.rating_min = rmin;
    if (!isNaN(rmax)) q.rating_max = rmax;
    if (filters.freeShipping) q.free_shipping = 1;
    if (filters.pickup) q.pickup = 1;

    // ordenação
    if (filters.sort === 'price_asc') q.ordering = 'price';
    if (filters.sort === 'price_desc') q.ordering = '-price';
    if (filters.sort === 'newest') q.ordering = '-created_at';
    if (filters.sort === 'best') q.ordering = '-sales';
    if (filters.sort === 'rating_desc') q.ordering = '-rating';

    // 🔥 novos
    if (filters.origin.trim()) q.origin = filters.origin.trim();
    const dist = parseFloat(filters.maxDistanceKm);
    if (!isNaN(dist) && dist >= 0) q.max_distance_km = dist;
    if (filters.promoOnly) q.promo_only = 1;
    const md = parseFloat(filters.minDiscountPct);
    if (!isNaN(md) && md >= 0) q.min_discount_pct = md;
    if (filters.availableOn) q.available_on = filters.availableOn;

    return q;
  }, [filters]);

  const loadVendor = useCallback(async () => {
    if (!id) return;
    setLoading((s) => ({ ...s, vendor: true }));
    setError(null);
    try {
      const data = await apiService.vendors.fetchDetail(id);
      setVendor(normalizeVendor(data));
    } catch (e) {
      console.error(e);
      setError(e?.message || 'Não foi possível carregar o vendedor.');
    } finally {
      setLoading((s) => ({ ...s, vendor: false }));
    }
  }, [id]);

  const loadProducts = useCallback(
    async (queryObj = null) => {
      if (!id) return;
      setLoading((s) => ({ ...s, products: true }));
      setError(null);
      try {
        const data = await apiService.vendors.fetchProducts(id, queryObj || {});
        const list = Array.isArray(data) ? data : data?.results || [];
        const norm = list.map(normalizeProduct).filter((p) => p.id);
        setProducts(norm);
        setAllProducts(norm);
        setNextUrl(data?.next || null);
      } catch (e) {
        console.error(e);
        setError(e?.message || 'Não foi possível carregar os produtos.');
        setProducts([]);
        setAllProducts([]);
      } finally {
        setLoading((s) => ({ ...s, products: false }));
      }
    },
    [id]
  );

  const loadMore = useCallback(async () => {
    if (!nextUrl) return;
    setLoading((s) => ({ ...s, more: true }));
    try {
      const page = await apiService.GET(nextUrl, true);
      const list = Array.isArray(page) ? page : page?.results || [];
      const norm = list.map(normalizeProduct).filter((p) => p.id);
      setProducts((prev) => prev.concat(norm));
      setAllProducts((prev) => prev.concat(norm));
      setNextUrl(page?.next || null);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading((s) => ({ ...s, more: false }));
    }
  }, [nextUrl]);

  useEffect(() => {
    loadVendor();
    loadProducts();
  }, [loadVendor, loadProducts]);

  const headerInfo = useMemo(() => normalizeVendor(vendor), [vendor]);

  const handleAdd = useCallback(
    (p) => {
      addToCart(
        {
          id: p.id,
          title: p.title,
          image_url: p.image_url,
          price_cents: p.sale_cents || p.price_cents,
          vendor_id: p.vendor_id || headerInfo.id || null,
        },
        1
      );
    },
    [addToCart, headerInfo.id]
  );

  // 🔁 Fallback no cliente: aplica TODOS os filtros localmente
  const visibleProducts = useMemo(() => {
    let arr = [...allProducts];

    const vendorRegion = (headerInfo.region || headerInfo.address || '').toLowerCase();
    const dateISO = filters.availableOn || '';

    // busca livre
    if (filters.q.trim()) {
      const q = filters.q.trim().toLowerCase();
      arr = arr.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          (p.category || '').toLowerCase().includes(q) ||
          (p.tags || []).some((t) => t.includes(q)) ||
          (p.origin || '').toLowerCase().includes(q)
      );
    }

    // categoria
    if (filters.category && filters.category !== 'all') {
      arr = arr.filter((p) => (p.category || '') === filters.category);
    }

    // disponibilidade (estoque)
    if (filters.availableOnly) {
      arr = arr.filter((p) => !!p.available);
    }

    // tags
    if (filters.tags?.length) {
      const wanted = new Set(filters.tags.map((t) => String(t).toLowerCase()));
      arr = arr.filter((p) => (p.tags || []).some((t) => wanted.has(String(t).toLowerCase())));
    }

    // faixa de rating
    const rmin = parseFloat(filters.ratingMin);
    const rmax = parseFloat(filters.ratingMax);
    if (!isNaN(rmin)) arr = arr.filter((p) => (typeof p.rating === 'number' ? p.rating >= rmin : true));
    if (!isNaN(rmax)) arr = arr.filter((p) => (typeof p.rating === 'number' ? p.rating <= rmax : true));

    // frete grátis / retirada local
    if (filters.freeShipping) arr = arr.filter((p) => !!p.free_shipping);
    if (filters.pickup) arr = arr.filter((p) => !!p.pickup_available);

    // faixa de preço
    const min = parseFloat(filters.priceMin);
    const max = parseFloat(filters.priceMax);
    if (!isNaN(min)) {
      const minCents = Math.round(Math.max(0, min) * 100);
      arr = arr.filter((p) => (p.sale_cents || p.price_cents) >= minCents);
    }
    if (!isNaN(max)) {
      const maxCents = Math.round(Math.max(0, max) * 100);
      arr = arr.filter((p) => (p.sale_cents || p.price_cents) <= maxCents);
    }

    // 👇 NOVOS FILTROS

    // origem/região (usa p.origin; se vazio, usa região/endereço do vendedor)
    if (filters.origin.trim()) {
      const needle = filters.origin.trim().toLowerCase();
      arr = arr.filter((p) => {
        const porigin = (p.origin || '').toLowerCase();
        const base = porigin || vendorRegion;
        return base.includes(needle);
      });
    }

    // raio de entrega: mantém itens cujo raio atenda ao máximo desejado
    const dist = parseFloat(filters.maxDistanceKm);
    if (!isNaN(dist) && dist >= 0) {
      arr = arr.filter((p) =>
        typeof p.delivery_radius_km === 'number'
          ? p.delivery_radius_km >= dist
          : typeof headerInfo.delivery_radius_km === 'number'
          ? headerInfo.delivery_radius_km >= dist
          : true // se não souber o raio, não elimina
      );
    }

    // promoções / cupons
    if (filters.promoOnly) {
      arr = arr.filter(
        (p) =>
          (typeof p.discount_percent === 'number' && p.discount_percent > 0) ||
          (Array.isArray(p.coupons) && p.coupons.length > 0) ||
          p.sale_cents
      );
    }
    const md = parseFloat(filters.minDiscountPct);
    if (!isNaN(md) && md > 0) {
      arr = arr.filter((p) => (typeof p.discount_percent === 'number' ? p.discount_percent >= md : false));
    }

    // disponibilidade por data
    if (dateISO) {
      arr = arr.filter((p) => isAvailableOnDate(p, dateISO));
    }

    // ordenação
    if (filters.sort === 'price_asc') {
      arr.sort((a, b) => (a.sale_cents || a.price_cents) - (b.sale_cents || b.price_cents));
    } else if (filters.sort === 'price_desc') {
      arr.sort((a, b) => (b.sale_cents || b.price_cents) - (a.sale_cents || a.price_cents));
    } else if (filters.sort === 'newest') {
      arr.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
    } else if (filters.sort === 'best') {
      const salesOf = (x) =>
        typeof x.sales === 'number'
          ? x.sales
          : typeof x._raw?.sales === 'number'
          ? x._raw.sales
          : typeof x._raw?.total_sold === 'number'
          ? x._raw.total_sold
          : typeof x._raw?.vendidos === 'number'
          ? x._raw.vendidos
          : typeof x._raw?.orders_count === 'number'
          ? x._raw.orders_count
          : 0;
      arr.sort((a, b) => salesOf(b) - salesOf(a));
    } else if (filters.sort === 'rating_desc') {
      arr.sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1));
    }
    // relevance = ordem do backend

    return arr;
  }, [allProducts, filters, headerInfo.address, headerInfo.region, headerInfo.delivery_radius_km]);

  const applyFiltersServerSide = useCallback(() => {
    loadProducts(buildServerQuery());
  }, [buildServerQuery, loadProducts]);

  const clearFilters = useCallback(() => {
    setFilters({
      q: '',
      category: 'all',
      availableOnly: false,
      priceMin: '',
      priceMax: '',
      tags: [],
      ratingMin: '',
      ratingMax: '',
      freeShipping: false,
      pickup: false,
      sort: 'relevance',
      origin: '',
      maxDistanceKm: '',
      promoOnly: false,
      minDiscountPct: '',
      availableOn: '',
    });
    loadProducts({});
  }, [loadProducts]);

  return (
    <div className="main-container">
      <div className="page-header">
        <Link to="/marketplace" className="icon-button" title="Voltar">
          <FontAwesomeIcon icon={faArrowLeft} />
        </Link>
        <h2>Vitrine do Vendedor</h2>
        <button
          className="icon-button"
          onClick={() => {
            loadVendor();
            loadProducts(buildServerQuery());
          }}
          title="Recarregar"
        >
          <FontAwesomeIcon icon={faRotate} />
        </button>
      </div>

      {/* Cabeçalho do vendedor */}
      <div className="card vendor-header">
        {loading.vendor ? (
          <LoadingSpinner text="Carregando vendedor..." />
        ) : error && !vendor ? (
          <ErrorMessage message={error} />
        ) : (
          <div className="vendor-hero">
            <img
              src={vendor?.image || 'https://placehold.co/120x120?text=Loja'}
              alt={vendor?.name || 'Vendedor'}
              className="vendor-cover"
            />
            <div className="vendor-meta">
              <h3>{vendor?.name}</h3>
              {vendor?.address && (
                <p className="vendor-address">
                  <FontAwesomeIcon icon={faMapMarkerAlt} /> {vendor.address}
                </p>
              )}
              {vendor?.description && <p className="vendor-desc">{vendor.description}</p>}
            </div>
          </div>
        )}
      </div>

      {/* Filtros */}
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-title-with-icon">
          <FontAwesomeIcon icon={faFilter} />
          <h3>Filtrar & Ordenar</h3>
        </div>

        <div className="filters-grid">
          <div className="form-group">
            <label>Buscar</label>
            <input
              type="text"
              placeholder="Nome do produto..."
              value={filters.q}
              onChange={(e) => setFilters((p) => ({ ...p, q: e.target.value }))}
            />
          </div>

          <div className="form-group">
            <label>Categoria</label>
            <select
              value={filters.category}
              onChange={(e) => setFilters((p) => ({ ...p, category: e.target.value }))}
            >
              <option value="all">Todas</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label>Preço mín. (R$)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={filters.priceMin}
              onChange={(e) => setFilters((p) => ({ ...p, priceMin: e.target.value }))}
            />
          </div>

          <div className="form-group">
            <label>Preço máx. (R$)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={filters.priceMax}
              onChange={(e) => setFilters((p) => ({ ...p, priceMax: e.target.value }))}
            />
          </div>

          <div className="form-group">
            <label>
              <FontAwesomeIcon icon={faTag} /> Tags
            </label>
            <select
              multiple
              value={filters.tags}
              onChange={(e) =>
                setFilters((p) => ({
                  ...p,
                  tags: Array.from(e.target.selectedOptions).map((o) => o.value),
                }))
              }
              style={{ minHeight: 90 }}
            >
              {tagOptions.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <small>Use Ctrl/Cmd para selecionar várias</small>
          </div>

          <div className="form-group">
            <label>
              <FontAwesomeIcon icon={faStar} /> Avaliação mín.
            </label>
            <input
              type="number"
              min="0"
              max="5"
              step="0.5"
              value={filters.ratingMin}
              onChange={(e) => setFilters((p) => ({ ...p, ratingMin: e.target.value }))}
            />
          </div>

          <div className="form-group">
            <label>Avaliação máx.</label>
            <input
              type="number"
              min="0"
              max="5"
              step="0.5"
              value={filters.ratingMax}
              onChange={(e) => setFilters((p) => ({ ...p, ratingMax: e.target.value }))}
            />
          </div>

          <div className="form-group checkbox-group">
            <label>
              <input
                type="checkbox"
                checked={filters.freeShipping}
                onChange={(e) => setFilters((p) => ({ ...p, freeShipping: e.target.checked }))}
              />
              <FontAwesomeIcon icon={faTruck} /> Frete grátis
            </label>
          </div>

          <div className="form-group checkbox-group">
            <label>
              <input
                type="checkbox"
                checked={filters.pickup}
                onChange={(e) => setFilters((p) => ({ ...p, pickup: e.target.checked }))}
              />
              <FontAwesomeIcon icon={faStore} /> Retirada local
            </label>
          </div>

          {/* ---- NOVOS CAMPOS ---- */}
          <div className="form-group">
            <label>
              <FontAwesomeIcon icon={faLocationDot} /> Origem / Região
            </label>
            <input
              type="text"
              placeholder="Cidade, estado, região..."
              value={filters.origin}
              onChange={(e) => setFilters((p) => ({ ...p, origin: e.target.value }))}
            />
          </div>

          <div className="form-group">
            <label>Entrega até (km)</label>
            <input
              type="number"
              min="0"
              step="1"
              placeholder="ex.: 10"
              value={filters.maxDistanceKm}
              onChange={(e) => setFilters((p) => ({ ...p, maxDistanceKm: e.target.value }))}
            />
          </div>

          <div className="form-group checkbox-group">
            <label>
              <input
                type="checkbox"
                checked={filters.promoOnly}
                onChange={(e) => setFilters((p) => ({ ...p, promoOnly: e.target.checked }))}
              />
              <FontAwesomeIcon icon={faPercent} /> Somente promoções/cupom
            </label>
          </div>

          <div className="form-group">
            <label>Desconto mín. (%)</label>
            <input
              type="number"
              min="0"
              max="100"
              step="1"
              placeholder="ex.: 15"
              value={filters.minDiscountPct}
              onChange={(e) => setFilters((p) => ({ ...p, minDiscountPct: e.target.value }))}
            />
          </div>

          <div className="form-group">
            <label>
              <FontAwesomeIcon icon={faCalendarDays} /> Disponível em
            </label>
            <input
              type="date"
              value={filters.availableOn}
              onChange={(e) =>
                setFilters((p) => ({ ...p, availableOn: e.target.value ? toISODate(e.target.value) : '' }))
              }
            />
          </div>

          <div className="form-group">
            <label>Ordenar por</label>
            <select
              value={filters.sort}
              onChange={(e) => setFilters((p) => ({ ...p, sort: e.target.value }))}
            >
              <option value="relevance">Relevância</option>
              <option value="price_asc">Menor preço</option>
              <option value="price_desc">Maior preço</option>
              <option value="newest">Mais recentes</option>
              <option value="best">Mais vendidos</option>
              <option value="rating_desc">Melhor avaliados</option>
            </select>
          </div>
        </div>

        <div className="filters-actions">
          <button className="secondary-button" onClick={clearFilters}>
            Limpar
          </button>
          <button className="primary-button" onClick={applyFiltersServerSide}>
            Aplicar
          </button>
        </div>
      </div>

      {/* Lista de produtos */}
      <div className="card">
        <div className="card-title-with-icon">
          <FontAwesomeIcon icon={faShoppingCart} />
          <h3>Produtos</h3>
        </div>

        {loading.products ? (
          <LoadingSpinner text="Carregando produtos..." />
        ) : error && products.length === 0 ? (
          <ErrorMessage message={error} />
        ) : visibleProducts.length === 0 ? (
          <EmptyState
            title="Nenhum produto encontrado"
            message="Ajuste os filtros ou limpe a busca para ver mais itens."
          />
        ) : (
          <>
            <div className="grid-products">
              {visibleProducts.map((p) => (
                <ProductCard
                  key={p.id}
                  product={{
                    id: p.id,
                    title: p.title,
                    image_url: p.image_url,
                    price_cents: p.sale_cents || p.price_cents,
                    price_label: centsToBRL(p.sale_cents || p.price_cents),
                    // opcional: você pode exibir badge de promoção no ProductCard
                  }}
                  onAddToCart={() => handleAdd(p)}
                  showAddButton
                />
              ))}
            </div>

            {nextUrl && (
              <div style={{ display: 'flex', justifyContent: 'center', marginTop: 16 }}>
                <button className="secondary-button" disabled={loading.more} onClick={loadMore}>
                  {loading.more ? 'Carregando...' : 'Carregar mais'}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
