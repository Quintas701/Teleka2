// src/components/ProductCard.js

import React, { useMemo } from 'react';
import PropTypes from 'prop-types';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faStar, faTag, faCartPlus } from '@fortawesome/free-solid-svg-icons';

/**
 * ATUALIZADO: Função de formatação de moeda dinâmica.
 * @param {number} cents - O valor em centavos.
 * @param {string} currency - O código da moeda (ex: 'AOA', 'BRL', 'USD').
 * @returns {string} - O valor formatado.
 */
function formatCurrency(cents, currency = 'AOA') {
  const value = Number.isFinite(cents) ? cents / 100 : 0;
  return new Intl.NumberFormat('pt-AO', {
    style: 'currency',
    currency: currency,
  }).format(value);
}

/**
 * NOVO: Normalizador de dados do produto.
 * Centraliza a lógica de fallback e prepara um objeto limpo para o componente.
 */
const normalizeProductData = (product) => {
  if (!product) return {};
  
  const priceCents = product.price_cents ?? (product.price ? Math.round(product.price * 100) : 0);
  const salePriceCents = product.sale_price_cents ?? (product.sale_price ? Math.round(product.sale_price * 100) : null);

  return {
    id: product.id,
    displayName: product.name || product.title || 'Produto Sem Nome',
    imageUrl: product.image_url || product.imageUrl || (Array.isArray(product.photos) && product.photos[0]?.url) || `https://placehold.co/320x220/cccccc/FFFFFF?text=${(product.name || 'P').charAt(0)}`,
    priceCents: priceCents,
    salePriceCents: salePriceCents,
    discountPercent: salePriceCents ? Math.round((1 - salePriceCents / priceCents) * 100) : 0,
    currency: product.currency || 'AOA',
    rating: product.average_rating ?? product.rating ?? null, // Usa average_rating do produto
    reviewCount: product.total_reviews ?? product.review_count ?? 0,
    vendor: product.vendor_info || product.vendor || null, // Espera que o vendedor venha aninhado
    vendorBadges: product.vendor_info?.badges || [], // Novo: badges do vendedor
  };
};


export default function ProductCard({ product, onAddToCart, onProductClick, onNavigateToVendor }) {
  
  // Usa o normalizador para obter dados limpos e consistentes
  const productData = useMemo(() => normalizeProductData(product), [product]);

  const {
    id, displayName, imageUrl, priceCents, salePriceCents,
    discountPercent, currency, rating, reviewCount, vendor, vendorBadges
  } = productData;

  const hasDiscount = salePriceCents && salePriceCents < priceCents;

  return (
    <div className="product-card-feed">
      {/* NOVO: Header do Vendedor */}
      {vendor && (
        <div className="product-vendor-header" onClick={() => onNavigateToVendor(vendor.id)}>
          <img src={vendor.logo_url || `https://placehold.co/32x32/cccccc/FFFFFF?text=${vendor.name.charAt(0)}`} alt={vendor.name} className="vendor-avatar-small" />
          <div className="vendor-info-with-badges">
              <span className="vendor-name">{vendor.name}</span>
              <div className="vendor-badges">
                  {vendorBadges.map(badge => (
                      <span key={badge} className="badge badge-outline">{badge}</span>
                  ))}
              </div>
          </div>
        </div>
      )}

      <div className="product-thumb" onClick={() => onProductClick(id)}>
        <img src={imageUrl} alt={displayName} onError={(e) => { e.currentTarget.src = 'https://placehold.co/320x220/cccccc/FFFFFF?text=Erro'; }} />
        {hasDiscount && (
          <div className="product-badges">
            <span className="badge badge-discount">
              <FontAwesomeIcon icon={faTag} /> {discountPercent}% OFF
            </span>
          </div>
        )}
      </div>

      <div className="product-body" onClick={() => onProductClick(id)}>
        <h4 className="product-title">{displayName}</h4>
        
        {rating && (
          <div className="product-rating">
            <FontAwesomeIcon icon={faStar} />
            <strong>{rating.toFixed(1)}</strong>
            <span>({reviewCount} avaliações)</span>
          </div>
        )}

        <div className="product-price">
          <span className="price-now">{formatCurrency(salePriceCents || priceCents, currency)}</span>
          {hasDiscount && <span className="price-old">{formatCurrency(priceCents, currency)}</span>}
        </div>
      </div>

      {/* NOVO: Botão de ação explícito */}
      <div className="product-footer-actions">
        <button className="add-to-cart-button" onClick={() => onAddToCart(productData)}>
          <FontAwesomeIcon icon={faCartPlus} /> Adicionar
        </button>
      </div>
    </div>
  );
}

ProductCard.propTypes = {
  product: PropTypes.object.isRequired,
  onAddToCart: PropTypes.func.isRequired,
  onProductClick: PropTypes.func.isRequired,
  onNavigateToVendor: PropTypes.func.isRequired,
};