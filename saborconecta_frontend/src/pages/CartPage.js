import React from 'react';
import { useCart } from '../context/CartContext';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faMinus, faPlus, faTrash, faShoppingCart } from '@fortawesome/free-solid-svg-icons';
import { Link, useNavigate } from 'react-router-dom';

const centsToBRL = (c) => (c/100).toLocaleString('pt-BR', { style:'currency', currency:'BRL' });

export default function CartPage() {
  const { items, updateQty, removeFromCart, totalCents } = useCart();
  const navigate = useNavigate();

  return (
    <div className="main-container-single-column">
      <div className="page-header">
        <h2><FontAwesomeIcon icon={faShoppingCart} /> Carrinho</h2>
      </div>

      {items.length === 0 ? (
        <div className="card">
          <p>Seu carrinho está vazio.</p>
          <Link className="primary-button" to="/marketplace">Ir ao Marketplace</Link>
        </div>
      ) : (
        <>
          <div className="card">
            <ul className="cart-list">
              {items.map(it => (
                <li key={it.product_id} className="cart-item">
                  <img src={it.image_url || 'https://placehold.co/80x80'} alt={it.title} />
                  <div className="cart-info">
                    <h4>{it.title}</h4>
                    <div className="cart-controls">
                      <button className="icon-button" onClick={() => updateQty(it.product_id, it.quantity - 1)}><FontAwesomeIcon icon={faMinus} /></button>
                      <span className="qty">{it.quantity}</span>
                      <button className="icon-button" onClick={() => updateQty(it.product_id, it.quantity + 1)}><FontAwesomeIcon icon={faPlus} /></button>
                      <button className="icon-button danger" onClick={() => removeFromCart(it.product_id)} title="Remover">
                        <FontAwesomeIcon icon={faTrash} />
                      </button>
                    </div>
                  </div>
                  <div className="cart-price">
                    <div>{centsToBRL(it.price_cents)}</div>
                    <small>Total: {centsToBRL(it.price_cents * it.quantity)}</small>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="card cart-summary">
            <div className="summary-line">
              <span>Subtotal</span>
              <strong>{centsToBRL(totalCents)}</strong>
            </div>
            <div className="summary-actions">
              <button className="primary-button" onClick={() => navigate('/checkout')}>
                Avançar para o Checkout
              </button>
              <Link className="secondary-button" to="/marketplace">Continuar comprando</Link>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
