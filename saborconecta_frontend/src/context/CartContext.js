// src/context/CartContext.js
import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useCallback,
} from 'react';
import PropTypes from 'prop-types';
import { apiService } from '../services/api';

const LS_KEY = 'sc_cart_v1';
const CartCtx = createContext(null);

const cents = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

// Trata 404 como "sem carrinho" (não é erro)
const is404 = (e) =>
  e?.status === 404 ||
  e?.response?.status === 404 ||
  String(e?._raw || e?.message || '').includes('404') ||
  e?.detail === 'Não encontrado.';

/**
 * Normaliza os itens do carrinho vindos do servidor para um formato consistente.
 */
function normalizeServerItems(server) {
  const arr = Array.isArray(server?.items)
    ? server.items
    : Array.isArray(server)
    ? server
    : [];
  return arr.map((i) => {
    const product = i.product || i.produto || {};
    const product_id = i.product_id ?? i.produto_id ?? product.id ?? i.id;
    const title =
      i.title || i.nome || product.title || product.name || 'Produto';
    const image_url =
      i.image_url ||
      i.imagem_url ||
      product.image_url ||
      product.image ||
      product.thumbnail;
    const vendor_id =
      i.vendor_id ||
      i.establishment_id ||
      product.vendor_id ||
      product.establishment_id ||
      null;
    const price_cents = cents(
      i.price_cents ??
        product.price_cents ??
        Math.round((i.price ?? product.price ?? 0) * 100)
    );
    const quantity = Number(i.quantity ?? i.qtd ?? 1) || 1;
    const currency = i.currency || product.currency || 'AOA';
    const meta = i.meta || {};
    return {
      product_id,
      title,
      image_url,
      price_cents,
      vendor_id,
      quantity,
      currency,
      meta,
    };
  });
}

export function CartProvider({ children }) {
  const [items, setItems] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(LS_KEY)) || [];
    } catch {
      return [];
    }
  });
  const [sync, setSync] = useState({
    syncing: false,
    lastAt: null,
    error: null,
  });
  const debounceRef = useRef(null);
  const mountedRef = useRef(false);

  // Persistência local a cada mudança nos itens
  useEffect(() => {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(items));
    } catch {}
  }, [items]);

  const replaceItems = useCallback(
    (next) => setItems(Array.isArray(next) ? next : []),
    []
  );

  const addToCart = useCallback((product, qty = 1) => {
    if (!product) return;
    setItems((prev) => {
      const product_id = product.id ?? product.product_id;
      if (!product_id) return prev;

      const idx = prev.findIndex((i) => i.product_id === product_id);

      const base = {
        product_id,
        title:
          product.displayName ||
          product.title ||
          product.name ||
          'Produto',
        image_url:
          product.imageUrl || product.image_url || product.image || null,
        price_cents: cents(
          product.salePriceCents || product.priceCents || product.price_cents
        ),
        vendor_id: product.vendor_id || product.vendor?.id || null,
        currency: product.currency || 'AOA',
        meta: {},
      };

      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = {
          ...copy[idx],
          quantity: (copy[idx].quantity || 1) + (Number(qty) || 1),
        };
        return copy;
      }
      return [...prev, { ...base, quantity: Number(qty) || 1 }];
    });
  }, []);

  const updateQty = useCallback((productId, qty) => {
    setItems((prev) =>
      prev.map((i) =>
        i.product_id === productId
          ? { ...i, quantity: Math.max(1, Number(qty) || 1) }
          : i
      )
    );
  }, []);

  const removeFromCart = useCallback((productId) => {
    setItems((prev) => prev.filter((i) => i.product_id !== productId));
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
    // Limpa também no servidor de forma assíncrona (ignora 404)
    if (apiService.hasAuthToken && apiService.hasAuthToken()) {
      apiService.cart.clear().catch((e) => {
        if (!is404(e))
          console.error('Falha ao limpar carrinho no servidor:', e);
      });
    }
  }, []);

  const totalCents = useMemo(
    () =>
      items.reduce(
        (acc, i) => acc + cents(i.price_cents) * (i.quantity || 1),
        0
      ),
    [items]
  );

  // Envia o carrinho local para o servidor (ignora 404)
  const pushLocalToServer = useCallback(async (list) => {
    try {
      setSync((s) => ({ ...s, syncing: true, error: null }));
      await apiService.cart.set(list || []);
      setSync({ syncing: false, lastAt: Date.now(), error: null });
    } catch (e) {
      if (is404(e)) {
        setSync({ syncing: false, lastAt: Date.now(), error: null });
        return;
      }
      console.error('Falha ao enviar carrinho para o servidor:', e);
      setSync({
        syncing: false,
        lastAt: Date.now(),
        error: e?.message || 'Falha ao sincronizar',
      });
    }
  }, []);

  // Puxa o carrinho do servidor (404 => vazio)
  const pullFromServer = useCallback(async () => {
    try {
      setSync((s) => ({ ...s, syncing: true, error: null }));
      const remoteItems = await apiService.cart.get();
      const normalized = normalizeServerItems(remoteItems);

      if (normalized.length > 0) {
        replaceItems(normalized);
      } else if ((items || []).length > 0) {
        // servidor vazio mas local tem itens → opcionalmente envia local
        await pushLocalToServer(items);
      }
      setSync({ syncing: false, lastAt: Date.now(), error: null });
    } catch (e) {
      if (is404(e)) {
        setSync({ syncing: false, lastAt: Date.now(), error: null });
        return;
      }
      console.error('Falha ao puxar carrinho do servidor:', e);
      setSync({
        syncing: false,
        lastAt: Date.now(),
        error: e?.message || 'Falha ao sincronizar',
      });
    }
  }, [items, replaceItems, pushLocalToServer]);

  // Sincroniza ao montar (se autenticado)
  useEffect(() => {
    mountedRef.current = true;
    if (apiService.hasAuthToken && apiService.hasAuthToken()) {
      pullFromServer();
    }
    return () => {
      mountedRef.current = false;
    };
  }, [pullFromServer]);

  // Sincroniza alterações locais (debounce) se autenticado
  useEffect(() => {
    if (!apiService.hasAuthToken || !apiService.hasAuthToken()) return;
    if (!mountedRef.current) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);

    debounceRef.current = setTimeout(() => {
      pushLocalToServer(items);
    }, 800);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [items, pushLocalToServer]);

  const value = useMemo(
    () => ({
      items,
      addToCart,
      updateQty,
      removeFromCart,
      clearCart,
      totalCents,
      isSyncing: sync.syncing,
      lastSyncAt: sync.lastAt,
      syncError: sync.error,
    }),
    [items, addToCart, updateQty, removeFromCart, clearCart, totalCents, sync]
  );

  return <CartCtx.Provider value={value}>{children}</CartCtx.Provider>;
}

CartProvider.propTypes = {
  children: PropTypes.node,
};

export const useCart = () => useContext(CartCtx);
