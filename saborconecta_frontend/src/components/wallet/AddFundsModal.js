import React, { useState } from 'react';
value={amount}
onChange={(e) => setAmount(e.target.value)}
placeholder="Ex.: 50,00"
required
/>


<label>Método de pagamento</label>
<select value={method} onChange={(e) => setMethod(e.target.value)}>
<option value="pix">PIX</option>
<option value="card">Cartão</option>
</select>


{error && <p className="error-message">{error}</p>}
<button type="submit" className="primary-button" disabled={loading}>
{loading ? 'Gerando...' : `Depositar ${fmtBRL(parseAmountToCents(amount)/100)}`}
</button>
</form>
) : (
<div className="intent-instructions">
<p><strong>Pedido criado!</strong> Siga as instruções abaixo para concluir o pagamento.</p>
{loading && <LoadingSpinner text="Preparando..." />}


{hasQR && (
<div className="pix-box">
{intent.qr_code_url ? (
<img src={intent.qr_code_url} alt="QR Code PIX" className="pix-qr" />
) : (
<pre className="pix-code">{intent.qr_code}</pre>
)}
{intent.pix_copia_cola && (
<button
className="action-button"
onClick={async () => {
try { await navigator.clipboard.writeText(intent.pix_copia_cola); } catch {}
}}
>Copiar código PIX</button>
)}
</div>
)}


{intent.payment_url && (
<p>
<a className="action-button" href={intent.payment_url} target="_blank" rel="noreferrer">
Abrir página de pagamento
</a>
</p>
)}


{intent.client_secret && (
<p><small>client_secret recebido do provedor. O fluxo pode finalizar em tela do provedor.</small></p>
)}


<div className="modal-actions">
<button className="action-button" onClick={onClose}>Fechar</button>
</div>
</div>
)}
</div>
</div>
);
}


AddFundsModal.propTypes = {
onClose: PropTypes.func.isRequired,
onCreated: PropTypes.func,
};