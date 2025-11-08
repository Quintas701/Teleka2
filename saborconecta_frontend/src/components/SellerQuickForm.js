import React, { useState } from 'react';
import PropTypes from 'prop-types';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faPlusCircle, faBroom, faCheckCircle, faInfoCircle } from '@fortawesome/free-solid-svg-icons';
import { apiService } from '../services/api';

// Funções de utilidade que estavam no MarketplacePage
const centsToBRL = (v) => ((v || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

function SellerQuickForm({ isBusiness, vendorId, onCreated, showToast }) {
    const [form, setForm] = useState({
        title: '', description: '', price_cents: '', unit: 'un', stock_qty: 1, category: '', pickup: true, delivery: false,
    });
    const [photo, setPhoto] = useState(null);
    const [saving, setSaving] = useState(false);

    const handleChange = (e) => {
        const { name, value, type, checked } = e.target;
        setForm((p) => ({
            ...p,
            [name]: type === 'checkbox' ? !!checked : value
        }));
    };

    const tryCreateAsBusiness = async (fd) => {
        const candidates = [
            `/marketplace/vendors/${vendorId}/products/`,
            `/vendors/${vendorId}/products/`,
            `/local_vendors/${vendorId}/products/`,
        ];
        let lastErr;
        for (const ep of candidates) {
            try {
                return await apiService.POST(ep, fd, true);
            } catch (e) {
                lastErr = e;
                if (e?.status && ![404, 405].includes(e.status)) throw e;
            }
        }
        throw lastErr;
    };

    const tryCreateAsUser = async (fd) => {
        const candidates = [
            `/marketplace/user-products/`,
            `/user-products/`,
        ];
        let lastErr;
        for (const ep of candidates) {
            try {
                return await apiService.POST(ep, fd, true);
            } catch (e) {
                lastErr = e;
                if (e?.status && ![404, 405].includes(e.status)) throw e;
            }
        }
        throw lastErr;
    };

    const submit = async (e) => {
        e.preventDefault();
        if (!form.title.trim() || !String(form.price_cents).trim()) {
            showToast?.('Informe pelo menos título e preço.', 'warning');
            return;
        }
        const price = Number(String(form.price_cents).replace(/\D/g, ''));
        if (!Number.isFinite(price) || price <= 0) {
            showToast?.('Preço inválido.', 'warning');
            return;
        }

        const fd = new FormData();
        fd.append('title', form.title);
        fd.append('description', form.description);
        fd.append('price_cents', price);
        fd.append('unit', form.unit || 'un');
        fd.append('stock_qty', Number(form.stock_qty) || 1);
        if (form.category) fd.append('category', form.category);
        fd.append('pickup_available', form.pickup ? 1 : 0);
        fd.append('delivery_available', form.delivery ? 1 : 0);
        if (photo) fd.append('image', photo);

        setSaving(true);
        try {
            const created = isBusiness ? await tryCreateAsBusiness(fd) : await tryCreateAsUser(fd);
            showToast?.('Produto enviado para revisão/publicação.', 'success');
            setForm({ title: '', description: '', price_cents: '', unit: 'un', stock_qty: 1, category: '', pickup: true, delivery: false });
            setPhoto(null);
            onCreated?.(created);
        } catch (e) {
            console.error(e);
            showToast?.(e?.data?.detail || 'Não foi possível criar o produto.', 'error');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="card">
            <h3 style={{ marginTop: 0 }}>
                <FontAwesomeIcon icon={faPlusCircle} /> {isBusiness ? 'Cadastrar produto (empresa)' : 'Vender um produto'}
            </h3>
            <form onSubmit={submit} className="form-grid">
                {/* ... (O JSX do formulário que estava dentro de MarketplacePage.js vai aqui) ... */}
            </form>
        </div>
    );
}

SellerQuickForm.propTypes = {
    isBusiness: PropTypes.bool,
    vendorId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    onCreated: PropTypes.func,
    showToast: PropTypes.func,
};

export default SellerQuickForm;