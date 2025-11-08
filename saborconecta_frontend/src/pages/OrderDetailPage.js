import React, { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import apiService from '../services/api';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowLeft, faRotate, faWallet, faBan } from '@fortawesome/free-solid-svg-icons';

const centsToBRL = (c) => (c/100).toLocaleString('pt-BR', { style:'currency', currency:'BRL' });

export default function OrderDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const oid = id;

  const load = useCallback(async () => {
    if (!oid) return;
    setLoading(true);
    try {
      const data = await apiService.orders.fetchDetail(oid);
      setOrder(data);
    } catch (e) {
      console.error(e);
      setOrder(null);
    } finally {
      setLoading(false);
    }
  }, [oid]);

  useEffect(() => { load(); }, [load]);

  const payWithWallet = async () => {
    if (!order) return;
    setBusy(true);
    try {
      await apiService.checkout.payWithWallet(order.id || order.order_id);
      await load();
      alert('Pagamento processado com sucesso!');
    } catch (e) {
      alert(e?.message || 'Não foi possível pagar com a carteira.');
    } finally { setBusy(false); }
  };

  const cancelOrder = async () => {
    if (!order) return;
    if (!window.confirm('Tem certeza que deseja cancelar este pedido?')) return;
    setBusy(true);
    try {
      await apiService.orders.cancel(order.id || order.order_id);
      await load();
      alert('Pedido cancelado.');
    } catch (e) {
      alert(e?.message || 'Não foi possível cancelar o pedido.');
    } finally { setBusy(false); }
  };

  return (
    <div className="main-container-single-column">
      <div className="page-header">
        <button className="icon-button" onClick={() => navigate(-1)} title="Voltar">
          <FontAwesomeIcon icon={faArrowLeft} />
        </button>
        <h2>Pedido #{oid}</h2>
        <button className="icon-button" onClick={load} title="Recarregar">
          <FontAwesomeIcon icon={faRotate} />
        </button>
      </div>

      <div className="card">
        {loading ? (
          <p>Carregando...</p>
        ) : !order ? (
          <p>Pedido não encontrado.</p>
        ) : (
          <>
            <div className="summary-line">
              <span>Status</span>
              <strong>{order.status || 'desconhecido'}</strong>
            </div>

            <div className="summary-line">
              <span>Total</span>
              <strong>{centsToBRL(order.total_cents ?? order.total ?? 0)}</strong>
            </div>

            {Array.isArray(order.items) && order.items.length > 0 && (
              <>
                <h3>Itens</h3>
                <ul className="checkout-list">
                  {order.items.map((it, idx) => {
                    const qty = it.quantity || 1;
                    const title = it.title || it.name || it.product?.title || it.product?.name || `Item ${idx+1}`;
                    const unit = it.price_cents ?? Math.round((it.price || 0) * 100);
                    return (
                      <li key={it.id || idx} className="checkout-item">
                        <span>{title} x {qty}</span>
                        <strong>{centsToBRL(unit * qty)}</strong>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}

            <div className="summary-actions" style={{ gap: 8 }}>
              <Link className="secondary-button" to="/orders">Voltar aos pedidos</Link>
              {(order.status === 'created' || order.status === 'pending') && (
                <>
                  <button className="primary-button" onClick={payWithWallet} disabled={busy}>
                    <FontAwesomeIcon icon={faWallet} /> Pagar com Carteira
                  </button>
                  <button className="danger-button" onClick={cancelOrder} disabled={busy}>
                    <FontAwesomeIcon icon={faBan} /> Cancelar Pedido
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
