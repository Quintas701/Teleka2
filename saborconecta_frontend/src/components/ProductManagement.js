// src/components/ProductManagement.js

import React, { useState, useCallback } from 'react';
import PropTypes from 'prop-types';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faPlusCircle, faBoxOpen, faEdit, faTrashAlt } from '@fortawesome/free-solid-svg-icons';

import LoadingSpinner from './LoadingSpinner';
import EmptyState from './EmptyState';
import ErrorMessage from './ErrorMessage';
import ProductCard from './ProductCard';
import ProductEditor from './ProductEditor';
import { apiService } from '../services/api';

export default function ProductManagement({
  currentUser,
  isBusiness,
  vendorId,
  myProducts,
  loadingMyProducts,
  fetchMyProducts,
  showToast,
  onNavigateToVendor,
}) {
  const [editingProduct, setEditingProduct] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const handleDelete = useCallback(async (productId) => {
    if (!window.confirm("Tem certeza que deseja apagar este produto?")) {
      return;
    }
    setIsDeleting(true);
    try {
      await apiService.vendors.deleteProduct(vendorId, productId);
      showToast('Produto removido!', 'success');
      fetchMyProducts();
    } catch (e) {
      console.error(e);
      showToast('Falha ao remover produto.', 'error');
    } finally {
      setIsDeleting(false);
    }
  }, [vendorId, fetchMyProducts, showToast]);

  const handleEditorClose = useCallback(() => {
    setEditingProduct(null);
    fetchMyProducts();
  }, [fetchMyProducts]);

  if (!isBusiness || !vendorId) {
    return <EmptyState title="Vincule um estabelecimento" message="Você precisa ser um vendedor para gerenciar produtos." />;
  }

  if (editingProduct) {
    return (
      <ProductEditor
        vendorId={vendorId}
        product={editingProduct}
        onSaved={handleEditorClose}
        onCancel={() => setEditingProduct(null)}
        showToast={showToast}
      />
    );
  }

  return (
    <div className="card product-management-container">
      <div className="product-management-header">
        <h3><FontAwesomeIcon icon={faBoxOpen} /> Meus Produtos</h3>
        <button onClick={() => setEditingProduct({})} className="action-button primary-button">
          <FontAwesomeIcon icon={faPlusCircle} /> Adicionar Produto
        </button>
      </div>

      {loadingMyProducts ? (
        <LoadingSpinner text="A carregar produtos..." />
      ) : myProducts.length === 0 ? (
        <EmptyState title="Nenhum produto cadastrado" message="Comece a adicionar os seus produtos para aparecerem no marketplace." />
      ) : (
        <div className="product-list-grid">
          {myProducts.map(p => (
            <div key={p.id} className="product-management-item">
              <ProductCard
                product={p}
                vendor={currentUser.establishment_info}
                onAddToCart={() => {}}
                onProductClick={() => {}}
                onNavigateToVendor={() => onNavigateToVendor(vendorId)}
              />
              <div className="product-management-actions">
                <button onClick={() => setEditingProduct(p)} className="action-button edit-button" disabled={isDeleting}>
                  <FontAwesomeIcon icon={faEdit} /> Editar
                </button>
                <button onClick={() => handleDelete(p.id)} className="action-button delete-button" disabled={isDeleting}>
                  <FontAwesomeIcon icon={faTrashAlt} /> {isDeleting ? 'Removendo...' : 'Apagar'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

ProductManagement.propTypes = {
  currentUser: PropTypes.object,
  isBusiness: PropTypes.bool.isRequired,
  vendorId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  myProducts: PropTypes.array.isRequired,
  loadingMyProducts: PropTypes.bool.isRequired,
  fetchMyProducts: PropTypes.func.isRequired,
  showToast: PropTypes.func.isRequired,
  onNavigateToVendor: PropTypes.func.isRequired,
};