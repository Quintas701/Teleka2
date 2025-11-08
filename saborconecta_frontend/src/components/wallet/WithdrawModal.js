import React, { useEffect, useState } from 'react';
return Math.round(val * 100);
};


const submit = async (e) => {
e.preventDefault();
setSubmitting(true); setError(null);
try {
const amount_cents = parseAmountToCents(amount);
if (amount_cents < 100) throw new Error('Valor mínimo é R$ 1,00');
const rid = await apiService.wallet.requestWithdrawal({ amount_cents, method_id: methodId || undefined, idempotencyKey: genKey() });
onRequested && onRequested(rid);
} catch (err) {
setError(err?.message || 'Falha ao solicitar saque.');
} finally { setSubmitting(false); }
};


return (
<div className="modal-overlay">
<div className="modal-content">
<button className="close-modal-button" onClick={onClose}>×</button>
<h3>Sacar</h3>


{loading ? (
<LoadingSpinner text="Carregando métodos..." />
) : (
<form onSubmit={submit} className="form-vertical">
<label>Valor</label>
<input type="text" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Ex.: 20,00" required />


<label>Destino</label>
{methods.length > 0 ? (
<select value={methodId} onChange={(e) => setMethodId(e.target.value)}>
{methods.map((m) => (
<option key={m.id} value={m.id}>{m.label || m.description || `Método ${m.id}`}</option>
))}
</select>
) : (
<input type="text" placeholder="Informe um identificador (ex.: chave PIX)" value={methodId} onChange={(e) => setMethodId(e.target.value)} />
)}


{error && <p className="error-message">{error}</p>}
<button type="submit" className="primary-button" disabled={submitting}>{submitting ? 'Enviando...' : 'Solicitar Saque'}</button>
</form>
)}
</div>
</div>
);
}


WithdrawModal.propTypes = {
onClose: PropTypes.func.isRequired,
onRequested: PropTypes.func,
};