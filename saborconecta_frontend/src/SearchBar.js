// saborconecta_project/saborconecta_frontend/src/SearchBar.js

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faTimes } from '@fortawesome/free-solid-svg-icons';
import { SEARCH_CATEGORIES, CATEGORY_DISPLAY_MAP } from './constants/index';
import PropTypes from 'prop-types';

function SearchBar({
  onSearch,
  searchTerm = '',
  searchResults = [],
  loadingSearch = false,
  searchError = '',
  onClearSearch,
  onNavigateToProfile,
  onNavigateToEstablishment,
  onShowPostDetail,
  onNavigateToGroup,
  onNavigateToContest,
  onNavigateToMealPlan,
  onNavigateToShoppingList,
  showToast
}) {
  const [localSearchTerm, setLocalSearchTerm] = useState(searchTerm || '');
  const [activeCategory, setActiveCategory] = useState(SEARCH_CATEGORIES.ALL);
  const searchTimeoutRef = useRef(null);
  const searchBarRef = useRef(null);

  // ==== WRAPPERS SEGUROS (evitam TypeError quando o pai não passa a função) ====
  const safeOnSearch = useCallback((q, cat) => {
    if (typeof onSearch === 'function') onSearch(q, cat);
  }, [onSearch]);

  const clearSearch = useCallback(() => {
    if (typeof onClearSearch === 'function') onClearSearch();
  }, [onClearSearch]);

  const navProfile = useCallback((id) => {
    if (typeof onNavigateToProfile === 'function') onNavigateToProfile(id);
  }, [onNavigateToProfile]);

  const navEstablishment = useCallback((id) => {
    if (typeof onNavigateToEstablishment === 'function') onNavigateToEstablishment(id);
  }, [onNavigateToEstablishment]);

  const navGroup = useCallback((id) => {
    if (typeof onNavigateToGroup === 'function') onNavigateToGroup(id);
  }, [onNavigateToGroup]);

  const navContest = useCallback((id) => {
    if (typeof onNavigateToContest === 'function') onNavigateToContest(id);
  }, [onNavigateToContest]);

  const navMealPlan = useCallback((id) => {
    if (typeof onNavigateToMealPlan === 'function') onNavigateToMealPlan(id);
  }, [onNavigateToMealPlan]);

  const navShoppingList = useCallback((id) => {
    if (typeof onNavigateToShoppingList === 'function') onNavigateToShoppingList(id);
  }, [onNavigateToShoppingList]);

  const safeShowPostDetail = useCallback((result) => {
    if (typeof onShowPostDetail === 'function') onShowPostDetail(result);
  }, [onShowPostDetail]);

  const safeToast = useCallback((msg, type) => {
    if (typeof showToast === 'function') showToast(msg, type);
  }, [showToast]);

  // Mantém o estado local em sincronia com a prop controlada
  useEffect(() => {
    setLocalSearchTerm(searchTerm || '');
  }, [searchTerm]);

  const safeResults = Array.isArray(searchResults) ? searchResults : [];
  const safeTerm = typeof localSearchTerm === 'string' ? localSearchTerm : '';

  const handleInputChange = (e) => {
    const query = e.target.value ?? '';
    setLocalSearchTerm(query);

    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }
    searchTimeoutRef.current = setTimeout(() => {
      safeOnSearch(query, activeCategory);
    }, 300);
  };

  const handleCategoryClick = useCallback(
    (category) => {
      setActiveCategory(category);
      safeOnSearch(safeTerm, category);
    },
    [safeOnSearch, safeTerm]
  );

  const handleResultClick = useCallback(
    (result) => {
      clearSearch(); // Limpa a barra de pesquisa e os resultados após a seleção
      switch (result.search_type) {
        case SEARCH_CATEGORIES.PEOPLE:
          navProfile(result.id);
          break;
        case SEARCH_CATEGORIES.ESTABLISHMENTS:
          navEstablishment(result.id);
          break;
        case SEARCH_CATEGORIES.PUBLICATIONS:
        case SEARCH_CATEGORIES.RECIPES:
        case SEARCH_CATEGORIES.VIDEOS:
          safeShowPostDetail(result);
          break;
        case SEARCH_CATEGORIES.GROUPS:
          navGroup(result.id);
          break;
        case SEARCH_CATEGORIES.CONTESTS:
          navContest(result.id);
          break;
        case SEARCH_CATEGORIES.MEAL_PLANS:
          navMealPlan(result.id);
          break;
        case SEARCH_CATEGORIES.SHOPPING_LISTS:
          navShoppingList(result.id);
          break;
        default:
          safeToast(`Tipo de resultado desconhecido: ${result.search_type}`, 'info');
          console.warn('Unknown search result type:', result.search_type, result);
      }
    },
    [
      clearSearch,
      navProfile,
      navEstablishment,
      safeShowPostDetail,
      navGroup,
      navContest,
      navMealPlan,
      navShoppingList,
      safeToast
    ]
  );

  // Fecha o dropdown ao clicar fora (usa wrapper seguro)
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (searchBarRef.current && !searchBarRef.current.contains(event.target)) {
        clearSearch();
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [clearSearch]);

  const hasSearchResults = safeResults.length > 0;
  const showDropdown =
    (safeTerm?.length || 0) > 0 && (hasSearchResults || loadingSearch || !!searchError);

  return (
    <div className="search-bar-container" ref={searchBarRef}>
      <input
        type="text"
        placeholder="Buscar..."
        className="search-input"
        value={safeTerm}
        onChange={handleInputChange}
        aria-label="Campo de pesquisa"
      />
      {safeTerm && (
        <button onClick={clearSearch} className="clear-search-button" aria-label="Limpar pesquisa">
          <FontAwesomeIcon icon={faTimes} />
        </button>
      )}

      {showDropdown && (
        <div className="search-results-dropdown">
          <div className="search-categories-tabs" role="tablist" aria-label="Categorias de pesquisa">
            {Object.values(SEARCH_CATEGORIES).map((category) => (
              <button
                key={category}
                className={`category-tab-button ${activeCategory === category ? 'active' : ''}`}
                onClick={() => handleCategoryClick(category)}
                aria-selected={activeCategory === category}
                role="tab"
              >
                {CATEGORY_DISPLAY_MAP[category]?.icon && (
                  <FontAwesomeIcon icon={CATEGORY_DISPLAY_MAP[category].icon} />
                )}
                {CATEGORY_DISPLAY_MAP[category]?.text}
              </button>
            ))}
          </div>

          {loadingSearch && (
            <div className="search-loading" role="status" aria-live="polite">
              <span>A pesquisar...</span>
            </div>
          )}

          {searchError && !loadingSearch && (
            <div className="search-error" role="alert">
              <span>{searchError}</span>
            </div>
          )}

          {!loadingSearch && !searchError && !hasSearchResults && (safeTerm?.length || 0) > 0 && (
            <p className="search-status">
              Nenhum resultado encontrado para &quot;{safeTerm}&quot; na categoria &quot;
              {CATEGORY_DISPLAY_MAP[activeCategory]?.text}&quot;.
            </p>
          )}

          {hasSearchResults && (
            <ul className="search-results-list">
              {safeResults.map((result) => (
                <li
                  key={`${result.search_type}-${result.id}`}
                  onClick={() => handleResultClick(result)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => (e.key === 'Enter' ? handleResultClick(result) : null)}
                >
                <div className="search-result-item">
                  {result.image_url ? (
                    <img
                      src={result.image_url}
                      alt={result.display_name}
                      className={`search-result-${
                        result.search_type === SEARCH_CATEGORIES.PEOPLE ||
                        result.search_type === SEARCH_CATEGORIES.ESTABLISHMENTS ||
                        result.search_type === SEARCH_CATEGORIES.GROUPS
                          ? 'avatar'
                          : 'thumbnail'
                      }`}
                    />
                  ) : (
                    <div
                      className={`search-result-${
                        result.search_type === SEARCH_CATEGORIES.PEOPLE ||
                        result.search_type === SEARCH_CATEGORIES.ESTABLISHMENTS ||
                        result.search_type === SEARCH_CATEGORIES.GROUPS
                          ? 'avatar'
                          : 'thumbnail'
                      } placeholder-avatar`}
                    >
                      {result.display_name?.charAt(0)?.toUpperCase() || '?'}
                    </div>
                  )}
                  <div className="search-result-info">
                    <span className="search-result-name">{result.display_name}</span>
                    <span className="search-result-type">
                      {CATEGORY_DISPLAY_MAP[result.search_type]?.text || result.search_type}:{' '}
                      {result.secondary_info}
                    </span>
                  </div>
                </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

SearchBar.propTypes = {
  onSearch: PropTypes.func, // era required, mas agora fazemos guard
  searchTerm: PropTypes.string,
  searchResults: PropTypes.array,
  loadingSearch: PropTypes.bool,
  searchError: PropTypes.string,

  // tornou-se opcional com fallback seguro
  onClearSearch: PropTypes.func,

  // também tornados opcionais com fallback seguro
  onNavigateToProfile: PropTypes.func,
  onNavigateToEstablishment: PropTypes.func,
  onShowPostDetail: PropTypes.func,
  onNavigateToGroup: PropTypes.func,
  onNavigateToContest: PropTypes.func,
  onNavigateToMealPlan: PropTypes.func,
  onNavigateToShoppingList: PropTypes.func,
  showToast: PropTypes.func,
};

SearchBar.defaultProps = {
  searchTerm: '',
  searchResults: [],
  loadingSearch: false,
  searchError: '',
};

export default SearchBar;
