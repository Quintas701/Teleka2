// src/components/QuickOrderForm.js

import React, { useState, useEffect, useCallback } from 'react';
import PropTypes from 'prop-types';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBolt, faMapMarkerAlt, faCreditCard, faWallet, faCheckCircle, faShoppingCart } from '@fortawesome/free-solid-svg-icons';
import LoadingSpinner from './LoadingSpinner';
import ErrorMessage from './ErrorMessage';
import EmptyState from './EmptyState';
import { apiService } from '../services/api';
import { parseErrorMessage } from '../utils/errorParser';
import { useCart } from '../context/CartContext';
import { useNavigate } from 'react-router-dom';

function QuickOrderForm({ currentUser, onOrderCreated, showToast }) {
    const navigate = useNavigate();
    const { clearCart } = useCart();
    
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [mostPurchasedProducts, setMostPurchasedProducts] = useState([]);
    const [lastDeliveryAddress, setLastDeliveryAddress] = useState('');
    const [lastPaymentMethod, setLastPaymentMethod] = useState('wallet');
    const [selectedProduct, setSelectedProduct] = useState(null);

    const fetchQuickOrderData = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            // Suponha que a API tenha um endpoint para obter os produtos mais comprados
            // e os últimos dados de entrega/pagamento.
            const data = await apiService.users.fetchMostPurchasedProducts(); 
            setMostPurchasedProducts(data?.products || []);
            setLastDeliveryAddress(data?.last_address || currentUser?.perfil?.address || '');
            setLastPaymentMethod(data?.last_payment_method || 'wallet');
        } catch (err) {
            console.error("Erro ao carregar dados para Pedido Rápido:", err);
            const errorMessage = parseErrorMessage(err);
            setError(`Não foi possível carregar dados para Pedido Rápido: ${errorMessage}`);
        } finally {
            setLoading(false);
        }
    }, [currentUser]);

    useEffect(() => {
        fetchQuickOrderData();
    }, [fetchQuickOrderData]);

    const handleQuickOrderSubmit = useCallback(async () => {
        if (!selectedProduct) {
            showToast("Selecione um produto para continuar.", "info");
            return;
        }

        setLoading(true);
        setError(null);
        try {
            const payload = {
                product_id: selectedProduct.id,
                quantity: 1, // Exemplo de quantidade fixa
                address: lastDeliveryAddress,
                payment_method: lastPaymentMethod,
            };
            
            const order = await apiService.checkout.createQuickOrder(payload);
            
            showToast('Pedido rápido realizado com sucesso!', 'success');
            clearCart();
            if (onOrderCreated) {
                onOrderCreated(order);
            } else {
                navigate(`/orders/${order.id}`);
            }
        } catch (err) {
            const errorMessage = parseErrorMessage(err);
            setError(`Erro ao processar pedido: ${errorMessage}`);
            showToast(`Erro ao processar pedido: ${errorMessage}`, "error");
        } finally {
            setLoading(false);
        }
    }, [selectedProduct, lastDeliveryAddress, lastPaymentMethod, navigate, showToast, clearCart, onOrderCreated]);


    if (loading) {
        return <LoadingSpinner text="Preparando Pedido Rápido..." />;
    }

    if (error) {
        return <ErrorMessage title="Erro no Pedido Rápido" message={error} onRetry={fetchQuickOrderData} />;
    }

    return (
        <div className="card quick-order-form">
            <h3><FontAwesomeIcon icon={faBolt} /> Pedido Rápido</h3>
            <p>Selecione um item comum e confirme para comprar com 1 clique.</p>

            <div className="form-group">
                <label>Produtos Comuns</label>
                {mostPurchasedProducts.length === 0 ? (
                    <EmptyState title="Nenhum produto encontrado" message="Comece a comprar para ver seus itens mais comuns aqui." />
                ) : (
                    <div className="product-selection-grid">
                        {mostPurchasedProducts.map(p => (
                            <div 
                                key={p.id}
                                className={`product-selection-item ${selectedProduct?.id === p.id ? 'active' : ''}`}
                                onClick={() => setSelectedProduct(p)}
                            >
                                <img src={p.image_url || 'https://placehold.co/60x60'} alt={p.name} className="product-thumb" />
                                <span className="product-name">{p.name}</span>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            <div className="form-group">
                <label><FontAwesomeIcon icon={faMapMarkerAlt} /> Endereço de Entrega</label>
                <input
                    type="text"
                    value={lastDeliveryAddress}
                    onChange={(e) => setLastDeliveryAddress(e.target.value)}
                    placeholder="Último endereço usado"
                />
            </div>
            
            <div className="form-group">
                <label><FontAwesomeIcon icon={faCreditCard} /> Método de Pagamento</label>
                <div className="payment-method-selector">
                    <button 
                        type="button"
                        className={`method-button ${lastPaymentMethod === 'wallet' ? 'active' : ''}`}
                        onClick={() => setLastPaymentMethod('wallet')}
                    >
                        <FontAwesomeIcon icon={faWallet} /> Carteira
                    </button>
                    {/* Outros métodos de pagamento podem ser adicionados aqui */}
                </div>
            </div>

            <button 
                className="primary-button quick-order-button" 
                onClick={handleQuickOrderSubmit} 
                disabled={loading || !selectedProduct}
            >
                {loading ? <LoadingSpinner small text="A processar..." /> : <><FontAwesomeIcon icon={faCheckCircle} /> Fazer Pedido</>}
            </button>
        </div>
    );
}

QuickOrderForm.propTypes = {
    currentUser: PropTypes.object.isRequired,
    onOrderCreated: PropTypes.func,
    showToast: PropTypes.func.isRequired,
};

export default QuickOrderForm;