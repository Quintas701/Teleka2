// src/hooks/useGroupPermissions.js

import { useMemo } from 'react';

/**
 * Tipos de papel suportados no backend:
 * - 'creator' | 'admin' | 'member'
 */

/**
 * @typedef {Object} Group
 * @property {number} id
 * @property {boolean} is_private
 * @property {{ id: number }=} creator
 * @property {boolean=} is_creator           // opcional (exposto pelo serializer)
 * @property {boolean=} is_member            // opcional (exposto pelo serializer)
 * @property {Array<{ role: 'creator'|'admin'|'member', user?: { id:number } }>=} current_user_membership
 * @property {Array<{ user: { id:number }, is_approved?: boolean, is_rejected?: boolean }>=} membership_requests // opcional
 * @property {boolean=} pending_request_by_user // opcional (se existir no teu payload)
 * @property {string=} userGroupStatus // opcional: 'member' | 'pending' | 'not_member'
 */

/**
 * @typedef {Object} AuthUser
 * @property {number} id
 * @property {boolean=} is_superuser
 */

/**
 * Normaliza o papel do utilizador a partir dos dados disponíveis.
 * @param {Group} group
 * @param {AuthUser} authUser
 * @returns {{ role: 'creator'|'admin'|'member'|null, membership: any|null }}
 */
function resolveRole(group, authUser) {
  if (!group || !authUser) return { role: null, membership: null };

  // 1) Flags diretas do backend têm prioridade
  const isCreatorFlag = !!group.is_creator || group?.creator?.id === authUser.id;
  if (isCreatorFlag) return { role: 'creator', membership: { role: 'creator' } };

  if (group?.is_member === true && Array.isArray(group.current_user_membership) && group.current_user_membership.length) {
    const m = group.current_user_membership[0];
    if (m?.role === 'admin') return { role: 'admin', membership: m };
    if (m?.role === 'member') return { role: 'member', membership: m };
  }

  // 2) Deriva de current_user_membership (fallback)
  const membership = group?.current_user_membership?.[0] || null;
  if (membership?.role) return { role: membership.role, membership };

  // 3) userGroupStatus legacy (se presente)
  if (group?.userGroupStatus === 'member') return { role: 'member', membership: { role: 'member' } };

  return { role: null, membership: null };
}

/**
 * Determina se existe um pedido pendente do utilizador para o grupo.
 * Considera diferentes formatos possíveis do payload.
 * @param {Group} group
 * @param {AuthUser} authUser
 */
function hasPendingRequest(group, authUser) {
  if (!group || !authUser) return false;
  if (group?.pending_request_by_user === true) return true;
  if (group?.userGroupStatus === 'pending') return true;

  if (Array.isArray(group.membership_requests)) {
    return group.membership_requests.some(
      (r) => r?.user?.id === authUser.id && r?.is_approved === false && r?.is_rejected === false
    );
  }
  return false;
}

/**
 * Hook para determinar permissões do utilizador num grupo de COMUNIDADE.
 * - Robusto a variações de payload do backend
 * - Evita “Entrar no grupo” para o criador
 * - Expõe permissões úteis para a UI (invite, gerir membros, moderar, etc.)
 *
 * @param {Group} group
 * @param {AuthUser} authUser
 */
export const useGroupPermissions = (group, authUser) => {
  return useMemo(() => {
    // Estado neutro
    const base = {
      isMember: false,
      isCreator: false,
      isAdmin: false,
      canPost: false,

      // permissões adicionais
      canInvite: false,
      canManageMembers: false,
      canEditGroup: false,
      canDeleteGroup: false,
      canCreateEvents: false,
      canModerateContent: false,

      // UI helper (para esconder/mostrar o CTA)
      showJoinButton: false,

      // info extra
      role: null,
      membership: null,
    };

    if (!group || !authUser) return base;

    const { role, membership } = resolveRole(group, authUser);
    const isCreator = role === 'creator';
    const isAdmin = isCreator || role === 'admin';
    const isMember = isCreator || isAdmin || role === 'member';

    // Política de publicação (pode ser refinada se tiveres regras no payload)
    const canPost = isMember || !group.is_private;

    // Ações de gestão (ajusta se preferires regras mais permissivas/restritivas)
    const canInvite = isAdmin;                        // convites geralmente por admin/criador
    const canManageMembers = isAdmin;                 // gerir/remover/promover membros
    const canEditGroup = isAdmin;                     // editar nome, regras, visibilidade
    const canDeleteGroup = isCreator || !!authUser.is_superuser;
    const canCreateEvents = isMember;                 // criar eventos no grupo
    const canModerateContent = isAdmin;               // ocultar/restaurar publicações

    // CTA "Entrar no grupo"
    const pending = hasPendingRequest(group, authUser);
    const showJoinButton = !isCreator && !isMember && !pending;

    return {
      isMember,
      isCreator,
      isAdmin,
      canPost,

      canInvite,
      canManageMembers,
      canEditGroup,
      canDeleteGroup,
      canCreateEvents,
      canModerateContent,

      showJoinButton,

      role,
      membership,
    };
  }, [group, authUser]);
};

export default useGroupPermissions;
