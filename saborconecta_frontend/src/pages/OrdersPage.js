import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBoxOpen, faSearch, faRotateRight } from '@fortawesome/free-solid-svg-icons';

import apiService from '../services/api';
import LoadingSpinner from '../components/LoadingSpinner';
import EmptyState from '../components/EmptyState';

const centsToBRL = (c) =>
  ((c ?? 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const getOrderId = (o) => o?.id ?? o?.order_id ?? o?.guid ?? '';

export default function OrdersPage() {
  const [orders, setOrders] = useState([]);
  const [nextUrl, setNextUrl] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const navigate = useNavigate();

  const normalizeListResponse = (data) => {
    if (!data) return { results: [], next: null };
    if (Array.isArray(data)) return { results: data, next: null };
    return { results: data.results || [], next: data.next || null };
  };

  const tryFetchOrders = async (page = 1) => {
    // 1) usa módulo se existir
    if (apiService?.orders?.fetchList) {
      const got = await apiService.orders.fetchList(`?page=${page}`);
      return normalizeListResponse(got);
    }
    // 2) fallbacks diretos de rota
    const candidates = [
      `/orders/?page=${page}`,
      `/pedidos/?page=${page}`,
      `/ecommerce/orders/?page=${page}`,
      `/marketplace/orders/?page=${page}`,
    ];
    let lastErr;
    for (const ep of candidates) {
      try {
        const got = await apiService.GET(ep, true);
        return normalizeListResponse(got);
      } catch (e) {
        lastErr = e;
        // tenta próxima rota se for 404/405
        if (!(e?.status && [404, 405].includes(e.status))) {
          throw e;
        }
      }
    }
    if (lastErr) throw lastErr;
    return { results: [], next: null };
  };

  const loadFirstPage = useCallback(async () => {
    setError('');
    setLoading(true);
    try {
      const { results, next } = await tryFetchOrders(1);
      setOrders(results);
      setNextUrl(next || null);
    } catch (e) {
      console.error(e);
      setError('Não foi possível carregar seus pedidos.');
      setOrders([]);
      setNextUrl(null);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadMore = useCallback(async () => {
    if (!nextUrl) return;
    setLoadingMore(true);
    try {
      const data = await apiService.GET(nextUrl, true); // aceita URL absoluta
      const { results, next } = normalizeListResponse(data);
      setOrders((prev) => prev.concat(results));
      setNextUrl(next || null);
    } catch (e) {
      console.error(e);
      setError('Falha ao carregar mais pedidos.');
    } finally {
      setLoadingMore(false);
    }
  }, [nextUrl]);

  useEffect(() => {
    loadFirstPage();
  }, [loadFirstPage]);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return orders;
    return orders.filter((o) => {
      const id = String(getOrderId(o));
      const status = String(o?.status ?? '').toLowerCase();
      return id.includes(term) || status.includes(term);
    });
  }, [orders, q]);

  return (
    <div className="main-container-single-column">
      <div className="page-header" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <h2 style={{ margin: 0 }}>
          <FontAwesomeIcon icon={faBoxOpen} /> Meus Pedidos
        </h2>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          <div className="input-with-icon">
            <FontAwesomeIcon icon={faSearch} />
            <input
              placeholder="Buscar por nº ou status…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <button
            className="action-button"
            onClick={loadFirstPage}
            title="Recarregar"
            aria-label="Recarregar pedidos"
          >
            <FontAwesomeIcon icon={faRotateRight} /> Atualizar
          </button>
        </div>
      </div>

      <div className="card">
        {loading ? (
          <div className="loading-spinner">
            <LoadingSpinner text="Carregando pedidos..." />
          </div>
        ) : error ? (
          <EmptyState
            title="Não foi possível carregar"
            message={error}
            actionLabel="Tentar novamente"
            onAction={loadFirstPage}
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            title="Você ainda não tem pedidos"
            message={q ? 'Nenhum pedido corresponde à sua busca.' : 'Faça uma compra para ver seus pedidos aqui.'}
          />
        ) : (
          <>
            <ul className="orders-list" style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 12 }}>
              {filtered.map((o) => {
                const id = getOrderId(o);
                const totalCents = o?.total_cents ?? o?.total ?? 0;
                const createdAt = o?.created_at ? new Date(o.created_at) : null;
                const status = o?.status || 'criado';

                return (
                  <li
                    key={id}
                    className="order-item"
                    onClick={() => navigate(`/orders/${id}`)}
                    style={{
                      cursor: 'pointer',
                      padding: 12,
                      borderRadius: 12,
                      border: '1px solid rgba(0,0,0,.08)',
                      background: 'var(--bg-soft, #f6f7f9)',
                      display: 'grid',
                      gap: 6,
                    }}
                  >
                    <div className="order-line" style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>#{id}</span>
                      <strong>{centsToBRL(totalCents)}</strong>
                    </div>
                    <div
                      className="order-line small"
                      style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--muted, #6b7280)', fontSize: 12 }}
                    >
                      <span>
                        Status:{' '}
                        <b style={{ textTransform: 'capitalize', color: 'var(--text, #1f2937)' }}>
                          {status.replace('_', ' ')}
                        </b>
                      </span>
                      <span>{createdAt ? createdAt.toLocaleString('pt-BR') : ''}</span>
                    </div>
                  </li>
                );
              })}
            </ul>

            {nextUrl && (
              <div style={{ marginTop: 12 }}>
                <button className="primary-button" onClick={loadMore} disabled={loadingMore} style={{ width: '100%' }}>
                  {loadingMore ? 'Carregando…' : 'Carregar mais'}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
