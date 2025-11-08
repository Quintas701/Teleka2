// src/pages/MealPlanDetailPage.js
import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { apiService } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import LoadingSpinner from '../components/LoadingSpinner';
import ErrorMessage from '../components/ErrorMessage';
import EmptyState from '../components/EmptyState';
import MealPlanRecipeItem from '../components/MealPlanRecipeItem';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faCalendarDays, faPlus, faUsers, faShareAlt, faPrint, faEdit, faTrashAlt,
  faLayerGroup, faUser, faLock, faShoppingCart, faUtensils, faTimes,
  faCalendarCheck
} from '@fortawesome/free-solid-svg-icons';
import PropTypes from 'prop-types';
import { parseErrorMessage } from '../utils/errorParser';
import { useInteraction } from '../context/InteractionContext';

function MealPlanDetailPage({ currentUser }) {
  const { planId } = useParams();
  const navigate = useNavigate();
  const { user: authUser } = useAuth();
  const {
    showToast,
    onNavigateToProfile,
    onNavigateToGroup,
    onShowPostDetail,
    onNavigateToShoppingList,
    onNavigateToMealPlan
  } = useInteraction();

  const [mealPlan, setMealPlan] = useState(null);
  const [recipesInPlan, setRecipesInPlan] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [showAddRecipeModal, setShowAddRecipeModal] = useState(false);
  const [recipeSearchTerm, setRecipeSearchTerm] = useState('');
  const [recipeSearchResults, setRecipeSearchResults] = useState([]);
  const [loadingRecipeSearch, setLoadingRecipeSearch] = useState(false);
  const [selectedRecipeToAdd, setSelectedRecipeToAdd] = useState(null);
  const [recipeAddDay, setRecipeAddDay] = useState('');
  const [recipeAddMealType, setRecipeAddMealType] = useState('');
  const [recipeAddNotes, setRecipeAddNotes] = useState('');

  const recipeSearchTimeoutRef = React.useRef(null);

  const fetchMealPlanDetails = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiService.mealPlans.fetchDetail(planId);
      setMealPlan(data);
      setRecipesInPlan(data.recipes || []);
    } catch (err) {
      const errorMessage = parseErrorMessage(err);
      setError(`Não foi possível carregar os detalhes do plano: ${errorMessage}`);
      console.error('Erro ao carregar detalhes do plano:', err);
      showToast('Não foi possível carregar os detalhes do plano.', 'error');
    } finally {
      setLoading(false);
    }
  }, [planId, showToast]);

  const handleRecipeSearch = useCallback(async (query) => {
    if (!query.trim()) {
      setRecipeSearchResults([]);
      return;
    }
    setLoadingRecipeSearch(true);
    if (recipeSearchTimeoutRef.current) clearTimeout(recipeSearchTimeoutRef.current);

    recipeSearchTimeoutRef.current = setTimeout(async () => {
      try {
        const recipesData = await apiService.search.searchContent(query, 'receita');
        const postsData = await apiService.search.searchContent(query, 'publicacao');

        const combined = [
          ...(recipesData.results || []).map(it => ({ ...it, search_type: 'receita' })),
          ...(postsData.results || []).map(it => ({ ...it, search_type: 'publicacao' }))
        ].filter(item => !recipesInPlan.some(mpr => mpr.recipe.id === item.id));

        setRecipeSearchResults(combined);
      } catch (err) {
        console.error('Erro ao buscar receitas/posts:', err);
        setRecipeSearchResults([]);
      } finally {
        setLoadingRecipeSearch(false);
      }
    }, 300);
  }, [recipesInPlan]);

  const handleAddRecipeToPlan = useCallback(async (e) => {
    e.preventDefault();
    if (!selectedRecipeToAdd || !recipeAddDay || !recipeAddMealType) {
      showToast('Selecione uma receita, dia da semana e tipo de refeição.', 'error');
      return;
    }
    if (!mealPlan?.id) return;

    setLoading(true);
    try {
      const payload = {
        recipe: selectedRecipeToAdd.id,
        day_of_week: recipeAddDay,
        meal_type: recipeAddMealType,
        notes: recipeAddNotes
      };
      await apiService.mealPlans.addRecipeToPlan(mealPlan.id, payload);
      showToast('Receita adicionada ao plano!', 'success');

      setShowAddRecipeModal(false);
      setSelectedRecipeToAdd(null);
      setRecipeAddDay('');
      setRecipeAddMealType('');
      setRecipeAddNotes('');
      setRecipeSearchTerm('');
      setRecipeSearchResults([]);

      fetchMealPlanDetails();
    } catch (err) {
      const errorMessage = parseErrorMessage(err);
      showToast(`Erro ao adicionar receita: ${errorMessage}`, 'error');
      console.error('Erro ao adicionar receita ao plano:', err);
    } finally {
      setLoading(false);
    }
  }, [mealPlan, selectedRecipeToAdd, recipeAddDay, recipeAddMealType, recipeAddNotes, showToast, fetchMealPlanDetails]);

  const handleRemoveRecipeFromPlan = useCallback(async (mealPlanRecipeId) => {
    if (!mealPlan?.id || !mealPlanRecipeId) return;
    if (!window.confirm('Tem certeza que deseja remover esta receita do plano?')) return;

    setLoading(true);
    try {
      await apiService.mealPlans.removeRecipeFromPlan(mealPlan.id, mealPlanRecipeId);
      showToast('Receita removida do plano!', 'success');
      fetchMealPlanDetails();
    } catch (err) {
      const errorMessage = parseErrorMessage(err);
      showToast(`Erro ao remover receita: ${errorMessage}`, 'error');
      console.error('Erro ao remover receita do plano:', err);
    } finally {
      setLoading(false);
    }
  }, [mealPlan, showToast, fetchMealPlanDetails]);

  const handleGenerateShoppingList = useCallback(async () => {
    if (!mealPlan?.id) return;
    setLoading(true);
    try {
      const resp = await apiService.mealPlans.generateShoppingList(mealPlan.id);
      showToast('Lista de compras gerada com sucesso!', 'success');
      if (resp?.id) onNavigateToShoppingList(resp.id);
    } catch (err) {
      const errorMessage = parseErrorMessage(err);
      showToast(`Erro ao gerar lista de compras: ${errorMessage}`, 'error');
      console.error('Erro ao gerar lista de compras:', err);
    } finally {
      setLoading(false);
    }
  }, [mealPlan, showToast, onNavigateToShoppingList]);

  const handleDeleteMealPlan = useCallback(async (planIdToDelete) => {
    if (!window.confirm('Tem certeza que deseja excluir este plano de refeição? Esta ação é irreversível.')) {
      return;
    }
    setLoading(true);
    setError(null);
    try {
      // Corrigido: usar remove()
      await apiService.mealPlans.remove(planIdToDelete);
      showToast('Plano de refeição excluído com sucesso!', 'success');
      navigate('/meal-plans');
    } catch (err) {
      const errorMessage = parseErrorMessage(err);
      setError(errorMessage);
      showToast(`Erro ao excluir plano de refeição: ${errorMessage}`, 'error');
      console.error('Erro ao excluir plano de refeição:', err);
    } finally {
      setLoading(false);
    }
  }, [navigate, showToast]);

  useEffect(() => {
    if (currentUser) fetchMealPlanDetails();
  }, [currentUser, fetchMealPlanDetails]);

  useEffect(() => {
    handleRecipeSearch(recipeSearchTerm);
  }, [recipeSearchTerm, handleRecipeSearch]);

  // Pode editar: criador, superuser, colaborador (quando colaborativo) ou admin/creator do grupo
  const canEdit = mealPlan && (
    mealPlan.creator?.id === authUser?.id ||
    authUser?.is_superuser ||
    (mealPlan.is_collaborative && mealPlan.collaborators?.some(m => m.id === authUser?.id)) ||
    (mealPlan.group_info && mealPlan.group_info.current_user_membership?.some(m => m.role === 'admin' || m.role === 'creator'))
  );

  const groupedRecipes = useCallback(() => {
    const groups = {};
    (recipesInPlan || []).forEach(mpr => {
      if (!groups[mpr.day_of_week]) groups[mpr.day_of_week] = {};
      if (!groups[mpr.day_of_week][mpr.meal_type]) groups[mpr.day_of_week][mpr.meal_type] = [];
      groups[mpr.day_of_week][mpr.meal_type].push(mpr);
    });
    return groups;
  }, [recipesInPlan]);

  const daysOfWeek = ['Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado', 'Domingo'];
  const mealTypes = ['BREAKFAST', 'LUNCH', 'DINNER', 'SNACK'];

  const MEAL_TYPE_DISPLAY = {
    BREAKFAST: 'Pequeno-almoço',
    LUNCH: 'Almoço',
    DINNER: 'Jantar',
    SNACK: 'Lanche'
  };

  if (!currentUser) {
    return (
      <div className="main-middle">
        <EmptyState
          icon={faCalendarDays}
          title="Acesso Restrito"
          message="Faça login para visualizar planos de refeição."
        />
      </div>
    );
  }

  if (loading) {
    return (
      <div className="main-middle">
        <LoadingSpinner text="Carregando plano de refeição..." />
      </div>
    );
  }
  if (error) {
    return (
      <div className="main-middle">
        <ErrorMessage title="Erro no Plano de Refeição" message={error} onRetry={fetchMealPlanDetails} />
      </div>
    );
  }
  if (!mealPlan) {
    return (
      <div className="main-middle">
        <EmptyState
          title="Plano de refeição não encontrado"
          message="O plano solicitado não existe ou você não tem permissão para vê-lo."
          icon={faCalendarDays}
        />
      </div>
    );
  }

  const visibilityIcon = mealPlan.group_info ? faUsers : faLock;
  const visibilityText = mealPlan.group_info ? 'Grupo' : 'Privado';

  return (
    <div className="main-container-single-column">
      <div className="meal-plan-detail-page-container">
        {/* Header */}
        <div className="plan-detail-header-section">
          <FontAwesomeIcon icon={faCalendarDays} size="4x" className="plan-main-icon" />
          <h1>{mealPlan.name}</h1>
          <p className="plan-description-full">{mealPlan.description || 'Sem descrição.'}</p>

          <div className="plan-detail-meta">
            {mealPlan.creator && (
              <span
                onClick={() => onNavigateToProfile(mealPlan.creator.id)}
                style={{ cursor: 'pointer', textDecoration: 'underline' }}
              >
                <FontAwesomeIcon icon={faUser} /> Criado por:{' '}
                {mealPlan.creator.nome_completo || mealPlan.creator.username}
              </span>
            )}

            {mealPlan.group_info && (
              <span
                onClick={() => onNavigateToGroup(mealPlan.group_info.id)}
                style={{ cursor: 'pointer', textDecoration: 'underline' }}
              >
                <FontAwesomeIcon icon={faLayerGroup} /> Grupo: {mealPlan.group_info.name}
              </span>
            )}

            <span title={visibilityText}>
              <FontAwesomeIcon icon={visibilityIcon} /> {visibilityText}
            </span>

            {mealPlan.is_collaborative && (
              <span>
                <FontAwesomeIcon icon={faUsers} /> Colaborativo
              </span>
            )}

            <span>Receitas: {recipesInPlan.length || 0}</span>
          </div>

          {/* Ações */}
          <div className="plan-detail-actions">
            {canEdit && (
              <>
                <button className="primary-button" onClick={() => setShowAddRecipeModal(true)}>
                  <FontAwesomeIcon icon={faPlus} /> Adicionar Receita
                </button>
                <button
                  className="secondary-button"
                  onClick={handleGenerateShoppingList}
                  disabled={recipesInPlan.length === 0}
                >
                  <FontAwesomeIcon icon={faShoppingCart} /> Gerar Lista de Compras
                </button>
                <button
                  className="secondary-button"
                  onClick={() => navigate(`/meal-plans/${planId}/edit`)}
                >
                  <FontAwesomeIcon icon={faEdit} /> Editar Plano
                </button>
                <button className="delete-button" onClick={() => handleDeleteMealPlan(planId)}>
                  <FontAwesomeIcon icon={faTrashAlt} /> Excluir Plano
                </button>
              </>
            )}

            {mealPlan.from_meal_plan_info && (
              <button
                className="primary-button"
                onClick={() => onNavigateToMealPlan(mealPlan.from_meal_plan_info.id)}
              >
                <FontAwesomeIcon icon={faCalendarCheck} /> Ver Plano Original
              </button>
            )}

            {mealPlan.generated_shopping_list && (
              <button
                className="primary-button"
                onClick={() => onNavigateToShoppingList(mealPlan.generated_shopping_list.id)}
              >
                <FontAwesomeIcon icon={faShoppingCart} /> Ver Lista de Compras Gerada
              </button>
            )}
          </div>
        </div>

        {/* Receitas por dia/tipo */}
        <div className="meal-plan-recipes-section">
          <h3>Receitas no Plano</h3>

          {loading && <LoadingSpinner text="Carregando receitas..." />}

          {recipesInPlan.length === 0 && !loading && (
            <EmptyState
              icon={faUtensils}
              title="Nenhuma Receita Adicionada"
              message="Este plano de refeição ainda não tem receitas. Adicione algumas!"
              actionText={canEdit ? 'Adicionar Receita Agora' : null}
              onAction={canEdit ? () => setShowAddRecipeModal(true) : null}
            />
          )}

          {recipesInPlan.length > 0 && (
            <div className="meal-plan-days-grid">
              {['Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado', 'Domingo'].map((day) => (
                <div key={day} className="meal-plan-day-column">
                  <h4>{day}</h4>
                  {['BREAKFAST', 'LUNCH', 'DINNER', 'SNACK'].map((mealType) => {
                    const bucket = groupedRecipes()[day]?.[mealType] || [];
                    return (
                      <div key={mealType} className="meal-type-slot">
                        <h5>
                          {({
                            BREAKFAST: 'Pequeno-almoço',
                            LUNCH: 'Almoço',
                            DINNER: 'Jantar',
                            SNACK: 'Lanche'
                          })[mealType]}
                        </h5>

                        {bucket.length === 0 ? (
                          <p className="empty-slot-text">Nenhuma receita</p>
                        ) : (
                          bucket.map((mpr) => (
                            <MealPlanRecipeItem
                              key={mpr.id}
                              mealPlanRecipe={mpr}
                              canEdit={canEdit}
                              onRemoveRecipe={handleRemoveRecipeFromPlan}
                              onShowPostDetail={onShowPostDetail}
                              showToast={showToast}
                            />
                          ))
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Modal: adicionar receita */}
      {showAddRecipeModal && (
        <div className="modal-overlay">
          <div className="add-recipe-to-plan-modal">
            <h3>Adicionar Receita ao Plano</h3>
            <button onClick={() => setShowAddRecipeModal(false)} className="close-modal-button">
              <FontAwesomeIcon icon={faTimes} />
            </button>

            <form onSubmit={handleAddRecipeToPlan}>
              <div className="form-group">
                <label htmlFor="recipeSearch">Pesquisar Receita/Publicação</label>
                <input
                  type="text"
                  id="recipeSearch"
                  value={recipeSearchTerm}
                  onChange={(e) => setRecipeSearchTerm(e.target.value)}
                  placeholder="Buscar por título, ingredientes..."
                />
                {loadingRecipeSearch && <LoadingSpinner text="Buscando..." small />}
                {recipeSearchTerm && recipeSearchResults.length > 0 && (
                  <ul className="search-results-list">
                    {recipeSearchResults.map((item) => (
                      <li key={item.id} onClick={() => setSelectedRecipeToAdd(item)}>
                        <img
                          src={
                            item.image_url ||
                            item.imagens?.[0]?.image_url ||
                            item.video_thumbnail_url ||
                            `https://placehold.co/30x30/cccccc/FFFFFF?text=?`
                          }
                          alt={item.titulo || item.texto?.substring(0, 20)}
                          className="avatar-small"
                        />
                        <span>
                          {item.titulo || `${(item.texto || '').substring(0, 50)}...`} (
                          {item.search_type === 'receita' ? 'Receita' : 'Publicação'})
                        </span>
                        <button type="button" onClick={() => setSelectedRecipeToAdd(item)}>
                          <FontAwesomeIcon icon={faPlus} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                {selectedRecipeToAdd && (
                  <div className="selected-content-preview">
                    <p>
                      Receita selecionada:{' '}
                      <strong>
                        {selectedRecipeToAdd.titulo ||
                          `${(selectedRecipeToAdd.texto || '').substring(0, 50)}...`}
                      </strong>
                    </p>
                    <button
                      type="button"
                      onClick={() => setSelectedRecipeToAdd(null)}
                      className="remove-selected-button"
                    >
                      <FontAwesomeIcon icon={faTimes} /> Trocar
                    </button>
                  </div>
                )}
              </div>

              {selectedRecipeToAdd && (
                <>
                  <div className="form-group">
                    <label htmlFor="dayOfWeek">Dia da Semana</label>
                    <select
                      id="dayOfWeek"
                      value={recipeAddDay}
                      onChange={(e) => setRecipeAddDay(e.target.value)}
                      required
                    >
                      <option value="">Selecione o dia</option>
                      {['Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado', 'Domingo'].map(
                        (day) => (
                          <option key={day} value={day}>
                            {day}
                          </option>
                        )
                      )}
                    </select>
                  </div>

                  <div className="form-group">
                    <label htmlFor="mealType">Tipo de Refeição</label>
                    <select
                      id="mealType"
                      value={recipeAddMealType}
                      onChange={(e) => setRecipeAddMealType(e.target.value)}
                      required
                    >
                      <option value="">Selecione o tipo</option>
                      {['BREAKFAST', 'LUNCH', 'DINNER', 'SNACK'].map((type) => (
                        <option key={type} value={type}>
                          {{
                            BREAKFAST: 'Pequeno-almoço',
                            LUNCH: 'Almoço',
                            DINNER: 'Jantar',
                            SNACK: 'Lanche'
                          }[type]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="form-group">
                    <label htmlFor="recipeNotes">Notas (Opcional)</label>
                    <textarea
                      id="recipeNotes"
                      value={recipeAddNotes}
                      onChange={(e) => setRecipeAddNotes(e.target.value)}
                      rows="2"
                    />
                  </div>

                  <button
                    type="submit"
                    className="primary-button"
                    disabled={loading || !selectedRecipeToAdd || !recipeAddDay || !recipeAddMealType}
                  >
                    {loading ? 'Adicionando...' : 'Adicionar ao Plano'}
                  </button>
                </>
              )}
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

MealPlanDetailPage.propTypes = {
  currentUser: PropTypes.object
};

export default MealPlanDetailPage;
