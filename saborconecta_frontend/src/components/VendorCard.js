// VendorCard.js
import React from 'react';
import PropTypes from 'prop-types';
// ajuste o caminho conforme sua estrutura: './components/ProductCard' ou './ProductCard'
import ProductCard from './ProductCard';

function VendorBadges({ vendor }) {
  const pickup =
    vendor?.pickup_available ??
    vendor?.supports_pickup ??
    vendor?.pickup ??
    false;

  const deliveryRadiusKm =
    (typeof vendor?.delivery_radius_km === 'number' ? vendor.delivery_radius_km : undefined) ??
    (typeof vendor?.delivery_radius === 'number' ? vendor.delivery_radius : undefined);

  if (!pickup && !(typeof deliveryRadiusKm === 'number' && deliveryRadiusKm > 0)) return null;

  return (
    <div className="vendor-badges">
      {pickup && <span className="badge badge-outline">🏪 Retirada no local</span>}
      {typeof deliveryRadiusKm === 'number' && deliveryRadiusKm > 0 && (
        <span className="badge badge-outline">🚚 Entrega até {deliveryRadiusKm} km</span>
      )}
    </div>
  );
}

VendorBadges.propTypes = { vendor: PropTypes.object };

export default function VendorCard({ vendor, onOpen }) {
  const name = vendor?.name || vendor?.title || 'Vendedor';
  const logo =
    vendor?.logo_url ||
    vendor?.logoUrl ||
    'https://placehold.co/96x96/cccccc/FFFFFF?text=Logo';

  // produtos em destaque no card do vendedor (se seu backend mandar)
  const topProducts =
    vendor?.top_products ||
    vendor?.featured_products ||
    (Array.isArray(vendor?.products) ? vendor.products.slice(0, 3) : []);

  return (
    <div className="vendor-card" onClick={() => onOpen?.(vendor)} role="button" tabIndex={0}
         onKeyDown={(e) => e.key === 'Enter' && onOpen?.(vendor)}>
      <div className="vendor-card-header">
        <img
          className="vendor-avatar"
          src={logo}
          alt={name}
          onError={(e) => { e.currentTarget.src = 'https://placehold.co/96x96/cccccc/FFFFFF?text=Logo'; }}
        />
        <div className="vendor-title">
          <h4>{name}</h4>
          <VendorBadges vendor={vendor} />
        </div>
      </div>

      {vendor?.description && (
        <p className="vendor-description">
          {String(vendor.description).slice(0, 140)}
          {String(vendor.description).length > 140 ? '…' : ''}
        </p>
      )}

      {/* mini grade de produtos do vendedor (quando existir) */}
      {Array.isArray(topProducts) && topProducts.length > 0 && (
        <div className="vendor-products-mini-grid">
          {topProducts.map((p) => (
            <ProductCard key={p.id} product={p} vendor={vendor} />
          ))}
        </div>
      )}
    </div>
  );
}

VendorCard.propTypes = {
  vendor: PropTypes.object.isRequired,
  onOpen: PropTypes.func,
};
