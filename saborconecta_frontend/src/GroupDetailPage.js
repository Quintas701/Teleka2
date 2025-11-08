// C:\Users\SGT\Documents\02telekaupdate\saborconecta_frontend\src\GroupDetailPage.js

import React, {
  useState,
  useEffect,
  useCallback,
  forwardRef,
  useImperativeHandle,
  memo,
  useRef,
} from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { apiService } from './services/api';
import { useAuth } from './hooks/useAuth';
import { useGroupPermissions } from './hooks/useGroupPermissions';
import { useInteraction } from './context/InteractionContext';
import { parseErrorMessage } from './utils/errorParser';
import PropTypes from 'prop-types';

// Componentes de UI
import LoadingSpinner from './components/LoadingSpinner';
import ErrorMessage from './components/ErrorMessage';
import EmptyState from './components/EmptyState';
import FeedItem from './FeedItem';
import PublicacaoForm from './PublicacaoForm';
import ReceitaForm from './ReceitaForm';
import GroupEditModal from './GroupEditModal';
import GroupEventItem from './components/GroupEventItem';
import CreateEditMealPlanModal from './components/CreateEditMealPlanModal';
import CreateEditShoppingListModal from './components/CreateEditShoppingListModal';

// Ícones
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faUsers, faUserPlus, faPlusCircle, faNewspaper, faUtensils, faImage,
  faEdit, faUserTimes, faLock, faGlobe, faCheckCircle, faTimes, faTimesCircle,
  faHourglassHalf, faGavel, faCalendarCheck, faPlus, faShoppingCart, faCalendarDays,
} from '@fortawesome/free-solid-svg-icons';

/* =========================
   Helpers
========================= */
const safeInitial = (txt) => {
  if (!txt || typeof txt !== 'string' || !txt.length) return 'G';
  return txt.charAt(0).toUpperCase();
};

const svgPlaceholder = (w = 1200, h = 300, text = 'Grupo') =>
  `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}'>
      <rect width='100%' height='100%' fill='#cccccc'/>
      <text x='50%' y='50%' dominant-baseline='middle' text-anchor='middle' fill='#ffffff' font-size='${Math.floor(
        Math.min(w, h) / 5
      )}' font-family='Arial, sans-serif'>${text}</text>
    </svg>`
  )}`;

/** 🔧 getGroupId robusto — aceita todos os alias e formatos (objeto, id numérico/string) */
const getGroupId = (item) => {
  const v =
    item?.group_id ??
    item?.grupo_id ??
    item?.groupId ??
    item?.grupoId ??
    item?.group ??
    item?.grupo ??
    null;

  if (v == null) return null;
  if (typeof v === 'object') return v.id ?? v.pk ?? null;
  return String(v);
};

const computeUserGroupStatus = (group, authUser) => {
  if (!group || !authUser) return 'loading';
  // Preferir flags do backend:
  if (group.is_creator) return 'member';
  if (group.is_member) return 'member';

  // Depois membership atual:
  if (Array.isArray(group.current_user_membership) && group.current_user_membership.length > 0) {
    return 'member';
  }

  // Se backend expuser pendência:
  if (group.pending_request_by_user === true || group.userGroupStatus === 'pending') {
    return 'pending';
  }

  // Caso contrário:
  return 'not_member';
};

/** 🔧 Garante que o payload de criação/edição fica vinculado ao grupo (todos os alias) */
const ensureGroupInFormData = (fd, groupId) => {
  const gid = String(groupId);
  if (fd instanceof FormData) {
    const keys = [...fd.keys()];
    if (!keys.includes('group_id')) fd.append('group_id', gid);
    if (!keys.includes('grupo_id')) fd.append('grupo_id', gid);
    // em alguns backends o campo pode ser "group" ou "grupo"
    if (!keys.includes('group')) fd.append('group', gid);
    if (!keys.includes('grupo')) fd.append('grupo', gid);
    return fd;
  }
  // objeto simples -> converte para FormData
  const copy = new FormData();
  if (fd && typeof fd === 'object') {
    Object.entries(fd).forEach(([k, v]) => copy.append(k, v));
  }
  copy.append('group_id', gid);
  copy.append('grupo_id', gid);
  copy.append('group', gid);
  copy.append('grupo', gid);
  return copy;
};

/* =========================
   Sub-componentes
========================= */
const GroupHeader = memo(function GroupHeader({
  group,
  userGroupStatus,
  permissions,
  onEditClick,
  onLeaveGroup,
  onJoinRequest,
  onJoinPublicGroup,
  onNavigateToProfile,
}) {
  const coverSrc =
    group.cover_photo_url || svgPlaceholder(1200, 300, safeInitial(group.name));
  const avatarSrc =
    group.photo_url || svgPlaceholder(150, 150, safeInitial(group.name));

  return (
    <div className="group-header-section">
      <img
        src={coverSrc}
        alt="Foto de capa do grupo"
        className="group-cover-photo"
        onError={(e) => {
          e.currentTarget.src = svgPlaceholder(1200, 300, safeInitial(group.name));
        }}
      />
      <div className="group-profile-picture-wrapper">
        <img
          src={avatarSrc}
          alt="Foto de perfil do grupo"
          className="group-profile-picture"
          onError={(e) => {
            e.currentTarget.src = svgPlaceholder(150, 150, safeInitial(group.name));
          }}
        />
      </div>
      <div className="group-header-content">
        <h1>{group.name}</h1>
        {group.description ? <p>{group.description}</p> : null}
        <div className="group-stats">
          <span>
            <strong>{group.members_count || 0}</strong> membros
          </span>
          {group.creator?.id && (
            <span
              className="clickable-item"
              onClick={() => onNavigateToProfile(group.creator?.id)}
              title="Ver perfil do criador"
            >
              Criado por {group.creator?.nome_completo || group.creator?.username}
            </span>
          )}
          <span>
            <FontAwesomeIcon icon={group.is_private ? faLock : faGlobe} />{' '}
            {group.is_private ? 'Privado' : 'Público'}
          </span>
        </div>

        <div className="group-header-actions">
          {userGroupStatus === 'member' ? (
            <>
              {permissions.isAdmin && (
                <button onClick={onEditClick} className="action-button">
                  <FontAwesomeIcon icon={faEdit} /> Editar Grupo
                </button>
              )}
              {!(permissions.isCreator && (group.members_count || 0) > 1) && (
                <button
                  onClick={onLeaveGroup}
                  className="action-button secondary-button"
                >
                  Sair do Grupo
                </button>
              )}
            </>
          ) : userGroupStatus === 'not_member' && permissions.showJoinButton ? (
            group.is_private ? (
              <button onClick={onJoinRequest} className="action-button">
                <FontAwesomeIcon icon={faUserPlus} /> Solicitar Adesão
              </button>
            ) : (
              <button onClick={onJoinPublicGroup} className="action-button">
                <FontAwesomeIcon icon={faUserPlus} /> Entrar no Grupo
              </button>
            )
          ) : userGroupStatus === 'pending' ? (
            <button disabled className="action-button secondary-button">
              <FontAwesomeIcon icon={faHourglassHalf} /> Solicitação Pendente
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
});
GroupHeader.propTypes = {
  group: PropTypes.object.isRequired,
  userGroupStatus: PropTypes.string.isRequired,
  permissions: PropTypes.object.isRequired,
  onEditClick: PropTypes.func.isRequired,
  onLeaveGroup: PropTypes.func.isRequired,
  onJoinRequest: PropTypes.func.isRequired,
  onJoinPublicGroup: PropTypes.func.isRequired,
  onNavigateToProfile: PropTypes.func.isRequired,
};

const GroupPostsTab = memo(function GroupPostsTab({
  group,
  loading,
  posts,
  canPost,
  onOpenForm,
  showForm,
  editingPost,
  onCancelForm,
  onSavePost,
  onSaveRecipe,
  onEditPost,
  onEditRecipe,
  onDeletePost,
}) {
  const { user: currentUser } = useAuth();
  return (
    <div className="group-posts-section">
      <h3>Publicações do Grupo</h3>
      {canPost && (
        <div className="create-post-buttons">
          <button
            onClick={() => onOpenForm('publicacao')}
            className="action-button create-post-button"
          >
            <FontAwesomeIcon icon={faImage} /> Criar Publicação
          </button>
          <button
            onClick={() => onOpenForm('receita')}
            className="action-button create-post-button"
          >
            <FontAwesomeIcon icon={faUtensils} /> Criar Receita
          </button>
        </div>
      )}

      {showForm === 'publicacao' && (
        <PublicacaoForm
          onSave={
            editingPost
              ? (data) => onEditPost(editingPost.id, data)
              : onSavePost
          }
          editingPublicacao={editingPost?.type === 'publicacao' ? editingPost : null}
          onCancel={onCancelForm}
          groupId={group.id}
          currentUser={currentUser}
        />
      )}

      {showForm === 'receita' && (
        <ReceitaForm
          onSave={
            editingPost
              ? (data) => onEditRecipe(editingPost.id, data)
              : onSaveRecipe
          }
          editingReceita={editingPost?.type === 'receita' ? editingPost : null}
          onCancelEdit={onCancelForm}
          groupId={group.id}
          currentUser={currentUser}
        />
      )}

      {loading ? (
        <LoadingSpinner text="Carregando publicações..." />
      ) : posts.length === 0 ? (
        <EmptyState
          title="Nenhuma publicação ainda"
          message="Seja o primeiro a postar algo neste grupo!"
          icon={faNewspaper}
          actionText={canPost ? 'Criar Publicação' : null}
          onAction={canPost ? () => onOpenForm('publicacao') : null}
        />
      ) : (
        <div className="feed-list">
          {posts.map((post) => (
            <FeedItem
              key={`${post.type}-${post.id}`}
              item={post}
              onDelete={onDeletePost}
              onEdit={(itemToEdit) => onOpenForm(itemToEdit.type, itemToEdit)}
              currentUser={currentUser}
            />
          ))}
        </div>
      )}
    </div>
  );
});
GroupPostsTab.propTypes = {
  group: PropTypes.object.isRequired,
  loading: PropTypes.bool.isRequired,
  posts: PropTypes.array.isRequired,
  canPost: PropTypes.bool.isRequired,
  onOpenForm: PropTypes.func.isRequired,
  showForm: PropTypes.string,
  editingPost: PropTypes.object,
  onCancelForm: PropTypes.func.isRequired,
  onSavePost: PropTypes.func.isRequired,
  onSaveRecipe: PropTypes.func.isRequired,
  onEditPost: PropTypes.func.isRequired,
  onEditRecipe: PropTypes.func.isRequired,
  onDeletePost: PropTypes.func.isRequired,
};

const GroupMembersTab = memo(function GroupMembersTab({
  members,
  isAdmin,
  isCreator,
  currentUserId,
  onChangeRole,
  onRemoveMember,
  onNavigateToProfile,
}) {
  return (
    <div className="group-members-section">
      <h3>Membros do Grupo</h3>
      <ul className="member-list">
        {(members || []).map((member) => (
          <li key={member.user.id} className="member-list-item">
            <img
              src={
                member.user.avatar_url ||
                svgPlaceholder(40, 40, safeInitial(member.user.username))
              }
              alt={member.user.nome_completo || member.user.username}
              className="member-avatar"
              onClick={() => onNavigateToProfile(member.user.id)}
              onError={(e) => {
                e.currentTarget.src = svgPlaceholder(40, 40, safeInitial(member.user.username));
              }}
            />
            <div className="member-info">
              <span
                className="member-username"
                onClick={() => onNavigateToProfile(member.user.id)}
              >
                {member.user.nome_completo || member.user.username}
              </span>
              <span className="member-role">
                (
                {member.role === 'creator'
                  ? 'Criador'
                  : member.role === 'admin'
                  ? 'Administrador'
                  : 'Membro'}
                )
              </span>
            </div>
            {isAdmin && member.user.id !== currentUserId && member.role !== 'creator' && (
              <div className="member-actions">
                <select
                  defaultValue={member.role}
                  onChange={(e) => onChangeRole(member.user.id, e.target.value)}
                  className="member-role-select"
                >
                  <option value="member">Membro</option>
                  <option value="admin">Administrador</option>
                </select>
                <button
                  onClick={() => onRemoveMember(member.user.id)}
                  className="remove-member-button"
                >
                  <FontAwesomeIcon icon={faUserTimes} /> Remover
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
});
GroupMembersTab.propTypes = {
  members: PropTypes.array.isRequired,
  isAdmin: PropTypes.bool.isRequired,
  isCreator: PropTypes.bool.isRequired,
  currentUserId: PropTypes.number,
  onChangeRole: PropTypes.func.isRequired,
  onRemoveMember: PropTypes.func.isRequired,
  onNavigateToProfile: PropTypes.func.isRequired,
};

const GroupRequestsTab = memo(function GroupRequestsTab({
  requests,
  loading,
  onProcessRequest,
  onNavigateToProfile,
}) {
  return (
    <div className="group-requests-section">
      <h3>Solicitações de Adesão</h3>
      {loading ? (
        <LoadingSpinner text="Carregando solicitações..." />
      ) : requests.length === 0 ? (
        <EmptyState title="Nenhuma solicitação pendente" icon={faHourglassHalf} />
      ) : (
        <ul className="request-list">
          {requests.map((req) => (
            <li key={req.id} className="request-item">
              <img
                src={
                  req.user_info?.avatar_url ||
                  svgPlaceholder(40, 40, safeInitial(req.user_info?.username))
                }
                alt={req.user_info?.username}
                className="request-user-avatar"
                onClick={() => onNavigateToProfile(req.user_info?.id)}
                onError={(e) => {
                  e.currentTarget.src = svgPlaceholder(40, 40, safeInitial(req.user_info?.username));
                }}
              />
              <div className="request-info">
                <span
                  className="request-username"
                  onClick={() => onNavigateToProfile(req.user_info?.id)}
                >
                  {req.user_info?.nome_completo || req.user_info?.username}
                </span>
                <span className="request-date">
                  solicitou em {new Date(req.created_at).toLocaleDateString()}
                </span>
              </div>
              <div className="request-actions">
                <button
                  onClick={() => onProcessRequest(req.id, 'approve')}
                  className="approve-button"
                >
                  <FontAwesomeIcon icon={faCheckCircle} /> Aprovar
                </button>
                <button
                  onClick={() => onProcessRequest(req.id, 'reject')}
                  className="reject-button"
                >
                  <FontAwesomeIcon icon={faTimesCircle} /> Rejeitar
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
});
GroupRequestsTab.propTypes = {
  requests: PropTypes.array.isRequired,
  loading: PropTypes.bool.isRequired,
  onProcessRequest: PropTypes.func.isRequired,
  onNavigateToProfile: PropTypes.func.isRequired,
};

const GroupEventsTab = memo(function GroupEventsTab({
  events,
  loading,
  isAdmin,
  onOpenModal,
  onJoinLeave,
  onEditEvent,
  onDeleteEvent,
}) {
  return (
    <div className="group-events-section">
      <h3>Eventos do Grupo</h3>
      {isAdmin && (
        <button onClick={() => onOpenModal()} className="action-button primary-button">
          <FontAwesomeIcon icon={faPlus} /> Criar Novo Evento
        </button>
      )}
      {loading ? (
        <LoadingSpinner text="Carregando eventos..." />
      ) : events.length === 0 ? (
        <EmptyState
          title="Nenhum evento futuro"
          message={isAdmin ? 'Crie o primeiro evento!' : 'Não há eventos agendados.'}
          icon={faCalendarCheck}
          actionText={isAdmin ? 'Criar Evento' : null}
          onAction={isAdmin ? () => onOpenModal() : null}
        />
      ) : (
        <ul className="group-event-list">
          {events.map((event) => (
            <GroupEventItem
              key={event.id}
              event={event}
              isGroupAdmin={isAdmin}
              onJoinLeave={onJoinLeave}
              onEdit={onEditEvent}
              onDelete={onDeleteEvent}
            />
          ))}
        </ul>
      )}
    </div>
  );
});
GroupEventsTab.propTypes = {
  events: PropTypes.array.isRequired,
  loading: PropTypes.bool.isRequired,
  isAdmin: PropTypes.bool.isRequired,
  onOpenModal: PropTypes.func.isRequired,
  onJoinLeave: PropTypes.func.isRequired,
  onEditEvent: PropTypes.func.isRequired,
  onDeleteEvent: PropTypes.func.isRequired,
};

const GroupRulesTab = memo(function GroupRulesTab({ rules, isAdmin, onEditClick }) {
  return (
    <div className="group-rules-section">
      <h3>Regras do Grupo</h3>
      {rules ? <p>{rules}</p> : <EmptyState title="Sem Regras Definidas" icon={faGavel} />}
      {isAdmin && (
        <button onClick={onEditClick} className="action-button primary-button edit-rules-button">
          <FontAwesomeIcon icon={faEdit} /> Editar Regras
        </button>
      )}
    </div>
  );
});
GroupRulesTab.propTypes = {
  rules: PropTypes.string,
  isAdmin: PropTypes.bool.isRequired,
  onEditClick: PropTypes.func.isRequired,
};

const GroupMealPlanCard = memo(function GroupMealPlanCard({ plan, onNavigate }) {
  return (
    <li className="meal-plan-list-item" onClick={() => onNavigate(plan.id)}>
      <h4>{plan.name}</h4>
      <p>{plan.recipes_count || 0} receitas</p>
    </li>
  );
});
GroupMealPlanCard.propTypes = { plan: PropTypes.object.isRequired, onNavigate: PropTypes.func.isRequired };

const GroupShoppingListCard = memo(function GroupShoppingListCard({ list, onNavigate }) {
  return (
    <li className="shopping-list-list-item" onClick={() => onNavigate(list.id)}>
      <h4>{list.name}</h4>
      <p>{list.items_count || 0} itens</p>
    </li>
  );
});
GroupShoppingListCard.propTypes = { list: PropTypes.object.isRequired, onNavigate: PropTypes.func.isRequired };

const GroupMealPlansTab = memo(function GroupMealPlansTab({ plans, loading, isAdmin, onOpenModal, onNavigate }) {
  return (
    <div className="group-meal-plans-section">
      <h3>Planos de Refeição</h3>
      {isAdmin && (
        <button onClick={onOpenModal} className="action-button primary-button">
          <FontAwesomeIcon icon={faPlus} /> Criar Plano
        </button>
      )}
      {loading ? (
        <LoadingSpinner />
      ) : plans.length === 0 ? (
        <EmptyState title="Nenhum Plano" />
      ) : (
        <ul className="meal-plan-list">
          {plans.map((plan) => (
            <GroupMealPlanCard key={plan.id} plan={plan} onNavigate={onNavigate} />
          ))}
        </ul>
      )}
    </div>
  );
});
GroupMealPlansTab.propTypes = {
  plans: PropTypes.array.isRequired,
  loading: PropTypes.bool.isRequired,
  isAdmin: PropTypes.bool.isRequired,
  onOpenModal: PropTypes.func.isRequired,
  onNavigate: PropTypes.func.isRequired,
};

const GroupShoppingListsTab = memo(function GroupShoppingListsTab({
  lists,
  loading,
  isAdmin,
  onOpenModal,
  onNavigate,
}) {
  return (
    <div className="group-shopping-lists-section">
      <h3>Listas de Compras</h3>
      {isAdmin && (
        <button onClick={onOpenModal} className="action-button primary-button">
          <FontAwesomeIcon icon={faPlus} /> Criar Lista
        </button>
      )}
      {loading ? (
        <LoadingSpinner />
      ) : lists.length === 0 ? (
        <EmptyState title="Nenhuma Lista" />
      ) : (
        <ul className="shopping-list-list">
          {lists.map((list) => (
            <GroupShoppingListCard key={list.id} list={list} onNavigate={onNavigate} />
          ))}
        </ul>
      )}
    </div>
  );
});
GroupShoppingListsTab.propTypes = {
  lists: PropTypes.array.isRequired,
  loading: PropTypes.bool.isRequired,
  isAdmin: PropTypes.bool.isRequired,
  onOpenModal: PropTypes.func.isRequired,
  onNavigate: PropTypes.func.isRequired,
};

/* =========================
   Modal de Evento (local)
========================= */
const CreateEditGroupEventModal = ({ group, event, onClose, onSave, showToast }) => {
  const [title, setTitle] = useState(event?.title || '');
  const [description, setDescription] = useState(event?.description || '');
  const [startTime, setStartTime] = useState(
    event?.start_time ? new Date(event.start_time).toISOString().slice(0, 16) : ''
  );
  const [endTime, setEndTime] = useState(
    event?.end_time ? new Date(event.end_time).toISOString().slice(0, 16) : ''
  );
  const [location, setLocation] = useState(event?.location || '');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      await onSave({ title, description, start_time: startTime, end_time: endTime, location });
      onClose();
    } catch (err) {
      showToast(parseErrorMessage(err), 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="modal-content create-edit-event-modal">
        <button onClick={onClose} className="close-modal-button">
          <FontAwesomeIcon icon={faTimes} />
        </button>
        <h3>{event ? 'Editar Evento' : 'Criar Novo Evento'}</h3>
        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label htmlFor="event-title">Título do Evento</label>
            <input
              id="event-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </div>
          <div className="form-group">
            <label htmlFor="event-desc">Descrição</label>
            <textarea
              id="event-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows="3"
            ></textarea>
          </div>
          <div className="form-group">
            <label htmlFor="event-start">Início</label>
            <input
              id="event-start"
              type="datetime-local"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              required
            />
          </div>
          <div className="form-group">
            <label htmlFor="event-end">Fim</label>
            <input
              id="event-end"
              type="datetime-local"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              required
            />
          </div>
            <div className="form-group">
            <label htmlFor="event-location">Local (Endereço ou Link)</label>
            <input
              id="event-location"
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
            />
          </div>
          <button type="submit" className="primary-button" disabled={loading}>
            {loading ? 'Salvando...' : 'Salvar Evento'}
          </button>
        </form>
      </div>
    </div>
  );
};
CreateEditGroupEventModal.propTypes = {
  group: PropTypes.object,
  event: PropTypes.object,
  onClose: PropTypes.func.isRequired,
  onSave: PropTypes.func.isRequired,
  showToast: PropTypes.func.isRequired,
};

/* =========================
   Componente Principal
========================= */
const GroupDetailPage = forwardRef(function GroupDetailPage(props, ref) {
  const { groupId } = useParams();
  const navigate = useNavigate();
  const { user: authUser } = useAuth();
  const { showToast, onNavigateToProfile, onNavigateToMealPlan, onNavigateToShoppingList } =
    useInteraction();

  const [state, setState] = useState({
    group: null,
    error: null,
    groupPosts: [],
    groupEvents: [],
    membershipRequests: [],
    groupMealPlans: [],
    groupShoppingLists: [],
    activeTab: 'posts',
    userGroupStatus: 'loading',
    loading: {
      details: true,
      posts: false,
      events: false,
      requests: false,
      mealPlans: false,
      shoppingLists: false,
      action: false,
    },
  });
  const [uiState, setUiState] = useState({
    showCreatePostForm: null,
    editingPost: null,
    showEditGroupModal: false,
    showCreateEditEventModal: false,
    editingEvent: null,
    showCreateMealPlanModal: false,
    showCreateShoppingListModal: false,
  });

  const mountedRef = useRef(true);
  const abortRefs = useRef({});

  const {
    group,
    error,
    activeTab,
    userGroupStatus,
    loading,
    groupPosts,
    groupEvents,
    membershipRequests,
    groupMealPlans,
    groupShoppingLists,
  } = state;

  const permissions = useGroupPermissions(group, authUser);

  const setLoading = (key, value) =>
    setState((prev) => ({ ...prev, loading: { ...prev.loading, [key]: value } }));
  const setActionLoading = (value) => setLoading('action', value);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      // aborta requisições pendentes
      Object.values(abortRefs.current).forEach((ctl) => {
        try {
          ctl.abort();
        } catch {}
      });
    };
  }, []);

  const fetchData = useCallback(
    async (tabToFetch) => {
      if (!groupId || !authUser) return;

      // controla abort
      const ctl = new AbortController();
      const key = `__${tabToFetch}`;
      abortRefs.current[key] = ctl;

      const safeSet = (fn) => {
        if (mountedRef.current && !ctl.signal.aborted) {
          setState(fn);
        }
      };
      const safeSetLoading = (val) => {
        if (mountedRef.current && !ctl.signal.aborted) {
          setLoading(tabToFetch, val);
        }
      };

      safeSetLoading(true);
      try {
        let data;
        switch (tabToFetch) {
          case 'details': {
            data = await apiService.groups.fetchDetail(groupId);
            // Calcula status a partir do payload
            const computedStatus = computeUserGroupStatus(data, authUser);
            safeSet((prev) => ({ ...prev, group: data, userGroupStatus: computedStatus }));
            break;
          }
          case 'posts': {
            // decide permissão com dados atuais de state
            const canSee = (group && (!group.is_private || computeUserGroupStatus(group, authUser) === 'member'));
            if (!canSee) break;

            const [pubs, recs] = await Promise.all([
              apiService.publicacoes.fetchList(`group_id=${groupId}`),
              apiService.receitas.fetchList(`group_id=${groupId}`),
            ]);

            const mapped = [
              ...(pubs.results || []).map((p) => ({
                ...p,
                type: 'publicacao',
                date_sort: p.data_publicacao,
              })),
              ...(recs.results || []).map((r) => ({
                ...r,
                type: 'receita',
                date_sort: r.data_criacao,
              })),
            ];

            // ✅ Filtro defensivo: apenas conteúdos vinculados a ESTE grupo (aceitando todos os alias)
            const sortedPosts = mapped.sort((a, b) => new Date(b.date_sort) - new Date(a.date_sort));

              safeSet((prev) => ({ ...prev, groupPosts: sortedPosts }));
            break;
          }
          case 'events': {
            data = await apiService.groups.fetchEvents(groupId);
            safeSet((prev) => ({ ...prev, groupEvents: data || [] }));
            break;
          }
          case 'requests': {
            // Apenas admins/creator podem ver
            if (!permissions.isAdmin) break;
            data = await apiService.groups.fetchMembershipRequests(groupId);
            safeSet((prev) => ({ ...prev, membershipRequests: data || [] }));
            break;
          }
          case 'meal_plans': {
            data = await apiService.groups.fetchGroupMealPlans(groupId);
            safeSet((prev) => ({ ...prev, groupMealPlans: data.results || [] }));
            break;
          }
          case 'shopping_lists': {
            data = await apiService.groups.fetchGroupShoppingLists(groupId);
            safeSet((prev) => ({ ...prev, groupShoppingLists: data.results || [] }));
            break;
          }
          default:
            break;
        }
      } catch (err) {
        if (ctl.signal.aborted) return;
        const errorMessage = parseErrorMessage(err);
        safeSet((prev) => ({
          ...prev,
          error: `Erro ao carregar ${tabToFetch}: ${errorMessage}`,
        }));
        // feedback genérico
        showToast(`Erro ao carregar dados do grupo.`, 'error');
      } finally {
        safeSetLoading(false);
      }
    },
    [groupId, authUser, group, permissions.isAdmin, showToast]
  );

  // carrega detalhes ao montar/trocar id
  useEffect(() => {
    fetchData('details');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupId]);

  // carrega conteúdo da aba quando trocar de aba / quando grupo carregado
  useEffect(() => {
    if (group) fetchData(activeTab);
  }, [activeTab, group, fetchData]);

  useImperativeHandle(ref, () => ({
    refreshData: () => {
      fetchData('details');
      fetchData(activeTab);
    },
  }));

  const handleApiAction = useCallback(
    async (actionName, apiFunc, ...args) => {
      setActionLoading(true);
      try {
        const result = await apiFunc(...args);
        showToast(`${actionName} com sucesso!`, 'success');
        // Recalcula detalhes & aba atual
        fetchData('details');
        fetchData(activeTab);
        return result;
      } catch (err) {
        showToast(
          `Erro ao ${actionName.toLowerCase()}: ${parseErrorMessage(err)}`,
          'error'
        );
        throw err;
      } finally {
        setActionLoading(false);
      }
    },
    [fetchData, activeTab, showToast]
  );

  // Handlers (posts/receitas no GRUPO)
  const handleCreatePost = (postData, type) => {
    const payload = ensureGroupInFormData(postData, groupId);
    return handleApiAction(
      `criar ${type}`,
      type === 'publicacao' ? apiService.publicacoes.create : apiService.receitas.create,
      payload
    ).then(() => setUiState((p) => ({ ...p, showCreatePostForm: null })));
  };

  const handleEditPost = (postId, postData, type) => {
    // Em updates geralmente o backend não exige reenviar o group, mas não faz mal manter.
    const payload = ensureGroupInFormData(postData, groupId);
    return handleApiAction(
      `editar ${type}`,
      type === 'publicacao' ? apiService.publicacoes.update : apiService.receitas.update,
      postId,
      payload
    ).then(() =>
      setUiState((p) => ({ ...p, showCreatePostForm: null, editingPost: null }))
    );
  };

  const handleDeletePost = (postId, type) =>
    window.confirm('Tem certeza?') &&
    handleApiAction(
      `excluir ${type}`,
      type === 'publicacao' ? apiService.publicacoes.delete : apiService.receitas.delete,
      postId
    );

  const handleUpdateGroup = (formData) =>
    handleApiAction('atualizar grupo', apiService.groups.update, groupId, formData).then(
      () => setUiState((p) => ({ ...p, showEditGroupModal: false }))
    );

  const handleProcessRequest = (reqId, action) =>
    handleApiAction('processar solicitação', apiService.groups.processJoinRequest, groupId, reqId, action);

  const handleRemoveMember = (memberId) =>
    handleApiAction('remover membro', apiService.groups.removeMember, groupId, memberId);

  const handleChangeRole = (memberId, role) =>
    handleApiAction('mudar papel', apiService.groups.updateMemberRole, groupId, memberId, role);

  const handleJoinRequest = () =>
    handleApiAction('enviar solicitação', apiService.groups.sendJoinRequest, groupId).then(() => {
      // Reflete na UI imediatamente
      setState((prev) => ({ ...prev, userGroupStatus: 'pending' }));
    });

  const handleJoinPublic = () =>
    handleApiAction('entrar no grupo', apiService.groups.addMember, groupId, authUser.id).then(
      () => setState((prev) => ({ ...prev, userGroupStatus: 'member' }))
    );

  const handleLeave = () =>
    handleApiAction('sair do grupo', apiService.groups.removeMember, groupId, authUser.id).then(
      () => navigate('/groups')
    );

  const handleCreateUpdateEvent = (eventData) =>
    uiState.editingEvent
      ? handleApiAction(
          'atualizar evento',
          apiService.groups.updateEvent,
          groupId,
          uiState.editingEvent.id,
          eventData
        )
      : handleApiAction('criar evento', apiService.groups.createEvent, groupId, eventData);

  const handleDeleteEvent = (eventId) =>
    window.confirm('Excluir este evento?') &&
    handleApiAction('excluir evento', apiService.groups.deleteEvent, groupId, eventId);

  const handleJoinLeaveEvent = (eventId, action) =>
    handleApiAction(`${action} do evento`, apiService.groups.joinLeaveEvent, groupId, eventId, action);

  const handleCreateMealPlan = (planData) =>
    handleApiAction('criar plano de refeição', apiService.mealPlans.create, {
      ...planData,
      group: groupId,
    }).then(() => setUiState((p) => ({ ...p, showCreateMealPlanModal: false })));

  const handleCreateShoppingList = (listData) =>
    handleApiAction('criar lista de compras', apiService.shoppingLists.create, {
      ...listData,
      group: groupId,
    }).then(() => setUiState((p) => ({ ...p, showCreateShoppingListModal: false })));

  if (loading.details)
    return (
      <div className="main-middle">
        <LoadingSpinner text="Carregando detalhes do grupo..." />
      </div>
    );

  if (error && !group)
    return (
      <div className="main-middle">
        <ErrorMessage
          title="Erro no Grupo"
          message={error}
          onRetry={() => fetchData('details')}
        />
      </div>
    );

  if (!group) return <div className="main-middle"><EmptyState title="Grupo não encontrado" icon={faUsers} /></div>;

  return (
    <div className="main-container-single-column">
      <div className="group-detail-page-container">
        <GroupHeader
          group={group}
          userGroupStatus={userGroupStatus}
          permissions={permissions}
          onEditClick={() => setUiState((p) => ({ ...p, showEditGroupModal: true }))}
          onLeaveGroup={handleLeave}
          onJoinRequest={handleJoinRequest}
          onJoinPublicGroup={handleJoinPublic}
          onNavigateToProfile={onNavigateToProfile}
        />

        <div className="group-tabs">
          {group.tipo_grupo === 'comunidade' && (permissions.isMember || !group.is_private) ? (
            <>
              <button
                onClick={() => setState((p) => ({ ...p, activeTab: 'posts' }))}
                className={`tab-button ${activeTab === 'posts' ? 'active' : ''}`}
              >
                Publicações
              </button>
              <button
                onClick={() => setState((p) => ({ ...p, activeTab: 'members' }))}
                className={`tab-button ${activeTab === 'members' ? 'active' : ''}`}
              >
                Membros
              </button>
              <button
                onClick={() => setState((p) => ({ ...p, activeTab: 'events' }))}
                className={`tab-button ${activeTab === 'events' ? 'active' : ''}`}
                title="Eventos do Grupo"
              >
                <FontAwesomeIcon icon={faCalendarCheck} /> Eventos
              </button>
              <button
                onClick={() => setState((p) => ({ ...p, activeTab: 'rules' }))}
                className={`tab-button ${activeTab === 'rules' ? 'active' : ''}`}
              >
                <FontAwesomeIcon icon={faGavel} /> Regras
              </button>

              {permissions.isMember && (
                <>
                  <button
                    onClick={() => setState((p) => ({ ...p, activeTab: 'meal_plans' }))}
                    className={`tab-button ${activeTab === 'meal_plans' ? 'active' : ''}`}
                  >
                    <FontAwesomeIcon icon={faCalendarDays} /> Planos
                  </button>
                  <button
                    onClick={() => setState((p) => ({ ...p, activeTab: 'shopping_lists' }))}
                    className={`tab-button ${activeTab === 'shopping_lists' ? 'active' : ''}`}
                  >
                    <FontAwesomeIcon icon={faShoppingCart} /> Listas
                  </button>
                </>
              )}

              {permissions.isAdmin && (
                <button
                  onClick={() => setState((p) => ({ ...p, activeTab: 'requests' }))}
                  className={`tab-button ${activeTab === 'requests' ? 'active' : ''}`}
                >
                  Solicitações ({membershipRequests.length})
                </button>
              )}
            </>
          ) : (
            <p className="info-message">
              Apenas membros podem ver o conteúdo deste grupo privado.
            </p>
          )}
        </div>

        <div className="tab-content">
          {activeTab === 'posts' && (
            <GroupPostsTab
              group={group}
              loading={loading.posts}
              posts={groupPosts}
              canPost={permissions.canPost}
              onOpenForm={(type, post) =>
                setUiState((p) => ({ ...p, showCreatePostForm: type, editingPost: post }))
              }
              showForm={uiState.showCreatePostForm}
              editingPost={uiState.editingPost}
              onCancelForm={() =>
                setUiState((p) => ({ ...p, showCreatePostForm: null, editingPost: null }))
              }
              onSavePost={(data) => handleCreatePost(data, 'publicacao')}
              onSaveRecipe={(data) => handleCreatePost(data, 'receita')}
              onEditPost={(id, data) => handleEditPost(id, data, 'publicacao')}
              onEditRecipe={(id, data) => handleEditPost(id, data, 'receita')}
              onDeletePost={handleDeletePost}
            />
          )}

          {activeTab === 'members' && (
            <GroupMembersTab
              members={group.group_members || []}
              isAdmin={permissions.isAdmin}
              isCreator={permissions.isCreator}
              currentUserId={authUser.id}
              onChangeRole={handleChangeRole}
              onRemoveMember={handleRemoveMember}
              onNavigateToProfile={onNavigateToProfile}
            />
          )}

          {activeTab === 'requests' && permissions.isAdmin && (
            <GroupRequestsTab
              requests={membershipRequests}
              loading={loading.requests}
              onProcessRequest={handleProcessRequest}
              onNavigateToProfile={onNavigateToProfile}
            />
          )}

          {activeTab === 'events' && (
            <GroupEventsTab
              events={groupEvents}
              loading={loading.events}
              isAdmin={permissions.isAdmin}
              onOpenModal={(event) =>
                setUiState((p) => ({ ...p, showCreateEditEventModal: true, editingEvent: event }))
              }
              onJoinLeave={handleJoinLeaveEvent}
              onEditEvent={(event) =>
                setUiState((p) => ({ ...p, showCreateEditEventModal: true, editingEvent: event }))
              }
              onDeleteEvent={handleDeleteEvent}
            />
          )}

          {activeTab === 'rules' && (
            <GroupRulesTab
              rules={group.rules}
              isAdmin={permissions.isAdmin}
              onEditClick={() => setUiState((p) => ({ ...p, showEditGroupModal: true }))}
            />
          )}

          {activeTab === 'meal_plans' && (
            <GroupMealPlansTab
              plans={groupMealPlans}
              loading={loading.mealPlans}
              isAdmin={permissions.isAdmin}
              onOpenModal={() => setUiState((p) => ({ ...p, showCreateMealPlanModal: true }))}
              onNavigate={onNavigateToMealPlan}
            />
          )}

          {activeTab === 'shopping_lists' && (
            <GroupShoppingListsTab
              lists={groupShoppingLists}
              loading={loading.shoppingLists}
              isAdmin={permissions.isAdmin}
              onOpenModal={() =>
                setUiState((p) => ({ ...p, showCreateShoppingListModal: true }))
              }
              onNavigate={onNavigateToShoppingList}
            />
          )}
        </div>
      </div>

      {uiState.showEditGroupModal && (
        <GroupEditModal
          group={group}
          currentUser={authUser}
          onClose={() => setUiState((p) => ({ ...p, showEditGroupModal: false }))}
          onUpdateGroup={handleUpdateGroup}
          showToast={showToast}
        />
      )}

      {uiState.showCreateEditEventModal && (
        <CreateEditGroupEventModal
          group={group}
          event={uiState.editingEvent}
          onClose={() =>
            setUiState((p) => ({ ...p, showCreateEditEventModal: false, editingEvent: null }))
          }
          onSave={handleCreateUpdateEvent}
          showToast={showToast}
        />
      )}

      {uiState.showCreateMealPlanModal && (
        <CreateEditMealPlanModal
          currentUser={authUser}
          onClose={() => setUiState((p) => ({ ...p, showCreateMealPlanModal: false }))}
          onSave={handleCreateMealPlan}
          showToast={showToast}
        />
      )}

      {uiState.showCreateShoppingListModal && (
        <CreateEditShoppingListModal
          currentUser={authUser}
          onClose={() => setUiState((p) => ({ ...p, showCreateShoppingListModal: false }))}
          onSave={handleCreateShoppingList}
          showToast={showToast}
        />
      )}
    </div>
  );
});

GroupDetailPage.displayName = 'GroupDetailPage';
GroupDetailPage.propTypes = {};

export default GroupDetailPage;