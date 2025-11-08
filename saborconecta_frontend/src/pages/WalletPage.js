// src/pages/WalletPage.js

// ATUALIZADO: Imports
import React, { useEffect, useState, useCallback } from 'react';
import PropTypes from 'prop-types';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faPlusCircle, faArrowDown, faWallet } from '@fortawesome/free-solid-svg-icons';
import { apiService } from '../services/api'; // Usa o serviço central
import LoadingSpinner from '../components/LoadingSpinner';
import EmptyState from '../components/EmptyState';
import { useInteraction } from '../context/InteractionContext';
import { parseErrorMessage } from '../utils/errorParser';

// ATUALIZADO: Função de formatação de moeda agora é dinâmica
const formatCurrency = (cents, currency = 'AOA') => {
  const value = Number.isFinite(cents) ? cents / 100 : 0;
  // Intl.NumberFormat é o padrão moderno para internacionalização
  return new Intl.NumberFormat('pt-AO', { // Pode ser ajustado com base na localização do usuário
    style: 'currency',
    currency: currency,
  }).format(value);
};

/* RECOMENDAÇÃO: Mover os componentes AddFundsModal e WithdrawModal para os seus próprios ficheiros
  em 'src/components/AddFundsModal.js' e 'src/components/WithdrawModal.js' para melhor organização.
  O código abaixo os mantém aqui por simplicidade, mas a separação é ideal.
*/

// =========================
//   Modais
// =========================
function AddFundsModal({ onClose, onCreated, showToast }) {
  const [amount, setAmount] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    const cents = Math.round(parseFloat(amount.replace(',', '.')) * 100);
    if (!Number.isFinite(cents) || cents <= 0) {
      showToast?.('Informe um valor válido.', 'error');
      return;
    }
    setLoading(true);
    try {
      // ATUALIZADO: Usa o apiService centralizado
      await apiService.wallet.createDepositIntent({ amount_cents: cents, method: 'pix' });
      onCreated?.();
    } catch (err) {
      showToast?.(parseErrorMessage(err) || 'Erro ao iniciar depósito.', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="modal-content small">
        <h3>Adicionar Fundos</h3>
        <form onSubmit={submit}>
          <label>Valor</label> {/* Removido "(R$)" para ser genérico */}
          <input
            type="number"
            step="0.01"
            min="0"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0,00"
            required
            disabled={loading}
          />
          <div className="modal-actions">
            <button type="button" className="secondary-button" onClick={onClose} disabled={loading}>Cancelar</button>
            <button type="submit" className="primary-button" disabled={loading}>
              {loading ? 'Enviando...' : 'Depositar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
AddFundsModal.propTypes = {
  onClose: PropTypes.func.isRequired,
  onCreated: PropTypes.func,
  showToast: PropTypes.func,
};

function WithdrawModal({ onClose, onRequested, showToast }) {
  const [amount, setAmount] = useState('');
  const [pixKey, setPixKey] = useState(''); // Exemplo; idealmente, isso seria uma seleção de `method_id`
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    const cents = Math.round(parseFloat(amount.replace(',', '.')) * 100);
    if (!Number.isFinite(cents) || cents <= 0) {
      showToast?.('Informe um valor válido.', 'error');
      return;
    }
    if (!pixKey.trim()) {
      showToast?.('Informe um destino para o saque.', 'error');
      return;
    }
    setLoading(true);
    try {
      // ATUALIZADO: Usa o apiService centralizado
      // NOTA: O ideal seria ter uma UI para o usuário escolher um `method_id` salvo.
      // Aqui, estamos simplificando e enviando a chave PIX como 'destination' ou 'metadata'.
      await apiService.wallet.requestWithdrawal({ amount_cents: cents, metadata: { pixKey } });
      onRequested?.();
    } catch (err) {
      showToast?.(parseErrorMessage(err) || 'Erro ao solicitar saque.', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="modal-content small">
        <h3>Solicitar Saque</h3>
        <form onSubmit={submit}>
          <label>Valor</label>
          <input
            type="number" step="0.01" min="0" value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0,00" required disabled={loading}
          />
          <label>Chave de Destino (Ex: PIX)</label>
          <input
            type="text" value={pixKey}
            onChange={(e) => setPixKey(e.target.value)}
            placeholder="Sua chave de recebimento" required disabled={loading}
          />
          <div className="modal-actions">
            <button type="button" className="secondary-button" onClick={onClose} disabled={loading}>Cancelar</button>
            <button type="submit" className="primary-button" disabled={loading}>
              {loading ? 'Enviando...' : 'Sacar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
WithdrawModal.propTypes = {
  onClose: PropTypes.func.isRequired,
  onRequested: PropTypes.func,
  showToast: PropTypes.func,
};


// =========================
//   Página principal
// =========================
function WalletPage({ currentUser }) {
  const { showToast } = useInteraction() || {};
  const [summary, setSummary] = useState({ available_cents: 0, pending_cents: 0, blocked_cents: 0, currency: 'AOA' });
  const [txs, setTxs] = useState([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState({ summary: true, txs: true });
  const [ui, setUi] = useState({ showAdd: false, showWithdraw: false });

  const refreshSummary = useCallback(async () => {
    setLoading((p) => ({ ...p, summary: true }));
    try {
      // ATUALIZADO: Usa o apiService
      const data = await apiService.wallet.getSummary();
      setSummary({
        available_cents: Number(data?.balance_cents) * 100 || 0, // Ajuste para o serializer
        pending_cents: Number(data?.pending_cents) * 100 || 0,   // Ajuste para o serializer
        blocked_cents: Number(data?.blocked_cents) * 100 || 0,
        currency: data?.currency || 'AOA',
      });
    } catch (err) {
      showToast?.('Erro ao carregar saldo.', 'error');
      console.error(err);
    } finally {
      setLoading((p) => ({ ...p, summary: false }));
    }
  }, [showToast]);

  const loadTxs = useCallback(async (pageToLoad = 1, append = false) => {
      setLoading((p) => ({ ...p, txs: true }));
      try {
        // ATUALIZADO: Usa o apiService
        const data = await apiService.wallet.getTransactions({ page: pageToLoad });
        const results = data?.results || [];
        setTxs((prev) => (append ? [...prev, ...results] : results));
        setPage(pageToLoad);
        setHasMore(!!data?.next);
      } catch (err) {
        showToast?.('Erro ao carregar movimentações.', 'error');
        console.error(err);
      } finally {
        setLoading((p) => ({ ...p, txs: false }));
      }
    }, [showToast]);

  const refreshAll = useCallback(() => {
    refreshSummary();
    loadTxs(1, false);
  }, [refreshSummary, loadTxs]);

  useEffect(() => {
    if (currentUser) {
      refreshAll();
    }
  }, [currentUser, refreshAll]);

  return (
    <div className="main-container-single-column">
      <div className="wallet-page">
        <div className="wallet-header">
          <h2><FontAwesomeIcon icon={faWallet} /> Carteira</h2>
          <div className="wallet-actions">
            <button className="action-button" onClick={() => setUi((p) => ({ ...p, showAdd: true }))}>
              <FontAwesomeIcon icon={faPlusCircle} /> Depositar
            </button>
            <button className="action-button secondary-button" onClick={() => setUi((p) => ({ ...p, showWithdraw: true }))}>
              <FontAwesomeIcon icon={faArrowDown} /> Sacar
            </button>
          </div>
        </div>

        <div className="wallet-balance-card">
          <h3>Saldos</h3>
          {loading.summary ? (
            <LoadingSpinner text="Carregando saldo..." />
          ) : (
            <div className="balance-grid">
              <div className="balance-item">
                <span className="balance-label">Disponível</span>
                <span className="balance-value">{formatCurrency(summary.available_cents, summary.currency)}</span>
              </div>
              <div className="balance-item">
                <span className="balance-label">Pendente</span>
                <span className="balance-value">{formatCurrency(summary.pending_cents, summary.currency)}</span>
              </div>
              <div className="balance-item">
                <span className="balance-label">Bloqueado</span>
                <span className="balance-value">{formatCurrency(summary.blocked_cents, summary.currency)}</span>
              </div>
            </div>
          )}
        </div>

        <div className="wallet-transactions-card">
          <h3>Movimentações</h3>
          {loading.txs && txs.length === 0 ? (
            <LoadingSpinner text="Carregando..." />
          ) : txs.length === 0 ? (
            <EmptyState
              title="Sem movimentações"
              message="Deposite ou receba pagamentos para ver seu extrato."
            />
          ) : (
            <ul className="transaction-list">
              {txs.map((t) => (
                <li key={t.id} className={`transaction-item status-${t.status || 'unknown'}`}>
                  <div className="tx-main">
                    <span className="tx-type">{(t.transaction_type || '').toUpperCase()}</span>
                    {/* ATUALIZADO: Usa a função dinâmica */}
                    <span className="tx-amount">{formatCurrency(t.amount * 100, summary.currency)}</span>
                  </div>
                  <div className="tx-sub">
                    <span className="tx-status">{t.status}</span>
                    <span className="tx-date">
                      {t.created_at ? new Date(t.created_at).toLocaleString('pt-PT') : ''}
                    </span>
                  </div>
                  {t.description && <p className="tx-description">{t.description}</p>}
                </li>
              ))}
            </ul>
          )}
          {hasMore && (
            <button
              className="action-button"
              disabled={loading.txs}
              onClick={() => loadTxs(page + 1, true)}
            >
              {loading.txs ? 'Carregando...' : 'Carregar mais'}
            </button>
          )}
        </div>

        {ui.showAdd && (
          <AddFundsModal
            onClose={() => setUi((p) => ({ ...p, showAdd: false }))}
            onCreated={() => {
              showToast?.('Depósito iniciado! Aguarde a confirmação do pagamento.', 'success');
              setUi((p) => ({ ...p, showAdd: false }));
              setTimeout(refreshAll, 2500);
            }}
            showToast={showToast}
          />
        )}

        {ui.showWithdraw && (
          <WithdrawModal
            onClose={() => setUi((p) => ({ ...p, showWithdraw: false }))}
            onRequested={() => {
              showToast?.('Solicitação de saque criada!', 'success');
              setUi((p) => ({ ...p, showWithdraw: false }));
              refreshAll();
            }}
            showToast={showToast}
          />
        )}
      </div>
    </div>
  );
}

WalletPage.propTypes = { currentUser: PropTypes.object };

export default WalletPage;