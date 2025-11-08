// src/pages/MarketplacePage.js

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import PropTypes from 'prop-types';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
    faSearch, faBroom, faLocationCrosshairs, faStore, faTags,
    faPlusCircle, faBoxOpen, faCartPlus, faCheckCircle, faInfoCircle, faCalendarCheck, faFilter, faBolt
} from '@fortawesome/free-solid-svg-icons';
import { useNavigate } from 'react-router-dom'; // Importação adicionada

import { apiService } from '../services/api';
import { useCart } from '../context/CartContext';
import { useInteraction } from '../context/InteractionContext';

import LoadingSpinner from '../components/LoadingSpinner';
import EmptyState from '../components/EmptyState';
import ErrorMessage from '../components/ErrorMessage';
import VendorCard from '../components/VendorCard';
import ProductCard from '../components/ProductCard';
import CartPanelCompact from '../components/CartPanelCompact';
import QuickOrderForm from '../components/QuickOrderForm';
import ProductManagement from '../components/ProductManagement';

import { getDeliveryKm, hasPickup, getVendorCoords, haversineKm, formatKm } from '../utils/marketplaceUtils';

export default function MarketplacePage({ currentUser }) {
    const { addToCart } = useCart();
    const { showToast, onNavigateToVendor } = useInteraction();
    const navigate = useNavigate(); // Declaração da variável 'navigate'

    const isBusiness = !!(currentUser?.is_establishment_owner || currentUser?.establishment_info?.id);

    const [tab, setTab] = useState('comprar');
    const [sellTab, setSellTab] = useState('myProducts');

    const [vendors, setVendors] = useState([]);
    const [loadingVendors, setLoadingVendors] = useState(true);
    const [errVendors, setErrVendors] = useState('');
    const [selectedVendor, setSelectedVendor] = useState(null);
    const [products, setProducts] = useState([]);
    const [loadingProducts, setLoadingProducts] = useState(false);
    const [myProducts, setMyProducts] = useState([]);
    const [loadingMyProducts, setLoadingMyProducts] = useState(false);

    const [filters, setFilters] = useState({ q: '', tags: '', pickupOnly: false, nearMe: false, availableToday: false, radiusKm: 10, category: '' });
    const [debouncedFilters, setDebouncedFilters] = useState(filters);
    const [sortBy, setSortBy] = useState('name');
    const [geo, setGeo] = useState({ coords: null, error: '' });
    // ID do meu LocalVendor
    // ID do meu LocalVendor
const [myVendorId, setMyVendorId] = useState(null);

// Resolve /me na montagem (com cleanup para evitar setState após unmount)
useEffect(() => {
  let alive = true;
  (async () => {
    try {
      const me = await apiService.GET('/marketplace/local-vendors/me/', true)
        .catch(() => apiService.GET('/local-vendors/me/', true));
      if (alive && me?.id) setMyVendorId(me.id);
    } catch {}
  })();
  return () => { alive = false; };
}, []);

// Debounce dos filtros
useEffect(() => {
  const id = setTimeout(() => setDebouncedFilters(filters), 350);
  return () => clearTimeout(id);
}, [filters]);
// ID efetivo do LocalVendor (usar no "Meus Produtos")
const vendorId = useMemo(
  () => myVendorId ?? currentUser?.establishment_info?.vendor_id ?? null,
  [myVendorId, currentUser?.establishment_info?.vendor_id]
);

    const requestLocation = useCallback(() => {
        if (!('geolocation' in navigator)) {
            showToast('O seu navegador não suporta geolocalização.', 'error');
            return;
        }
        navigator.geolocation.getCurrentPosition(
            (pos) => setGeo({ coords: { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy }, error: '' }),
            (e) => {
                setGeo({ coords: null, error: e?.message || 'Não foi possível obter a sua localização.' });
                showToast('Não foi possível obter a sua localização.', 'error');
                setFilters((p) => ({ ...p, nearMe: false }));
            }
        );
    }, [showToast]);

    useEffect(() => {
        if (filters.nearMe) {
            if (!geo.coords) requestLocation();
            setSortBy('distance');
        }
    }, [filters.nearMe, geo.coords, requestLocation]);

    const loadVendors = useCallback(async (flt = {}, coords = null) => {
        setLoadingVendors(true);
        setErrVendors('');
        try {
            const query = {};
            if (flt.q) query.q = flt.q;
            if (flt.tags) query.tags = flt.tags;
            if (flt.pickupOnly) query.pickup_available = true;
            if (flt.availableToday) query.available_today = true;
            if (flt.nearMe && coords) {
                query.lat = coords.lat;
                query.lon = coords.lng;
                query.radius_km = Number(flt.radiusKm) || 10;
            }
            const data = await apiService.marketplace.fetchVendors(query);
            setVendors(Array.isArray(data?.results) ? data.results : []);
        } catch (e) {
            setErrVendors('Não foi possível carregar os vendedores.');
            setVendors([]);
        } finally {
            setLoadingVendors(false);
        }
    }, []);

    const loadProductsForVendor = useCallback(async (vendor) => {
        if (!vendor) return;
        setLoadingProducts(true);
        setProducts([]);
        try {
            const query = {};
            if (debouncedFilters.q) query.q = debouncedFilters.q;
            if (debouncedFilters.tags) query.tags = debouncedFilters.tags;
            if (debouncedFilters.category) query.category = debouncedFilters.category;
             const qs = new URLSearchParams(query).toString();
             const resp = await apiService.vendors.fetchProducts(vendor.id, qs);
            setProducts(Array.isArray(resp?.results) ? resp.results : []);
        } catch (e) {
            setProducts([]);
        } finally {
            setLoadingProducts(false);
        }
    }, [debouncedFilters.q, debouncedFilters.tags, debouncedFilters.category]);

    const fetchMyProducts = useCallback(async () => {
        setLoadingMyProducts(true);
        setMyProducts([]);
        try {
            if (isBusiness && vendorId) {
                const qs = new URLSearchParams({ page_size: 50 }).toString();
                const resp = await apiService.vendors.fetchProducts(vendorId, qs);

                setMyProducts(Array.isArray(resp?.results) ? resp.results : []);
            } else {
                // Implementar endpoint para produtos de utilizadores normais se necessário
            }
        } catch (e) {
            setMyProducts([]);
        } finally {
            setLoadingMyProducts(false);
        }
    }, [isBusiness, vendorId]);

    useEffect(() => {
        loadVendors(debouncedFilters, debouncedFilters.nearMe ? geo.coords : null);
    }, [debouncedFilters, geo.coords, loadVendors]);

    useEffect(() => {
        if (selectedVendor) loadProductsForVendor(selectedVendor);
    }, [selectedVendor, loadProductsForVendor]);

    useEffect(() => {
        if (tab === 'sell') fetchMyProducts();
    }, [tab, fetchMyProducts]);

    const quickCategories = useMemo(() => (['Lanches', 'Vegetais', 'Doces', 'Massas']), []);

    const orderedVendors = useMemo(() => {
        let list = [...vendors];
        if (sortBy === 'name') list.sort((a, b) => String(a?.name || '').localeCompare(String(b?.name || '')));
        else if (sortBy === 'delivery') list.sort((a, b) => getDeliveryKm(b) - getDeliveryKm(a));
        else if (sortBy === 'distance' && geo.coords) list.sort((a, b) => haversineKm(geo.coords, getVendorCoords(a)) - haversineKm(geo.coords, getVendorCoords(b)));
        return list;
    }, [vendors, sortBy, geo.coords]);

    const handleAddToCart = (productData) => {
        addToCart(productData);
        showToast(`"${productData.displayName}" adicionado ao carrinho!`, 'success');
    };

    const sellTabLabel = isBusiness ? 'Meus Produtos' : 'Vender';

    return (
        <div className="marketplace-page-container">
            <div className="marketplace-header">
                <h2><FontAwesomeIcon icon={faStore} /> Marketplace</h2>
                <p>Compre de vendedores locais ou publique seus próprios produtos.</p>
            </div>

            <div className="marketplace-toolbar">
                <div className="toolbar-group input-with-icon">
                    <FontAwesomeIcon icon={faSearch} />
                    <input
                        placeholder="Buscar vendedores, pratos..."
                        value={filters.q}
                        onChange={(e) => setFilters((p) => ({ ...p, q: e.target.value }))}
                    />
                </div>
                <div className="toolbar-group">
                    <label className="checkbox">
                        <input type="checkbox" checked={filters.pickupOnly} onChange={(e) => setFilters(p => ({ ...p, pickupOnly: !!e.target.checked }))} />
                        Retirada no local
                    </label>
                    <label className="checkbox">
                        <input type="checkbox" checked={filters.nearMe} onChange={(e) => setFilters(p => ({ ...p, nearMe: !!e.target.checked }))} />
                        Perto de mim
                    </label>
                    <label className="checkbox">
                        <input type="checkbox" checked={filters.availableToday} onChange={(e) => setFilters(p => ({ ...p, availableToday: !!e.target.checked }))} />
                        <FontAwesomeIcon icon={faCalendarCheck} /> Disponível Hoje
                    </label>
                </div>
                <div className="toolbar-group">
                    <button type="button" className={`action-button ${filters.nearMe ? 'active' : ''}`} onClick={() => { setFilters(p => ({ ...p, nearMe: true })); requestLocation(); }}>
                        <FontAwesomeIcon icon={faLocationCrosshairs} /> Usar Localização
                    </button>
                    <button type="button" className="action-button" onClick={() => { setFilters({ q: '', tags: '', pickupOnly: false, nearMe: false, availableToday: false, radiusKm: 10, category: '' }); setSelectedVendor(null); }}>
                        <FontAwesomeIcon icon={faBroom} /> Limpar
                    </button>
                </div>
            </div>

            <div className="chip-list" style={{ marginBottom: 12 }}>
                <span className={`chip ${filters.category === '' ? 'active' : ''}`} onClick={() => setFilters(p => ({ ...p, category: '' }))}>Tudo</span>
                {quickCategories.map((c) => (
                    <span key={c} className={`chip ${filters.category === c ? 'active' : ''}`} onClick={() => setFilters(p => ({ ...p, category: p.category === c ? '' : c }))} role="button">
                        <FontAwesomeIcon icon={faTags} /> {c}
                    </span>
                ))}
            </div>

            <div className="shop-tabs" style={{ marginBottom: 12 }}>
                <button className={`tab-btn ${tab === 'comprar' ? 'active' : ''}`} onClick={() => setTab('comprar')}>Comprar</button>
                {isBusiness && (
                    <button className={`tab-btn ${tab === 'sell' ? 'active' : ''}`} onClick={() => setTab('sell')}>{sellTabLabel}</button>
                )}
                <button className={`tab-btn ${tab === 'quick-order' ? 'active' : ''}`} onClick={() => setTab('quick-order')}>
                    <FontAwesomeIcon icon={faBolt} /> Pedido Rápido
                </button>
            </div>

            {tab === 'comprar' ? (
                <div className="marketplace-content-grid">
                    <aside className="vendors-panel">
                        <h3>Vendedores</h3>
                        {loadingVendors ? <LoadingSpinner text="A carregar..." /> : errVendors ? <ErrorMessage message={errVendors} /> : orderedVendors.length === 0 ? <EmptyState title="Nenhum vendedor encontrado" /> : (
                            <ul className="vendor-list">
                                {orderedVendors.map(v => (
                                    <li key={v.id} className={`vendor-list-item ${selectedVendor?.id === v.id ? 'active' : ''}`} onClick={() => setSelectedVendor(v)}>
                                        <VendorCard vendor={v} />
                                        <div className="vendor-meta">
                                            {hasPickup(v) && <span className="chip">Retirada</span>}
                                            {getDeliveryKm(v) > 0 && <span className="chip">Entrega até {getDeliveryKm(v)} km</span>}
                                            {geo.coords && <span className="chip">{formatKm(haversineKm(geo.coords, getVendorCoords(v)))} de si</span>}
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </aside>

                    <section className="products-panel">
                        <div className="products-header">
                            <h3>{selectedVendor ? selectedVendor.name : 'Selecione um Vendedor'}</h3>
                            <select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
                                <option value="name">Ordenar por Nome</option>
                                <option value="distance">Mais Perto</option>
                                <option value="delivery">Maior Raio de Entrega</option>
                            </select>
                        </div>
                        {!selectedVendor ? <EmptyState title="Escolha um vendedor" /> : loadingProducts ? <LoadingSpinner text="A carregar produtos..." /> : products.length === 0 ? <EmptyState title="Sem produtos" /> : (
                            <div className="product-grid">
                                {products.map(p => (
                                    <ProductCard
                                        key={p.id}
                                        product={p}
                                        vendor={selectedVendor}
                                        onAddToCart={handleAddToCart}
                                        onProductClick={() => onNavigateToVendor(selectedVendor.id)}
                                        onNavigateToVendor={() => onNavigateToVendor(selectedVendor.id)}
                                    />
                                ))}
                            </div>
                        )}
                    </section>

                    <aside className="cart-panel">
                        <CartPanelCompact />
                    </aside>
                </div>
            ) : tab === 'quick-order' ? (
                <div className="marketplace-content-grid" style={{ gridTemplateColumns: '1fr 360px' }}>
                     <section className="products-panel">
                        <QuickOrderForm
                            currentUser={currentUser}
                            onOrderCreated={(order) => {
                                navigate(`/orders/${order.id}`);
                            }}
                            showToast={showToast}
                        />
                     </section>
                     <aside className="cart-panel">
                        <CartPanelCompact />
                     </aside>
                </div>
            ) : (
                <div className="marketplace-content-grid" style={{ gridTemplateColumns: '1fr 360px' }}>
                    <section className="products-panel" style={{ gridColumn: '1 / 2' }}>
                        <ProductManagement
                            currentUser={currentUser}
                            isBusiness={isBusiness}
                            vendorId={vendorId}
                            myProducts={myProducts}
                            loadingMyProducts={loadingMyProducts}
                            fetchMyProducts={fetchMyProducts}
                            showToast={showToast}
                            onNavigateToVendor={onNavigateToVendor}
                        />
                    </section>
                    <aside className="cart-panel" style={{ gridColumn: '2 / 3' }}>
                        <div className="card">
                            <h3><FontAwesomeIcon icon={faInfoCircle} /> Boas práticas</h3>
                            <ul style={{ margin: '8px 0 0 16px', color: 'var(--muted)' }}>
                                <li>Use fotos nítidas e com boa iluminação.</li>
                                <li>Seja transparente sobre ingredientes e validade.</li>
                                <li>Defina claramente as opções de entrega e retirada.</li>
                                <li>Responda rapidamente às mensagens dos compradores.</li>
                            </ul>
                        </div>
                        <div className="card" style={{ marginTop: 12 }}>
                            <h3><FontAwesomeIcon icon={faTags} /> Categorias Populares</h3>
                            <div className="chip-list">
                                {quickCategories.map(c => (<span key={c} className="chip" onClick={() => setFilters(p => ({ ...p, category: c, q: '' }))}>{c}</span>))}
                            </div>
                        </div>
                    </aside>
                </div>
            )}
        </div>
    );
}

MarketplacePage.propTypes = {
    currentUser: PropTypes.object,
    showToast: PropTypes.func,
};