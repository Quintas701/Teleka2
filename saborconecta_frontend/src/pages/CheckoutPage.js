// src/pages/CheckoutPage.js

// ATUALIZADO: Imports
import React, { useState, useEffect, useCallback } from 'react';
import { useCart } from '../context/CartContext';
import { apiService } from '../services/api'; // Corrigido para importação padrão
import { useNavigate, Link } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCreditCard, faWallet, faCheckCircle } from '@fortawesome/free-solid-svg-icons';
import { useInteraction } from '../context/InteractionContext'; // NOVO: Para toasts
import { parseErrorMessage } from '../utils/errorParser'; // NOVO: Para erros
import LoadingSpinner from '../components/LoadingSpinner'; // NOVO: Para feedback de loading

// NOVO: Função de formatação de moeda dinâmica
const formatCurrency = (cents, currency = 'AOA') => {
  const value = Number.isFinite(cents) ? cents / 100 : 0;
  return new Intl.NumberFormat('pt-AO', {
    style: 'currency',
    currency: currency,
  }).format(value);
};

export default function CheckoutPage() {
  const { items, totalCents, clearCart } = useCart();
  const { showToast } = useInteraction(); // NOVO: Hook para toasts
  const [method, setMethod] = useState('wallet');
  const [loading, setLoading] = useState(false);
  const [walletSummary, setWalletSummary] = useState(null); // NOVO: Estado para o saldo
  const navigate = useNavigate();

  // NOVO: Busca o saldo da carteira ao carregar a página
  useEffect(() => {
    const fetchWalletSummary = async () => {
      try {
        const summary = await apiService.wallet.getSummary();
        setWalletSummary(summary);
      } catch (err) {
        console.error("Não foi possível carregar o saldo da carteira.", err);
        showToast("Não foi possível carregar o saldo da sua carteira.", "error");
      }
    };
    fetchWalletSummary();
  }, [showToast]);

  // ATUALIZADO: Lógica de placeOrder simplificada e mais robusta
  const placeOrder = useCallback(async () => {
    if (items.length === 0) return;
    setLoading(true);
    try {
      // O payload agora é mais simples. O backend é responsável por calcular o total.
      const payload = {
        items: items.map(i => ({
          product_id: i.product_id,
          quantity: i.quantity,
        })),
        payment_method: method
      };

      // A API agora lida com a criação do pedido e o pagamento de forma atómica
      const order = await apiService.checkout.createOrder(payload);

      showToast('Pedido realizado com sucesso!', 'success');
      clearCart();
      // ATUALIZADO: Navega para a página de detalhes do novo pedido
      navigate(`/orders/${order.id}`);
    } catch (e) {
      // ATUALIZADO: Usa showToast para erros
      showToast(parseErrorMessage(e), 'error');
    } finally {
      setLoading(false);
    }
  }, [items, method, clearCart, navigate, showToast]);

  // ATUALIZADO: Usa a moeda do resumo da carteira, se disponível
  const currency = walletSummary?.currency || 'AOA';

  return (
    <div className="main-container-single-column">
      <div className="page-header">
        <h2>Checkout</h2>
      </div>

      {items.length === 0 ? (
        <div className="card">
          <p>Seu carrinho está vazio.</p>
          <Link className="primary-button" to="/marketplace">Ir para o Marketplace</Link>
        </div>
      ) : (
        <>
          <div className="card">
            <h3>Resumo do Pedido</h3>
            <ul className="checkout-list">
              {items.map(i => (
                <li key={i.product_id} className="checkout-item">
                  <span>{i.title} x {i.quantity}</span>
                  {/* ATUALIZADO: Usa formatCurrency */}
                  <strong>{formatCurrency(i.price_cents * i.quantity, currency)}</strong>
                </li>
              ))}
            </ul>
            <div className="summary-line">
              <span>Total</span>
              {/* ATUALIZADO: Usa formatCurrency */}
              <strong>{formatCurrency(totalCents, currency)}</strong>
            </div>
          </div>

          <div className="card">
            <h3>Método de Pagamento</h3>
            <div className="payment-options">
              <label className={`radio-card ${method === 'wallet' ? 'active' : ''}`}>
                <input type="radio" name="method" value="wallet" checked={method === 'wallet'} onChange={() => setMethod('wallet')} />
                <FontAwesomeIcon icon={faWallet} />
                <div>
                  Carteira Teleka
                  {/* NOVO: Exibe o saldo disponível */}
                  {walletSummary ? (
                    <small>Saldo disponível: {formatCurrency(walletSummary.balance * 100, currency)}</small>
                  ) : (
                    <small>A carregar saldo...</small>
                  )}
                </div>
              </label>
              {/* ATUALIZADO: Opção desativada com feedback claro */}
              <label className={`radio-card disabled`} title="Este método de pagamento estará disponível em breve.">
                <input type="radio" name="method" value="pix" disabled />
                <FontAwesomeIcon icon={faCreditCard} /> Pix/Cartão (em breve)
              </label>
            </div>
            <button className="primary-button" onClick={placeOrder} disabled={loading}>
              {loading ? <LoadingSpinner text="A processar..." small /> : <><FontAwesomeIcon icon={faCheckCircle} /> Finalizar Pedido</>}
            </button>
          </div>
        </>
      )}
    </div>
  );
}