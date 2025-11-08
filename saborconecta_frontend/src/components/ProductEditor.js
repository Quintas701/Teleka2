import React, { useMemo, useState } from 'react';
import PropTypes from 'prop-types';
import { apiService } from '../services/api';

const cents = (v) => Math.round(Number(String(v).replace(/[^\d,\.]/g, '').replace(',', '.')) * 100) || 0;

export default function ProductEditor({ vendorId, product, onSaved, onCancel, showToast }) {
  const [form, setForm] = useState({
    name: product?.name || '',
    description: product?.description || '',
    category: product?.category || '',
    price_cents: product?.price_cents ?? 0,
    stock: product?.stock ?? 0,
    image: null
  });
  const [busy, setBusy] = useState(false);

  const isEdit = !!product?.id;
  const priceText = useMemo(
    () => (form.price_cents/100).toLocaleString('pt-BR', { style:'currency', currency:'BRL' }),
    [form.price_cents]
  );

  const onChange = (e) => {
    const { name, value, files } = e.target;
    if (name === 'image') setForm(p => ({ ...p, image: files?.[0] || null }));
    else if (name === 'price_cents') setForm(p => ({ ...p, price_cents: cents(value) }));
    else setForm(p => ({ ...p, [name]: value }));
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('name', form.name);
      fd.append('description', form.description);
      fd.append('category', form.category);
      fd.append('price_cents', form.price_cents);
      fd.append('stock', form.stock);
      if (form.image) fd.append('image', form.image);

      if (isEdit) {
        await apiService.vendors.updateProduct(vendorId, product.id, fd);
        showToast?.('Produto atualizado!', 'success');
      } else {
        await apiService.vendors.createProduct(vendorId, fd);
        showToast?.('Produto criado!', 'success');
      }
      onSaved?.();
    } catch (err) {
      console.error(err);
      showToast?.('Falha ao salvar produto.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card" onSubmit={onSubmit} style={{display:'grid', gap:12}}>
      <div className="grid" style={{gridTemplateColumns:'1fr 1fr', gap:12}}>
        <div>
          <label>Nome</label>
          <input name="name" value={form.name} onChange={onChange} required />
        </div>
        <div>
          <label>Categoria</label>
          <input name="category" value={form.category} onChange={onChange} placeholder="Ex.: Hambúrguer, Vegetais..." />
        </div>
      </div>

      <div>
        <label>Descrição</label>
        <textarea name="description" value={form.description} onChange={onChange} rows={3} />
      </div>

      <div className="grid" style={{gridTemplateColumns:'1fr 1fr 1fr', gap:12}}>
        <div>
          <label>Preço</label>
          <input name="price_cents" onChange={onChange} placeholder="R$ 0,00" />
          <small>{priceText}</small>
        </div>
        <div>
          <label>Estoque</label>
          <input type="number" min="0" name="stock" value={form.stock} onChange={onChange} />
        </div>
        <div>
          <label>Imagem</label>
          <input type="file" name="image" accept="image/*" onChange={onChange} />
        </div>
      </div>

      <div style={{display:'flex', gap:8, justifyContent:'flex-end'}}>
        <button type="button" className="action-button" onClick={onCancel} disabled={busy}>Cancelar</button>
        <button type="submit" className="primary-button" disabled={busy}>
          {isEdit ? 'Salvar' : 'Criar produto'}
        </button>
      </div>
    </form>
  );
}
ProductEditor.propTypes = {
  vendorId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
  product: PropTypes.object,
  onSaved: PropTypes.func,
  onCancel: PropTypes.func,
  showToast: PropTypes.func,
};