// Para: src/pages/MealPlansPage.js
import React, { useState, useEffect, useCallback } from 'react';
import { apiService } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import LoadingSpinner from '../components/LoadingSpinner';
import ErrorMessage from '../components/ErrorMessage';
import EmptyState from '../components/EmptyState';
import CreateEditMealPlanModal from '../components/CreateEditMealPlanModal';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faPlus,
  faCalendarDays,
  faUsers,
  faLock,
  faEdit,
  faTrashAlt,
  faLayerGroup,
  faUser
} from '@fortawesome/free-solid-svg-icons';
import PropTypes from 'prop-types';
import { parseErrorMessage } from '../utils/errorParser';
import { useInteraction } from '../context/InteractionContext';

// ========================================================================
function MealPlansPage({ currentUser }) {
  const { user: authUser } = useAuth(); // mantido se for usado noutros pontos
  const { showToast, onNavigateToGroup, onNavigateToProfile, onNavigateToMealPlan } = useInteraction();

  const [mealPlans, setMealPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showCreateEditModal, setShowCreateEditModal] = useState(false);
  const [editingMealPlan, setEditingMealPlan] = useState(null); // Para edição

  const filterMineSafely = useCallback((list) => {
    const me = currentUser?.id;
    return (list || []).filter((plan) => {
      const isOwner = String(plan?.creator?.id) === String(me);

      const isCollaborator = !!plan?.is_collaborative &&
        Array.isArray(plan?.collaborators) &&
        plan.collaborators.some(c => String(c.id) === String(me));

      const isGroupMember = !!plan?.group_info &&
        Array.isArray(plan.group_info.current_user_membership) &&
        plan.group_info.current_user_membership.length > 0;

      return isOwner || isCollaborator || isGroupMember;
    });
  }, [currentUser?.id]);

  const fetchMealPlans = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // Agora pedimos explicitamente “só os meus” ao backend
      const data = await apiService.mealPlans.fetchMine();
      // E ainda filtramos no cliente por segurança
      setMealPlans(filterMineSafely(data.results || []));
    } catch (err) {
      const errorMessage = parseErrorMessage(err);
      setError(`Não foi possível carregar os planos de refeição: ${errorMessage}`);
      console.error('Erro ao carregar planos de refeição:', err);
      showToast('Não foi possível carregar os planos de refeição.', 'error');
    } finally {
      setLoading(false);
    }
  }, [filterMineSafely, showToast]);

  const handleCreateUpdateMealPlan = useCallback(
    async (planData) => {
      setLoading(true);
      setError(null);
      try {
        if (editingMealPlan) {
          await apiService.mealPlans.update(editingMealPlan.id, planData);
          showToast('Plano de refeição atualizado com sucesso!', 'success');
        } else {
          await apiService.mealPlans.create(planData);
          showToast('Plano de refeição criado com sucesso!', 'success');
        }
        setShowCreateEditModal(false);
        setEditingMealPlan(null);
        fetchMealPlans(); // Recarrega a lista
      } catch (err) {
        const errorMessage = parseErrorMessage(err);
        setError(errorMessage);
        showToast(`Erro ao salvar plano de refeição: ${errorMessage}`, 'error');
        console.error('Erro ao salvar plano de refeição:', err);
      } finally {
        setLoading(false);
      }
    },
    [editingMealPlan, fetchMealPlans, showToast]
  );

  const handleDeleteMealPlan = useCallback(
    async (planId) => {
      if (!window.confirm('Tem certeza que deseja excluir este plano de refeição?')) {
        return;
      }
      setLoading(true);
      setError(null);
      try {
        // Corrigido: o serviço expõe "remove", não "delete"
        await apiService.mealPlans.remove(planId);
        showToast('Plano de refeição excluído com sucesso!', 'success');
        fetchMealPlans(); // Recarrega a lista
      } catch (err) {
        const errorMessage = parseErrorMessage(err);
        setError(errorMessage);
        showToast(`Erro ao excluir plano de refeição: ${errorMessage}`, 'error');
        console.error('Erro ao excluir plano de refeição:', err);
      } finally {
        setLoading(false);
      }
    },
    [fetchMealPlans, showToast]
  );

  useEffect(() => {
    if (currentUser) {
      fetchMealPlans();
    }
  }, [currentUser, fetchMealPlans]);

  // Ícone de visibilidade: lock = privado pessoal; users = associado a grupo
  const getVisibilityIcon = (plan) => {
    if (plan.group_info) return faUsers;
    return faLock;
  };

  // Texto de visibilidade
  const getVisibilityText = (plan) => {
    if (plan.group_info) return 'Grupo';
    return 'Privado';
  };

  // Info do “dono”/grupo
  const getListOwnerInfo = (plan) => {
    if (plan.creator) {
      return (
        <span
          onClick={(e) => { e.stopPropagation(); onNavigateToProfile(plan.creator.id); }}
          style={{ cursor: 'pointer', textDecoration: 'underline' }}
        >
          <FontAwesomeIcon icon={faUser} /> Por: {plan.creator.nome_completo || plan.creator.username}
        </span>
      );
    }
    if (plan.group_info) {
      return (
        <span
          onClick={(e) => { e.stopPropagation(); onNavigateToGroup(plan.group_info.id); }}
          style={{ cursor: 'pointer', textDecoration: 'underline' }}
        >
          <FontAwesomeIcon icon={faLayerGroup} /> Grupo: {plan.group_info.name}
        </span>
      );
    }
    return null;
  };

  // Pode editar? (dono, colaborador, ou admin/creator do grupo)
  const canEditPlan = (plan) => {
    const me = currentUser?.id;
    const isOwner = String(plan?.creator?.id) === String(me);
    const isCollaborator = !!plan?.is_collaborative &&
      Array.isArray(plan?.collaborators) &&
      plan.collaborators.some(c => String(c.id) === String(me));
    const isGroupAdminLike = !!plan?.group_info &&
      Array.isArray(plan.group_info.current_user_membership) &&
      plan.group_info.current_user_membership.some(m => ['admin', 'creator'].includes(m.role));

    return isOwner || isCollaborator || isGroupAdminLike;
  };

  if (!currentUser) {
    return (
      <div className="main-middle">
        <EmptyState
          icon={faCalendarDays}
          title="Acesso Restrito"
          message="Faça login para visualizar e gerenciar seus planos de refeição."
        />
      </div>
    );
  }

  return (
    <div className="main-container-single-column">
      <div className="meal-plans-page-container">
        <div className="meal-plans-header">
          <h2>
            Meus Planos de Refeição <FontAwesomeIcon icon={faCalendarDays} />
          </h2>
          <button
            onClick={() => {
              setShowCreateEditModal(true);
              setEditingMealPlan(null);
            }}
            className="create-meal-plan-button"
          >
            <FontAwesomeIcon icon={faPlus} /> Novo Plano
          </button>
        </div>

        {loading ? (
          <LoadingSpinner text="Carregando planos..." />
        ) : error ? (
          <ErrorMessage title="Erro ao Carregar Planos" message={error} onRetry={fetchMealPlans} />
        ) : mealPlans.length === 0 ? (
          <EmptyState
            icon={faCalendarDays}
            title="Nenhum Plano de Refeição"
            message="Crie seu primeiro plano para organizar suas refeições!"
            actionText="Criar Meu Primeiro Plano"
            onAction={() => {
              setShowCreateEditModal(true);
              setEditingMealPlan(null);
            }}
          />
        ) : (
          <ul className="meal-plan-list">
            {mealPlans.map((plan) => {
              const editable = canEditPlan(plan);
              return (
                <li
                  key={plan.id}
                  className="meal-plan-list-item"
                  onClick={() => onNavigateToMealPlan(plan.id)}
                >
                  <div className="plan-summary-header">
                    <h3>{plan.name}</h3>
                    <div className="plan-actions" onClick={(e) => e.stopPropagation()}>
                      {editable && (
                        <>
                          <button
                            onClick={() => {
                              setEditingMealPlan(plan);
                              setShowCreateEditModal(true);
                            }}
                            className="edit-button"
                            aria-label="Editar Plano"
                            title="Editar Plano"
                          >
                            <FontAwesomeIcon icon={faEdit} />
                          </button>
                          <button
                            onClick={() => handleDeleteMealPlan(plan.id)}
                            className="delete-button"
                            aria-label="Excluir Plano"
                            title="Excluir Plano"
                          >
                            <FontAwesomeIcon icon={faTrashAlt} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <p className="plan-description">{plan.description || 'Sem descrição.'}</p>

                  <div className="plan-meta">
                    {getListOwnerInfo(plan)}
                    <span title={getVisibilityText(plan)}>
                      <FontAwesomeIcon icon={getVisibilityIcon(plan)} /> {getVisibilityText(plan)}
                    </span>
                    {plan.is_collaborative && (
                      <span title="Colaborativo">
                        <FontAwesomeIcon icon={faUsers} /> Colaborativo
                      </span>
                    )}
                    <span>Receitas: {plan.recipes_count ?? plan.recipes_in_plan_count ?? 0}</span>
                  </div>

                  <button
                    className="primary-button view-details-button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onNavigateToMealPlan(plan.id);
                    }}
                  >
                    Ver Detalhes
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {showCreateEditModal && (
          <CreateEditMealPlanModal
            currentUser={currentUser}
            mealPlan={editingMealPlan}
            onClose={() => {
              setShowCreateEditModal(false);
              setEditingMealPlan(null);
            }}
            onSave={handleCreateUpdateMealPlan}
            showToast={showToast}
          />
        )}
      </div>
    </div>
  );
}

MealPlansPage.propTypes = {
  currentUser: PropTypes.object
};

export default MealPlansPage;
