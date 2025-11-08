import React from 'react';
import { useCart } from '../context/CartContext';
import EmptyState from './EmptyState';
import { Link } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faMinus, faPlus, faTrash } from '@fortawesome/free-solid-svg-icons';
import { formatCurrency } from '../utils/formatters';

function CartPanelCompact() {
    // CORRIGIDO: Usa os nomes corretos do useCart (items, updateQty, etc.)
    const { items, updateQty, removeFromCart, totalCents } = useCart();

    if (!items || items.length === 0) {
        return <EmptyState title="Carrinho vazio" message="Adicione itens para finalizar a compra." />;
    }

    return (
        <div className="card">
            <div className="cart-header">
                <h3>Seu carrinho</h3>
            </div>
            <ul className="cart-items">
                {items.map((it) => (
                    <li key={it.product_id} className="cart-item">
                        <img className="cart-thumb" src={it.image_url || 'https://placehold.co/64'} alt={it.title} />
                        <div className="cart-info">
                            <strong>{it.title}</strong>
                            {/* ATUALIZADO: Usa formatCurrency */}
                            <span>{formatCurrency(it.price_cents, it.currency)} · {it.unit || 'un'}</span>
                            <div className="qty-controls">
                                <button className="action-button" onClick={() => updateQty(it.product_id, it.quantity - 1)}><FontAwesomeIcon icon={faMinus} /></button>
                                <span className="qty">{it.quantity}</span>
                                <button className="action-button" onClick={() => updateQty(it.product_id, it.quantity + 1)}><FontAwesomeIcon icon={faPlus} /></button>
                                <button className="action-button" onClick={() => removeItem(it.product_id)}><FontAwesomeIcon icon={faTrash} /></button>
                            </div>
                        </div>
                        <div className="cart-line-total">{formatCurrency(it.price_cents * it.quantity, it.currency)}</div>
                    </li>
                ))}
            </ul>

            <div className="cart-summary">
                <div className="row"><span>Subtotal</span><span>{formatCurrency(totalCents)}</span></div>
                <div className="row total"><span>Total</span><span>{formatCurrency(totalCents)}</span></div>
                <Link to="/checkout" className="primary-button checkout-button">Finalizar compra</Link>
            </div>
        </div>
    );
}

export default CartPanelCompact;