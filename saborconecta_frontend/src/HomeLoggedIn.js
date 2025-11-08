// src/HomeLoggedIn.js

import React, { useState, useEffect, useCallback, forwardRef, useImperativeHandle } from 'react';
import { apiService } from './services/api';
import FeedItem from './FeedItem';
import PublicacaoForm from './PublicacaoForm';
import ReceitaForm from './ReceitaForm';
import PublicationOptions from './PublicationOptions';
import LoadingSpinner from './components/LoadingSpinner';
import ErrorMessage from './components/ErrorMessage';
import EmptyState from './components/EmptyState';
import ContestCard from './components/ContestCard';
import PropTypes from 'prop-types';
import { parseErrorMessage } from './utils/errorParser';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faStar, faFeatherAlt, faUserFriends, faGlobe, faFilter, faTrophy,
  faPlus, faMapMarkerAlt, faChevronDown, faChevronUp
} from '@fortawesome/free-solid-svg-icons';
import { useInteraction } from './context/InteractionContext';

import ProductCard from './components/ProductCard';
import { useCart } from './context/CartContext';
import { haversineKm, getVendorCoords, formatKm } from './utils/marketplaceUtils';

const cuisineOptions = ["Angolana", "Portuguesa", "Italiana", "Asiática", "Brasileira", "Mediterrânea", "Mexicana", "Indiana", "Francesa"];
const dietaryRestrictionOptions = ["Sem Glúten", "Sem Lactose", "Sem Açúcar", "Low Carb", "Keto", "Sem Nozes"];

const HomeLoggedIn = forwardRef(({ currentUser }, ref) => {
  const { onNavigateToContest, onNavigateToEstablishment, onNavigateToProfile, onShowPostDetail, showToast } = useInteraction();
  
  const { addToCart } = useCart();

  const [nearbyEstablishments, setNearbyEstablishments] = useState([]);
  const [loadingNearby, setLoadingNearby] = useState(true);

  const [feedItems, setFeedItems] = useState([]);
  const [loadingFeed, setLoadingFeed] = useState(true);
  const [feedError, setFeedError] = useState(null);
  const [showPostForm, setShowPostForm] = useState(false);
  const [editingPost, setEditingPost] = useState(null);
  const [selectedPostType, setSelectedPostType] = useState(null);
  const [feedFilter, setFeedFilter] = useState('all');

  const [featuredContests, setFeaturedContests] = useState([]);
  const [loadingContests, setLoadingContests] = useState(true);
  const [contestsError, setContestsError] = useState(null);

  const [selectedCuisines, setSelectedCuisines] = useState([]);
  const [selectedRestrictions, setSelectedRestrictions] = useState([]);

  // NOVO: Estado para o dropdown de filtros
  const [showFiltersDropdown, setShowFiltersDropdown] = useState(false);

  useImperativeHandle(ref, () => ({
    refreshFeed: () => fetchFeed(feedFilter),
    openCreatePostForm: (type) => {
      setShowPostForm(true);
      setSelectedPostType(type);
      setEditingPost(null);
    },
    handleEdit: (itemToEdit) => {
      setSelectedPostType(itemToEdit.type);
      setEditingPost(itemToEdit);
      setShowPostForm(true);
    },
  }));

  const fetchNearbyEstablishments = useCallback(async () => {
    if (!currentUser?.perfil?.current_location) {
        setLoadingNearby(false);
        setNearbyEstablishments([]);
        return;
    }

    setLoadingNearby(true);
    try {
      const data = await apiService.establishments.fetchNearby();
      const userCoords = getVendorCoords({ location: currentUser.perfil.current_location });
      const establishmentsWithDistance = (data || []).map(est => ({
        ...est,
        distance_km: haversineKm(userCoords, getVendorCoords(est)),
      }));
      establishmentsWithDistance.sort((a, b) => a.distance_km - b.distance_km);
      setNearbyEstablishments(establishmentsWithDistance);
    } catch (err) {
      console.error("Erro ao carregar estabelecimentos próximos:", err);
    } finally {
      setLoadingNearby(false);
    }
  }, [currentUser]);

  const fetchFeed = useCallback(async (filterType = 'all') => {
    setLoadingFeed(true);
    setFeedError(null);
    try {
      let queryParams = `filter=${filterType}`;
      if (selectedCuisines.length > 0) {
        queryParams += `&culinarias=${selectedCuisines.join(',')}`;
      }
      if (selectedRestrictions.length > 0) {
        queryParams += `&restricoes=${selectedRestrictions.join(',')}`;
      }

      const [publicacoesData, receitasData, vendorsData] = await Promise.all([
        apiService.publicacoes.fetchList(queryParams),
        apiService.receitas.fetchList(queryParams),
        apiService.marketplace.fetchVendors()
      ]);

      const mappedPublicacoes = (publicacoesData.results || []).map(item => ({
        ...item, type: 'publicacao', date_sort: new Date(item.data_publicacao)
      }));
      const mappedReceitas = (receitasData.results || []).map(item => ({
        ...item, type: 'receita', date_sort: new Date(item.data_criacao)
      }));
      
      const mappedProducts = [];
      const vendors = vendorsData.results || [];
      vendors.forEach(vendor => {
        (vendor.products || []).forEach(product => {
          mappedProducts.push({
            ...product,
            type: 'product',
            vendor_info: vendor,
            date_sort: new Date(product.created_at || Date.now()),
            unique_id: `product-${product.id}`
          });
        });
      });
      
      const normalizeGrupo = (i) => ({ ...i, grupo: i.grupo || i.grupo_info || null });

      const combinedFeed = [...mappedPublicacoes, ...mappedReceitas, ...mappedProducts]
        .map(normalizeGrupo)
        .sort((a, b) => b.date_sort.getTime() - a.date_sort.getTime());

      setFeedItems(combinedFeed);
    } catch (err) {
      console.error("Erro ao carregar feed:", err);
      setFeedError("Não foi possível carregar o feed. Por favor, tente novamente.");
      showToast("Não foi possível carregar o feed.", "error");
    } finally {
      setLoadingFeed(false);
    }
  }, [showToast, selectedCuisines, selectedRestrictions]);

  const fetchFeaturedContests = useCallback(async () => {
    setLoadingContests(true);
    setContestsError(null);
    try {
      const activeContests = await apiService.contests.fetchList('status=active');
      const upcomingContests = await apiService.contests.fetchList('status=upcoming');
      const combined = [...(activeContests.results || []), ...(upcomingContests.results || [])];
      combined.sort((a, b) => new Date(a.start_date) - new Date(b.start_date));
      setFeaturedContests(combined);
    } catch (err) {
      console.error("Erro ao carregar concursos em destaque:", err);
      setContestsError("Não foi possível carregar os concursos em destaque.");
      showToast("Não foi possível carregar os concursos em destaque.", "error");
    } finally {
      setLoadingContests(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (currentUser) {
      fetchNearbyEstablishments();
      fetchFeaturedContests();
    }
  }, [currentUser, fetchNearbyEstablishments, fetchFeaturedContests]);

  useEffect(() => {
    if (currentUser) {
      fetchFeed(feedFilter);
    }
  }, [currentUser, fetchFeed, feedFilter, selectedCuisines, selectedRestrictions]);

  const handlePostSubmit = useCallback(async (postData) => {
    if (!currentUser?.token) {
      showToast("Você precisa estar logado para criar uma publicação.", "error");
      return;
    }
    try {
      if (selectedPostType === 'publicacao') {
        await apiService.publicacoes.create(postData);
        showToast("Publicação criada com sucesso!", "success");
      } else if (selectedPostType === 'receita') {
        await apiService.receitas.create(postData);
        showToast("Receita criada com sucesso!", "success");
      }
      setShowPostForm(false);
      setEditingPost(null);
      setSelectedPostType(null);
      fetchFeed(feedFilter);
    } catch (err) {
      const errorMessage = parseErrorMessage(err);
      showToast(`Erro ao criar post: ${errorMessage}`, "error");
      console.error("Erro ao criar post:", err);
    }
  }, [currentUser, selectedPostType, fetchFeed, feedFilter, showToast]);

  const handlePostEdit = useCallback(async (postId, postType, postData) => {
    if (!currentUser?.token || !postId) {
      showToast("Você precisa estar logado para editar uma publicação.", "error");
      return;
    }
    try {
      if (postType === 'publicacao') {
        await apiService.publicacoes.update(postId, postData);
        showToast("Publicação atualizada com sucesso!", "success");
      } else if (postType === 'receita') {
        await apiService.receitas.update(postId, postData);
        showToast("Receita atualizada com sucesso!", "success");
      }
      setShowPostForm(false);
      setEditingPost(null);
      setSelectedPostType(null);
      fetchFeed(feedFilter);
    } catch (err) {
      const errorMessage = parseErrorMessage(err);
      showToast(`Erro ao editar post: ${errorMessage}`, "error");
      console.error("Erro ao editar post:", err);
    }
  }, [currentUser, fetchFeed, feedFilter, showToast]);

  const handleDelete = useCallback(async (postId, postType) => {
    if (!currentUser?.token || !postId) {
      showToast("Você precisa estar logado para excluir uma publicação.", "error");
      return;
    }
    if (window.confirm("Tem certeza que deseja excluir esta publicação?")) {
      try {
        if (postType === 'publicacao') {
          await apiService.publicacoes.delete(postId);
          showToast("Publicação excluída com sucesso!", "success");
        } else if (postType === 'receita') {
          await apiService.receitas.delete(postId);
          showToast("Receita excluída com sucesso!", "success");
        }
        fetchFeed(feedFilter);
      } catch (err) {
        const errorMessage = parseErrorMessage(err);
        showToast(`Erro ao excluir post: ${errorMessage}`, "error");
        console.error("Erro ao excluir post:", err);
      }
    }
  }, [currentUser, fetchFeed, feedFilter, showToast]);

  const handleModerateGroupContent = useCallback(async (groupId, contentType, contentId, action, reason) => {
    // Lógica de moderação — placeholder
  }, []);

  const renderPostForm = useCallback(() => {
    if (selectedPostType === 'publicacao') {
      return (
        <PublicacaoForm
          onSave={editingPost ? (data) => handlePostEdit(editingPost.id, 'publicacao', data) : handlePostSubmit}
          currentUser={currentUser}
          editingPublicacao={editingPost?.type === 'publicacao' ? editingPost : null}
          onCancel={() => setShowPostForm(false)}
          showToast={showToast}
        />
      );
    } else if (selectedPostType === 'receita') {
      return (
        <ReceitaForm
          onSave={editingPost ? (data) => handlePostEdit(editingPost.id, 'receita', data) : handlePostSubmit}
          currentUser={currentUser}
          editingReceita={editingPost?.type === 'receita' ? editingPost : null}
          onCancelEdit={() => setShowPostForm(false)}
          showToast={showToast}
        />
      );
    }
    return (
      <PublicationOptions
        onSelectPublicacao={() => setSelectedPostType('publicacao')}
        onSelectReceita={() => setSelectedPostType('receita')}
        onCancel={() => setShowPostForm(false)}
        showToast={showToast}
      />
    );
  }, [selectedPostType, editingPost, currentUser, handlePostEdit, handlePostSubmit, showToast]);

  const handleCuisineToggle = (cuisine) => {
    setSelectedCuisines(prev => prev.includes(cuisine) ? prev.filter(c => c !== cuisine) : [...prev, cuisine]);
  };
  const handleRestrictionToggle = (restriction) => {
    setSelectedRestrictions(prev => prev.includes(restriction) ? prev.filter(r => r !== restriction) : [...prev, restriction]);
  };

  const handleAddToCart = useCallback((productData) => {
    addToCart(productData);
    showToast(`"${productData.displayName}" adicionado ao carrinho!`, 'success');
  }, [addToCart, showToast]);
  
  return (
    <div className="main-container">
      {/*
        ATUALIZADO: A barra lateral de filtros foi movida para o dropdown
        Esta seção foi substituída pela nova lógica do dropdown abaixo
      */}
      <div className="main-content-middle">
        <div className="create-post-container">
          <button className="create-post-button" onClick={() => setShowPostForm(true)}>
            <FontAwesomeIcon icon={faPlus} /> Criar Novo Post
          </button>
        </div>

        {showPostForm && renderPostForm()}

        <div className="contests-section">
          <h3>Concursos em Destaque <FontAwesomeIcon icon={faTrophy} /></h3>
          {loadingContests ? (
            <LoadingSpinner text="Carregando concursos..." />
          ) : contestsError ? (
            <ErrorMessage title="Erro ao Carregar Concursos" message={contestsError} onRetry={fetchFeaturedContests} />
          ) : featuredContests.length === 0 ? (
            <EmptyState
              icon={faTrophy}
              title="Nenhum Concurso Encontrado"
              message="Não há concursos ativos ou futuros no momento."
              actionText={currentUser.is_superuser || currentUser.group_memberships?.some(m => m.role === 'creator' || m.role === 'admin') ? "Criar Novo Concurso" : null}
              onAction={currentUser.is_superuser || currentUser.group_memberships?.some(m => m.role === 'creator' || m.role === 'admin') ? () => onNavigateToContest('create') : null}
            />
          ) : (
            <div className="featured-contests-list">
              {featuredContests.map(contest => (
                <ContestCard
                  key={contest.id}
                  contest={contest}
                  onNavigateToContest={onNavigateToContest}
                />
              ))}
            </div>
          )}
        </div>

        {(!loadingNearby && nearbyEstablishments.length > 0) && (
          <div className="nearby-section">
            <h3>Estabelecimentos Perto de Si</h3>
            <div className="nearby-list-horizontal">
              {nearbyEstablishments.map(est => (
                <div key={est.id} className="nearby-card" onClick={() => onNavigateToEstablishment(est.id)}>
                  <img
                    src={est.profile_picture_url || 'https://placehold.co/150x150/cccccc/FFFFFF?text=Logo'}
                    alt={est.name}
                    className="nearby-card-image"
                  />
                  <div className="nearby-card-info">
                    <h4>{est.name}</h4>
                    {est.distance_km !== undefined && (
                        <p><FontAwesomeIcon icon={faMapMarkerAlt} /> {formatKm(est.distance_km)} de si</p>
                    )}
                    {est.average_rating > 0 && (
                      <span className="rating-display">
                        <FontAwesomeIcon icon={faStar} /> {est.average_rating.toFixed(1)}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        
        {/* NOVO: Botoes de filtro com dropdown */}
        <div className="feed-filter-buttons-container">
          <div className="feed-filter-buttons">
            <button
              onClick={() => { setFeedFilter('all'); setShowFiltersDropdown(false); }}
              className={feedFilter === 'all' ? 'active' : ''}
            >
              <FontAwesomeIcon icon={faGlobe} /> Tudo
            </button>
            <button
              onClick={() => { setFeedFilter('following'); setShowFiltersDropdown(false); }}
              className={feedFilter === 'following' ? 'active' : ''}
            >
              <FontAwesomeIcon icon={faUserFriends} /> Seguindo
            </button>
            <button
              onClick={() => { setFeedFilter('personal_feed'); setShowFiltersDropdown(false); }}
              className={feedFilter === 'personal_feed' ? 'active' : ''}
            >
              <FontAwesomeIcon icon={faFeatherAlt} /> Para você
            </button>
            
            <div className="filters-dropdown-wrapper">
              <button
                onClick={() => setShowFiltersDropdown(prev => !prev)}
                className={`dropdown-toggle-button ${showFiltersDropdown ? 'active' : ''}`}
              >
                <FontAwesomeIcon icon={faFilter} /> Filtros {showFiltersDropdown ? <FontAwesomeIcon icon={faChevronUp} /> : <FontAwesomeIcon icon={faChevronDown} />}
              </button>
              
              {showFiltersDropdown && (
                <div className="filters-dropdown">
                  <div className="filter-group">
                    <h4>Culinárias Preferidas</h4>
                    {cuisineOptions.map(cuisine => (
                      <label key={cuisine} className="checkbox-filter-label">
                        <input
                          type="checkbox"
                          checked={selectedCuisines.includes(cuisine)}
                          onChange={() => handleCuisineToggle(cuisine)}
                        />
                        {cuisine}
                      </label>
                    ))}
                  </div>
                  <div className="filter-group">
                    <h4>Restrições Dietéticas</h4>
                    {dietaryRestrictionOptions.map(restriction => (
                      <label key={restriction} className="checkbox-filter-label">
                        <input
                          type="checkbox"
                          checked={selectedRestrictions.includes(restriction)}
                          onChange={() => handleRestrictionToggle(restriction)}
                        />
                        {restriction}
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="feed-list-container">
          {loadingFeed ? (
            <LoadingSpinner text="Carregando feed..." />
          ) : feedError ? (
            <ErrorMessage title="Erro ao Carregar Feed" message={feedError} onRetry={() => fetchFeed(feedFilter)} />
          ) : feedItems.length === 0 ? (
            <EmptyState
              title="Nenhuma publicação encontrada"
              message="Crie o seu primeiro post ou siga novas pessoas para ver o feed!"
              icon="newspaper"
            />
          ) : (
            <div className="feed-list">
              {feedItems.map(item => {
                if (item.type === 'product') {
                  return (
                    <ProductCard
                      key={item.unique_id}
                      product={item}
                      onAddToCart={handleAddToCart}
                      onProductClick={() => onNavigateToEstablishment(item.vendor_info.id)}
                      onNavigateToVendor={() => onNavigateToEstablishment(item.vendor_info.id)}
                    />
                  );
                }

                const isMyContent = (item.autor && item.autor.id === currentUser.id) ||
                                    (item.estabelecimento && item.estabelecimento.user?.id === currentUser.id) ||
                                    (item.grupo && item.grupo.creator?.id === currentUser.id);

                const isGroupAdminOfPost = item.grupo?.current_user_membership?.some?.(
                  m => m.role === 'admin' || m.role === 'creator'
                );

                return (
                  <FeedItem
                    key={`${item.type}-${item.id}`}
                    item={item}
                    currentUser={currentUser}
                    onEdit={isMyContent ? handlePostEdit : null}
                    onDelete={isMyContent ? handleDelete : null}
                    isGroupContentModerator={!!isGroupAdminOfPost}
                    onModerateGroupContent={isGroupAdminOfPost ? handleModerateGroupContent : null}
                  />
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});

HomeLoggedIn.propTypes = {
  currentUser: PropTypes.object.isRequired,
};

HomeLoggedIn.displayName = 'HomeLoggedIn';
export default HomeLoggedIn;