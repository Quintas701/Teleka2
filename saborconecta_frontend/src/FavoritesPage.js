// saborconecta_project/saborconecta_frontend/src/FavoritesPage.js

import React, { useEffect, useState, useCallback, forwardRef, useImperativeHandle } from 'react';
import PropTypes from 'prop-types';
import FeedItem from './FeedItem';
import { apiService } from './services/api';
import LoadingSpinner from './components/LoadingSpinner';
import ErrorMessage from './components/ErrorMessage';
import EmptyState from './components/EmptyState';
import { useNavigate } from 'react-router-dom';
import { parseErrorMessage } from './utils/errorParser';
import { useInteraction } from './context/InteractionContext'; // CORRIGIDO

const FavoritesPage = forwardRef(({ currentUser }, ref) => {
    const {
        onLike, onFavorite, onShowComments, onNavigateToProfile,
        onFollowToggle, onShowPostDetail, onReact, onHashtagClick, showToast, onNavigateToEstablishment
    } = useInteraction();

    const [favoriteItems, setFavoriteItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const navigate = useNavigate();


  useImperativeHandle(ref, () => ({
    fetchFavorites: fetchFavorites
  }));

  const fetchFavorites = useCallback(async () => {
    if (!currentUser?.token) {
      setLoading(false);
      showToast("Sua sessão expirou ou você não está logado.", "info");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      // CORRIGIDO: Usar apiService.favorites.fetchList
      const data = await apiService.favorites.fetchList();
      console.log("DEBUG FavoritesPage: Raw API response for favorites:", data);

      const items = data.results || [];

      const processedItems = items.map(fav => {
          if (fav.content_object && fav.object_id && fav.content_type_model) {
                const itemData = { ...fav.content_object, id: fav.object_id, type: fav.content_type_model,

                  has_current_user_liked: fav.has_current_user_liked,
                  has_current_user_favorited: fav.has_current_user_favorited,
                  adoros_count: fav.adoros_count,
                  comentarios_count: fav.comentarios_count,
                  reacoes_culinarias_counts: fav.reacoes_culinarias_counts,
                  has_current_user_reacted: fav.has_current_user_reacted,
              };

              return itemData;
          }
          return null;
      }).filter(Boolean);

      console.log("DEBUG FavoritesPage: Processed favorite items for FeedItem:", processedItems);
      setFavoriteItems(processedItems);
    } catch (err) {
      console.error("Erro ao carregar favoritos:", err);
      const errorMessage = parseErrorMessage(err);
      setError(errorMessage);
      showToast(`Não foi possível carregar favoritos: ${errorMessage}`, "error");
    } finally {
      setLoading(false);
    }
  }, [currentUser, showToast]);

  useEffect(() => {
    fetchFavorites();
  }, [fetchFavorites]);

  const handleToggleFavoriteInPage = useCallback(async (itemId, itemType, hasFavorited) => {
    await onFavorite(itemId, itemType, hasFavorited);
    fetchFavorites();
  }, [onFavorite, fetchFavorites]);


  return (
    <div className="main-container-single-column">
      <div className="profile-card">
        <h2>Meus Favoritos</h2>
        {loading ? (
          <LoadingSpinner text="A carregar favoritos..." />
        ) : error ? (
          <ErrorMessage
            title="Erro ao carregar favoritos"
            message={error}
            onRetry={fetchFavorites}
          />
        ) : favoriteItems.length === 0 && !loading && !error ? (
          <EmptyState
            title="Nenhum item favorito"
            message="Você ainda não favoritou nenhum item. Favorite receitas, publicações ou estabelecimentos para vê-los aqui!"
            icon="heart"
          />
        ) : (
          <div className="feed-list">
            {favoriteItems.map(item => (
              <FeedItem
                key={`${item.type}-${item.id}`}
                item={item}
                currentUser={currentUser}
                onLike={onLike}
                onFavorite={handleToggleFavoriteInPage}
                onShowComments={onShowComments}
                onNavigateToProfile={onNavigateToProfile}
                onFollowToggle={onFollowToggle}
                onNavigateToEstablishment={onNavigateToEstablishment}
                onShowPostDetail={onShowPostDetail}
                onReact={onReact}
                onHashtagClick={onHashtagClick}
                onEdit={null}
                onDelete={null}
                showToast={showToast}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
});

FavoritesPage.propTypes = {
  currentUser: PropTypes.object,
};


export default FavoritesPage;