// saborconecta_project/saborconecta_frontend/src/context/InteractionContext.js

import React, { createContext, useContext, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiService } from '../services/api';
import { useAuth } from '../hooks/useAuth';

// Valor inicial do contexto
export const InteractionContext = createContext(undefined);

// Hook para consumir o contexto
export const useInteraction = () => {
  const context = useContext(InteractionContext);
  if (context === undefined) {
    throw new Error('useInteraction must be used within an InteractionProvider');
  }
  return context;
};

// Provider do Contexto
export function InteractionProvider({
  children,
  showToast,
  dispatch,
  homeLoggedInRef,
  // NOVAS PROPS: Recebe o estado do modo do App.js
  currentMode,
  activeBusinessId,
}) {
  const navigate = useNavigate();
  const { user: authUser } = useAuth(); // Apanha o utilizador autenticado

  const notify = useCallback(
    (msg, type = 'info') => {
      try {
        showToast?.(msg, type);
      } catch {}
    },
    [showToast]
  );

  // =============================================================
  // Lógica centralizada para definir o "ator"
  // =============================================================
  const getActorContext = useCallback(() => {
    if (currentMode === 'business' && activeBusinessId) {
      return { type: 'establishment', id: activeBusinessId };
    }
    // No modo pessoal, o ator é sempre o utilizador
    return { type: 'user', id: authUser?.id || null };
  }, [currentMode, activeBusinessId, authUser]);

  /**
   * Inicia uma nova conversa privada com outro utilizador e navega para ela.
   * @param {number} otherUserId - O ID do outro utilizador.
   */
  const onStartConversation = useCallback(
    async (otherUserId) => {
      if (!authUser?.token) {
        notify('Você precisa estar logado para iniciar uma conversa.', 'info');
        return;
      }
      if (authUser.id === otherUserId) {
        notify('Você não pode iniciar uma conversa consigo mesmo.', 'info');
        return;
      }
      try {
        const actorContext = getActorContext();
        const convo = await apiService.conversas.startPrivateConversation(
          otherUserId,
          actorContext
        );
        notify('Conversa iniciada!', 'success');
        navigate(`/messages/${convo.id}`);
      } catch (err) {
        notify(`Não foi possível iniciar a conversa: ${err?.message || 'Ocorreu um erro.'}`, 'error');
        console.error('Erro ao iniciar conversa:', err);
      }
    },
    [authUser, navigate, notify, getActorContext]
  );

  /* ===== Navegação (agora consciente do modo) ===== */
  const onNavigateToProfile = useCallback(
    (userId) => {
      if (currentMode === 'business' && authUser?.id === userId) {
        navigate('/establishment-dashboard');
      } else {
        if (!userId) return notify('ID de utilizador inválido.', 'error');
        navigate(`/profile/${userId}`);
      }
    },
    [navigate, notify, currentMode, authUser]
  );

  const onNavigateToGroup = useCallback(
    (groupId) => {
      if (!groupId) return notify('ID do grupo inválido.', 'error');
      navigate(`/groups/${groupId}`);
    },
    [navigate, notify]
  );

  const onNavigateToContest = useCallback(
    (target) => {
      if (!target) {
        navigate('/contests');
        return;
      }
      if (target === 'create') {
        navigate('/contests');
        return;
      }
      navigate(`/contests/${target}`);
    },
    [navigate]
  );

  const onNavigateToEstablishment = useCallback(
    (establishmentId) => {
      if (!establishmentId) return notify('ID do estabelecimento inválido.', 'error');
      navigate(`/establishment/${establishmentId}`);
    },
    [navigate, notify]
  );

  const onNavigateToMealPlan = useCallback(
    (planId) => {
      if (!planId) return notify('ID do plano inválido.', 'error');
      navigate(`/meal-plans/${planId}`);
    },
    [navigate, notify]
  );

  const onNavigateToShoppingList = useCallback(
    (listId) => {
      if (!listId) return notify('ID da lista inválido.', 'error');
      navigate(`/shopping-lists/${listId}`);
    },
    [navigate, notify]
  );

  /* ===== Abertura de modais ===== */
  const onShowComments = useCallback(
    (item) => {
      if (!item?.id || !item?.type) return notify('Item inválido para comentários.', 'error');
      dispatch?.({ type: 'SHOW_COMMENTS_MODAL', payload: { item } });
    },
    [dispatch, notify]
  );

  const onShowPostDetail = useCallback(
    (item) => {
      if (!item?.id || !item?.type) return notify('Item inválido.', 'error');
      dispatch?.({ type: 'SHOW_POST_DETAIL_MODAL', payload: { item } });
    },
    [dispatch, notify]
  );

  /* ===== Interações (agora usam getActorContext) ===== */
  const onLike = useCallback(
    async (itemId, model) => {
      if (!itemId || !model) throw new Error('Parâmetros inválidos para like');
      const actorContext = getActorContext();
      return apiService.social.toggleLike(itemId, model, actorContext);
    },
    [getActorContext]
  );

  const onFavorite = useCallback(
    async (itemId, model) => {
      if (!itemId || !model) throw new Error('Parâmetros inválidos para favorito');
      const actorContext = getActorContext();
      return apiService.social.toggleFavorite(itemId, model, actorContext);
    },
    [getActorContext]
  );

  const onReact = useCallback(
    async (itemId, model, reactionType) => {
      if (!itemId || !model || !reactionType) throw new Error('Parâmetros inválidos para reação');
      const actorContext = getActorContext();
      return apiService.social.toggleReaction(itemId, model, reactionType, actorContext);
    },
    [getActorContext]
  );

  const onFollowToggle = useCallback(
    async (followedType, followedId) => {
      if (!followedType || !followedId)
        throw new Error('Tipo e ID da entidade a ser seguida são obrigatórios.');
      const actorContext = getActorContext();
      return apiService.social.toggleFollow(followedType, followedId, actorContext);
    },
    [getActorContext]
  );

  const value = useMemo(
    () => ({
      // Estado do modo
      currentMode,
      activeBusinessId,
      actorContext: getActorContext(), // Expõe o contexto do ator atual

      // Funções de interação
      onLike,
      onFavorite,
      onReact,
      onFollowToggle,
      onStartConversation,

      // Funções de modais
      onShowComments,
      onShowPostDetail,

      // Funções de navegação
      onNavigateToProfile,
      onNavigateToGroup,
      onNavigateToContest,
      onNavigateToEstablishment,
      onNavigateToMealPlan,
      onNavigateToShoppingList,

      // Feedback
      showToast: notify,
    }),
    [
      currentMode,
      activeBusinessId,
      getActorContext,
      onLike,
      onFavorite,
      onReact,
      onFollowToggle,
      onStartConversation,
      onShowComments,
      onShowPostDetail,
      onNavigateToProfile,
      onNavigateToGroup,
      onNavigateToContest,
      onNavigateToEstablishment,
      onNavigateToMealPlan,
      onNavigateToShoppingList,
      notify,
    ]
  );

  return <InteractionContext.Provider value={value}>{children}</InteractionContext.Provider>;
}
