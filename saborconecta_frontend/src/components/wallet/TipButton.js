import React from 'react';
import PropTypes from 'prop-types';
import { apiService } from '../../services/api';
import { useInteraction } from '../../context/InteractionContext';


const genKey = () => (crypto?.randomUUID?.() || `${Date.now()}_${Math.random().toString(36).slice(2)}`);


export default function TipButton({ toUserId, defaultAmountCents = 500, className = 'action-button', label = 'Dar gorjeta', onSuccess }) {
const { showToast } = useInteraction();


const handleClick = async () => {
try {
let val = window.prompt('Valor da gorjeta em reais (ex.: 5,00):', (defaultAmountCents/100).toFixed(2).replace('.', ','));
if (val == null) return; // cancelado
const cents = (() => {
const norm = String(val).replace(/\./g, '').replace(',', '.').replace(/[^0-9.]/g, '');
const n = Math.round((Number(norm) || 0) * 100);
return n;
})();
if (!cents || cents < 100) return showToast('Valor mínimo é R$ 1,00', 'info');
await apiService.wallet.transfer({ to_user_id: toUserId, amount_cents: cents, idempotencyKey: genKey() });
showToast('Gorjeta enviada! Obrigado pelo apoio 💚', 'success');
onSuccess && onSuccess();
} catch (e) {
showToast(`Não foi possível enviar a gorjeta: ${e?.message || 'erro'}`, 'error');
}
};


return (
<button className={className} onClick={handleClick}>{label}</button>
);
}


TipButton.propTypes = {
toUserId: PropTypes.oneOfType([PropTypes.number, PropTypes.string]).isRequired,
defaultAmountCents: PropTypes.number,
className: PropTypes.string,
label: PropTypes.string,
onSuccess: PropTypes.func,
};