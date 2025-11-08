// saborconecta_frontend/src/pages/VendorDashboard.js

import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../hooks/useAuth';
import { apiService } from '../services/api';
import LoadingSpinner from '../components/LoadingSpinner';
import ErrorMessage from '../components/ErrorMessage';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBoxOpen, faStore, faTruck, faCheckCircle, faTimes, faSpinner, faChartLine, faWallet, faAward } from '@fortawesome/free-solid-svg-icons';
import PropTypes from 'prop-types';
import { parseErrorMessage } from '../utils/errorParser';
import { useInteraction } from '../context/InteractionContext';
import EmptyState from '../components/EmptyState';
function VendorDashboard() {
    const { user } = useAuth();
    const { showToast } = useInteraction();
    const [vendorProfile, setVendorProfile] = useState(null);
    const [products, setProducts] = useState([]);
    const [orders, setOrders] = useState([]);
    const [loading, setLoading] = useState(true);
    const [tab, setTab] = useState('profile');

    const [financialSummary, setFinancialSummary] = useState(null);
    const [transactions, setTransactions] = useState([]);
    const [loadingFinances, setLoadingFinances] = useState(false);

    const [fidelityProgram, setFidelityProgram] = useState(null);
    const [loadingFidelity, setLoadingFidelity] = useState(false);

    const fetchDashboardData = useCallback(async () => {
        if (!user?.local_vendor_profile) return;
        setLoading(true);
        try {
            const data = await apiService.marketplace.fetchVendorDetail(user.local_vendor_profile.id);
            setVendorProfile(data);
            setProducts(data.products || []);
        } catch (err) {
            console.error("Erro ao carregar dados do dashboard:", err);
        } finally {
            setLoading(false);
        }
    }, [user]);

    const fetchVendorOrders = useCallback(async () => {
        if (!user?.local_vendor_profile?.id) return;
        setLoading(true);
        try {
            const data = await apiService.vendors.fetchOrders(user.local_vendor_profile.id);
            setOrders(data?.results || []);
        } catch (err) {
            console.error("Erro ao carregar pedidos:", err);
        } finally {
            setLoading(false);
        }
    }, [user]);

    const fetchVendorFinances = useCallback(async () => {
        if (!user?.local_vendor_profile?.id) return;
        setLoadingFinances(true);
        try {
            const summary = await apiService.wallet.getSummary();
            const txs = await apiService.wallet.getTransactions();
            setFinancialSummary(summary);
            setTransactions(txs?.results || []);
        } catch (err) {
            console.error("Erro ao carregar dados financeiros:", err);
            showToast("Não foi possível carregar os dados financeiros.", "error");
        } finally {
            setLoadingFinances(false);
        }
    }, [user, showToast]);

    const fetchFidelityProgram = useCallback(async () => {
        if (!user?.local_vendor_profile?.id) return;
        setLoadingFidelity(true);
        try {
            const data = await apiService.vendors.fetchFidelityProgram(user.local_vendor_profile.id);
            setFidelityProgram(data);
        } catch (err) {
            console.error("Erro ao carregar programa de fidelidade:", err);
            showToast("Não foi possível carregar o programa de fidelidade.", "error");
        } finally {
            setLoadingFidelity(false);
        }
    }, [user, showToast]);

    const handleUpdateOrderStatus = useCallback(async (orderId, newStatus) => {
        if (!user?.local_vendor_profile?.id) return;
        if (!window.confirm(`Tem certeza que deseja mudar o status do pedido #${orderId} para ${newStatus}?`)) return;

        setLoading(true);
        try {
            await apiService.vendors.updateOrderStatus(user.local_vendor_profile.id, orderId, newStatus);
            await fetchVendorOrders();
            showToast(`Status do pedido #${orderId} atualizado para ${newStatus}!`, 'success');
        } catch (err) {
            console.error("Erro ao atualizar status do pedido:", err);
            const errorMessage = parseErrorMessage(err);
            showToast(`Falha ao atualizar pedido: ${errorMessage}`, 'error');
        } finally {
            setLoading(false);
        }
    }, [user, fetchVendorOrders, showToast]);

    useEffect(() => {
        fetchDashboardData();
    }, [fetchDashboardData]);

    useEffect(() => {
        if (tab === 'orders') {
            fetchVendorOrders();
        }
        if (tab === 'finances') {
            fetchVendorFinances();
        }
        if (tab === 'fidelity') {
            fetchFidelityProgram();
        }
    }, [tab, fetchVendorOrders, fetchVendorFinances, fetchFidelityProgram]);

    if (loading) return <LoadingSpinner text="A carregar dashboard..." />;

    if (!user?.is_authenticated || !vendorProfile) {
        return <p>Crie o seu perfil de vendedor para aceder a esta página.</p>;
    }

    const orderStatusText = (status) => {
        switch (status) {
            case 'PENDING_PAYMENT': return 'Aguardando Pagamento';
            case 'PROCESSING': return 'Em Processamento';
            case 'SHIPPED': return 'Enviado';
            case 'DELIVERED': return 'Entregue';
            case 'CANCELLED': return 'Cancelado';
            default: return 'Desconhecido';
        }
    };
    
    return (
        <div className="vendor-dashboard-page">
            <h1>Dashboard de Vendedor: {vendorProfile.name}</h1>
            
            <div className="establishment-tabs">
                <button className={`tab-button ${tab === 'profile' ? 'active' : ''}`} onClick={() => setTab('profile')}>Gerir Perfil</button>
                <button className={`tab-button ${tab === 'products' ? 'active' : ''}`} onClick={() => setTab('products')}>Gerir Produtos</button>
                <button className={`tab-button ${tab === 'orders' ? 'active' : ''}`} onClick={() => setTab('orders')}>
                    <FontAwesomeIcon icon={faBoxOpen} /> Pedidos
                </button>
                <button className={`tab-button ${tab === 'finances' ? 'active' : ''}`} onClick={() => setTab('finances')}>
                    <FontAwesomeIcon icon={faChartLine} /> Finanças
                </button>
                <button className={`tab-button ${tab === 'fidelity' ? 'active' : ''}`} onClick={() => setTab('fidelity')}>
                    <FontAwesomeIcon icon={faAward} /> Fidelidade
                </button>
            </div>
            
            <div className="tab-content">
                {tab === 'profile' && (
                    <section className="profile-management">
                        <h2>Gerir Perfil</h2>
                    </section>
                )}

                {tab === 'products' && (
                    <section className="product-management">
                        <h2>Gerir Produtos</h2>
                        <div className="product-list">
                            {products.map(product => (
                                <div key={product.id} className="product-management-item">
                                    <span>{product.name} - {product.price} Kz</span>
                                    <div>
                                        <button>Editar</button>
                                        <button>Apagar</button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </section>
                )}

                {tab === 'orders' && (
                    <section className="orders-management">
                        <h2>Pedidos Recebidos</h2>
                        {loading ? (
                            <LoadingSpinner text="A carregar pedidos..." />
                        ) : orders.length === 0 ? (
                            <EmptyState
                                icon={faBoxOpen}
                                title="Nenhum Pedido Recebido"
                                message="Ainda não há pedidos feitos ao seu estabelecimento."
                            />
                        ) : (
                            <ul className="orders-list">
                                {orders.map(order => (
                                    <li key={order.id} className="order-item">
                                        <div className="order-summary">
                                            <span>Pedido #{order.id}</span>
                                            <span className={`order-status status-${order.status.toLowerCase()}`}>
                                                {orderStatusText(order.status)}
                                            </span>
                                        </div>
                                        <div className="order-details">
                                        </div>
                                        <div className="order-actions">
                                            {order.status === 'PROCESSING' && (
                                                <button onClick={() => handleUpdateOrderStatus(order.id, 'SHIPPED')} className="action-button">
                                                    <FontAwesomeIcon icon={faTruck} /> Marcar como Enviado
                                                </button>
                                            )}
                                            {order.status === 'SHIPPED' && (
                                                <button onClick={() => handleUpdateOrderStatus(order.id, 'DELIVERED')} className="action-button primary-button">
                                                    <FontAwesomeIcon icon={faCheckCircle} /> Marcar como Entregue
                                                </button>
                                            )}
                                            {(order.status === 'PROCESSING' || order.status === 'PENDING_PAYMENT') && (
                                                <button onClick={() => handleUpdateOrderStatus(order.id, 'CANCELLED')} className="action-button secondary-button">
                                                    <FontAwesomeIcon icon={faTimes} /> Cancelar
                                                </button>
                                            )}
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                )}
                
                {tab === 'finances' && (
                    <section className="finances-management">
                        <h2><FontAwesomeIcon icon={faWallet} /> Resumo Financeiro</h2>
                        {loadingFinances ? (
                            <LoadingSpinner text="A carregar dados financeiros..." />
                        ) : financialSummary ? (
                            <>
                                <div className="financial-summary-card">
                                    <div className="summary-item">
                                        <h4>Total de Vendas</h4>
                                        <p>{financialSummary.total_sales}</p>
                                    </div>
                                    <div className="summary-item">
                                        <h4>Saldo Disponível</h4>
                                        <p>{financialSummary.available_balance}</p>
                                    </div>
                                    <div className="summary-item">
                                        <h4>Saldo Pendente</h4>
                                        <p>{financialSummary.pending_balance}</p>
                                    </div>
                                </div>
                                
                                <h3>Últimas Transações</h3>
                                <ul className="transaction-list">
                                    {transactions.map(tx => (
                                        <li key={tx.id} className={`transaction-item status-${tx.status.toLowerCase()}`}>
                                            <span>{tx.transaction_type}</span>
                                            <strong>{tx.amount}</strong>
                                            <p>{tx.description}</p>
                                            <small>{new Date(tx.created_at).toLocaleString()}</small>
                                        </li>
                                    ))}
                                </ul>
                            </>
                        ) : (
                            <ErrorMessage title="Dados não encontrados" message="Não foi possível carregar os dados financeiros." />
                        )}
                    </section>
                )}

                {tab === 'fidelity' && (
                    <section className="fidelity-management">
                        <h2><FontAwesomeIcon icon={faAward} /> Programa de Fidelidade</h2>
                        {loadingFidelity ? (
                            <LoadingSpinner text="A carregar programa de fidelidade..." />
                        ) : (
                            <div className="fidelity-details">
                                {fidelityProgram ? (
                                    <>
                                        <h4>{fidelityProgram.title}</h4>
                                        <p>{fidelityProgram.description}</p>
                                        <p><strong>Pontos por Kz:</strong> {fidelityProgram.points_per_aoa}</p>
                                        <p><strong>Recompensa:</strong> {fidelityProgram.reward_info}</p>
                                    </>
                                ) : (
                                    <EmptyState
                                        title="Nenhum programa de fidelidade ativo"
                                        message="Crie um programa para recompensar seus clientes mais fiéis."
                                    />
                                )}
                            </div>
                        )}
                    </section>
                )}
            </div>
        </div>
    );
}

VendorDashboard.propTypes = {
    user: PropTypes.object,
};

export default VendorDashboard;