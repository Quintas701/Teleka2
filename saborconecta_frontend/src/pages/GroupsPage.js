// saborconecta_project/saborconecta_frontend/src/pages/GroupsPage.js

import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { apiService } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import LoadingSpinner from '../components/LoadingSpinner';
import ErrorMessage from '../components/ErrorMessage';
import EmptyState from '../components/EmptyState';
import CreateGroupModal from '../CreateGroupModal';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faUsers, faSearch, faPlus, faLayerGroup, faGlobe, faUserPlus, faLock, faHourglassHalf
} from '@fortawesome/free-solid-svg-icons';
import PropTypes from 'prop-types';
import { parseErrorMessage } from '../utils/errorParser';
import { useInteraction } from '../context/InteractionContext';

function GroupsPage({ currentUser }) {
  const { onNavigateToGroup, showToast } = useInteraction();
  const { user: authUser } = useAuth();

  const [myGroups, setMyGroups] = useState([]);
  const [suggestedGroups, setSuggestedGroups] = useState([]);
  const [searchResults, setSearchResults] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingSearch, setLoadingSearch] = useState(false);
  const [error, setError] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [showCreateGroupModal, setShowCreateGroupModal] = useState(false);
  const [activeTab, setActiveTab] = useState('my_groups');

  const getStatusIcon = useCallback((group) => {
    return group.is_private ? faLock : faGlobe;
  }, []);

  const fetchMyGroups = useCallback(async () => {
    if (!authUser?.id) {
      setMyGroups([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await apiService.users.getMyGroups(authUser.id);
      const myCommunityGroups = (data.results || []).filter(group => group.tipo_grupo === 'comunidade');
      setMyGroups(myCommunityGroups);
    } catch (err) {
      console.error('Erro ao carregar meus grupos:', err);
      const errorMessage = parseErrorMessage(err);
      setError(`Não foi possível carregar seus grupos: ${errorMessage}`);
      showToast('Não foi possível carregar seus grupos.', 'error');
      setMyGroups([]);
    } finally {
      setLoading(false);
    }
  }, [authUser?.id, showToast]);

  const fetchSuggestedGroups = useCallback(async () => {
    if (!authUser?.id) return;
    setLoading(true);
    setError(null);
    try {
      const allGroups = await apiService.groups.fetchList('tipo_grupo=comunidade');
      const fetchedGroups = allGroups.results || [];

      const myGroupIds = new Set(myGroups.map(group => group.id));
      const filteredSuggested = [];

      for (const group of fetchedGroups) {
        if (!myGroupIds.has(group.id)) {
          if (group.is_private) {
            const requestsData = await apiService.groups.fetchMembershipRequests(group.id);
            const pending = requestsData.results?.some(
              req => req.user_info?.id === authUser.id && !req.is_approved && !req.is_rejected
            ) ?? false;
            filteredSuggested.push({ ...group, user_has_pending_request: pending });
          } else {
            filteredSuggested.push({ ...group, user_has_pending_request: false });
          }
        }
      }
      setSuggestedGroups(filteredSuggested.slice(0, 10));
    } catch (err) {
      console.error('Erro ao carregar sugestões de grupos:', err);
      showToast('Não foi possível carregar sugestões de grupos.', 'error');
    } finally {
      setLoading(false);
    }
  }, [authUser?.id, showToast, myGroups]);

  const handleSearchGroups = useCallback(async (query) => {
    if (!query.trim()) {
      setSearchResults([]);
      return;
    }
    setLoadingSearch(true);
    setError(null);
    try {
      const results = await apiService.search.searchContent(query, 'grupo', 'tipo_grupo=comunidade');
      const fetchedResults = results.results || [];

      const myGroupIds = new Set(myGroups.map(group => group.id));
      const processedResults = [];

      for (const group of fetchedResults) {
        if (!myGroupIds.has(group.id)) {
          if (group.is_private && authUser?.id) {
            const requestsData = await apiService.groups.fetchMembershipRequests(group.id);
            const hasPending = requestsData.results?.some(
              req => req.user_info?.id === authUser.id && !req.is_approved && !req.is_rejected
            ) ?? false;
            processedResults.push({ ...group, user_has_pending_request: hasPending });
          } else {
            processedResults.push({ ...group, user_has_pending_request: false });
          }
        }
      }
      setSearchResults(processedResults);
    } catch (err) {
      console.error('Erro ao pesquisar grupos:', err);
      const errorMessage = parseErrorMessage(err);
      setError(`Erro ao pesquisar grupos: ${errorMessage}`);
      showToast('Erro ao pesquisar grupos.', 'error');
    } finally {
      setLoadingSearch(false);
    }
  }, [authUser?.id, showToast, myGroups]);

  useEffect(() => {
    if (authUser?.id) {
      fetchMyGroups();
    } else if (!authUser) {
      setLoading(false);
      setMyGroups([]);
    }
  }, [authUser, fetchMyGroups]);

  useEffect(() => {
    if (!authUser?.id) return;
    if (activeTab === 'discover') {
      fetchSuggestedGroups();
    } else if (activeTab === 'search') {
      handleSearchGroups(searchTerm);
    }
  }, [activeTab, searchTerm, authUser, fetchSuggestedGroups, handleSearchGroups]);

  const handleCreateGroup = useCallback(async (groupData) => {
    if (!authUser?.token) {
      showToast('Precisa estar logado para criar grupo.', 'info');
      return;
    }
    try {
      const data = await apiService.groups.create(groupData);
      showToast(`Grupo de comunidade "${groupData.name}" criado com sucesso!`, 'success');
      setShowCreateGroupModal(false);
      setActiveTab('my_groups');
      await fetchMyGroups();
      // navegação programática após criação
      onNavigateToGroup(data.id);
    } catch (err) {
      const errorMessage = parseErrorMessage(err);
      showToast(`Não foi possível criar o grupo: ${errorMessage}`, 'error');
      throw err;
    }
  }, [authUser, onNavigateToGroup, showToast, fetchMyGroups]);

  const handleSendJoinRequest = useCallback(async (groupIdToRequest) => {
    if (!authUser?.token) {
      showToast('Você precisa estar logado para solicitar adesão.', 'info');
      return;
    }
    try {
      await apiService.groups.sendJoinRequest(groupIdToRequest);
      showToast('Solicitação de adesão enviada!', 'success');
      if (activeTab === 'discover') {
        fetchSuggestedGroups();
      } else if (activeTab === 'search') {
        handleSearchGroups(searchTerm);
      }
    } catch (err) {
      const errorMessage = parseErrorMessage(err);
      showToast(`Não foi possível enviar a solicitação: ${errorMessage}`, 'error');
    }
  }, [authUser, showToast, activeTab, fetchSuggestedGroups, handleSearchGroups, searchTerm]);

  if (!authUser) {
    return (
      <div className="main-middle">
        <EmptyState
          icon={faUsers}
          title="Acesso Restrito"
          message="Faça login para visualizar e gerir os seus grupos."
        />
      </div>
    );
  }

  if (loading && activeTab === 'my_groups') {
    return (
      <div className="main-middle">
        <LoadingSpinner text="Carregando seus grupos..." />
      </div>
    );
  }

  if (error) {
    return (
      <div className="main-middle">
        <ErrorMessage title="Erro" message={error} onRetry={fetchMyGroups} />
      </div>
    );
  }

  return (
    <div className="main-container-single-column">
      <div className="groups-page-container">
        <div className="groups-header">
          <h2>Grupos de Comunidade</h2>
          <button
            onClick={() => setShowCreateGroupModal(true)}
            className="action-button create-group-button"
          >
            <FontAwesomeIcon icon={faPlus} /> Criar Grupo
          </button>
        </div>

        <div className="group-tabs-nav">
          <button
            onClick={() => setActiveTab('my_groups')}
            className={`tab-button ${activeTab === 'my_groups' ? 'active' : ''}`}
          >
            <FontAwesomeIcon icon={faUsers} /> Seus Grupos
          </button>
          <button
            onClick={() => setActiveTab('discover')}
            className={`tab-button ${activeTab === 'discover' ? 'active' : ''}`}
          >
            <FontAwesomeIcon icon={faGlobe} /> Descobrir
          </button>
          <button
            onClick={() => setActiveTab('search')}
            className={`tab-button ${activeTab === 'search' ? 'active' : ''}`}
          >
            <FontAwesomeIcon icon={faSearch} /> Pesquisar
          </button>
        </div>

        <div className="tab-content">
          {activeTab === 'my_groups' && (
            <div className="my-groups-section">
              {myGroups.length === 0 && !loading ? (
                <EmptyState
                  icon={faLayerGroup}
                  title="Você não pertence a um grupo"
                  message="Crie seu primeiro grupo ou explore para encontrar um!"
                  actionText="Criar Grupo"
                  onAction={() => setShowCreateGroupModal(true)}
                />
              ) : (
                <ul className="group-list">
                  {myGroups.map(group => (
                    <li key={group.id} className="group-list-item">
                      <Link to={`/groups/${group.id}`} className="group-list-item-link">
                        <img
                          src={
                            group.photo_url ||
                            `https://placehold.co/50x50/cccccc/FFFFFF?text=${group.name?.charAt(0)?.toUpperCase() || 'G'}`
                          }
                          alt={group.name || 'Grupo'}
                          className="group-avatar"
                        />
                        <div className="group-info">
                          <span className="group-name">{group.name}</span>
                          <span className="group-members-count">{group.members_count || 0} membros</span>
                          <span className="group-type-status">
                            <FontAwesomeIcon icon={getStatusIcon(group)} /> {group.is_private ? 'Privado' : 'Público'}
                          </span>
                        </div>
                        <span className="view-group-button">Ver Grupo</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {activeTab === 'discover' && (
            <div className="discover-groups-section">
              <h3>Grupos Sugeridos</h3>
              {loading ? (
                <LoadingSpinner text="Carregando sugestões..." />
              ) : suggestedGroups.length === 0 ? (
                <EmptyState
                  icon={faGlobe}
                  title="Nenhuma sugestão de grupo"
                  message="Não encontramos sugestões de grupos para você no momento."
                />
              ) : (
                <ul className="group-list">
                  {suggestedGroups.map(group => (
                    <li key={group.id} className="group-list-item">
                      <img
                        src={
                          group.photo_url ||
                          `https://placehold.co/50x50/cccccc/FFFFFF?text=${group.name?.charAt(0)?.toUpperCase() || 'G'}`
                        }
                        alt={group.name || 'Grupo'}
                        className="group-avatar"
                      />
                      <div className="group-info">
                        <span className="group-name">{group.name}</span>
                        <span className="group-members-count">{group.members_count || 0} membros</span>
                        <span className="group-type-status">
                          <FontAwesomeIcon icon={getStatusIcon(group)} /> {group.is_private ? 'Privado' : 'Público'}
                        </span>
                        <span className="group-description">
                          {group.description?.substring(0, 50) || 'Sem descrição.'}...
                        </span>
                      </div>

                      {group.is_private ? (
                        group.user_has_pending_request ? (
                          <button disabled className="action-button secondary-button">
                            <FontAwesomeIcon icon={faHourglassHalf} /> Solicitar
                          </button>
                        ) : (
                          <button
                            onClick={() => handleSendJoinRequest(group.id)}
                            className="action-button join-group-button"
                          >
                            <FontAwesomeIcon icon={faUserPlus} /> Solicitar Adesão
                          </button>
                        )
                      ) : (
                        <Link to={`/groups/${group.id}`} className="action-button view-group-button">
                          Ver Grupo
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {activeTab === 'search' && (
            <div className="search-groups-section">
              <div className="search-input-container">
                <input
                  type="text"
                  placeholder="Pesquisar todos os grupos..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="search-input-full-width"
                />
              </div>
              {loadingSearch ? (
                <LoadingSpinner text="Pesquisando grupos..." />
              ) : searchResults.length === 0 && searchTerm.length > 0 ? (
                <EmptyState
                  icon={faSearch}
                  title="Nenhum grupo encontrado"
                  message={`Nenhum grupo corresponde a "${searchTerm}".`}
                />
              ) : searchResults.length > 0 && (
                <ul className="group-list">
                  {searchResults.map(group => (
                    <li key={group.id} className="group-list-item">
                      <img
                        src={
                          group.photo_url ||
                          `https://placehold.co/50x50/cccccc/FFFFFF?text=${group.name?.charAt(0)?.toUpperCase() || 'G'}`
                        }
                        alt={group.name || 'Grupo'}
                        className="group-avatar"
                      />
                      <div className="group-info">
                        <span className="group-name">{group.name}</span>
                        <span className="group-members-count">{group.members_count || 0} membros</span>
                        <span className="group-type-status">
                          <FontAwesomeIcon icon={getStatusIcon(group)} /> {group.is_private ? 'Privado' : 'Público'}
                        </span>
                        <span className="group-description">
                          {group.description?.substring(0, 50) || 'Sem descrição.'}...
                        </span>
                      </div>

                      {group.is_private ? (
                        group.user_has_pending_request ? (
                          <button disabled className="action-button secondary-button">
                            <FontAwesomeIcon icon={faHourglassHalf} /> Solicitado
                          </button>
                        ) : (
                          <button
                            onClick={() => handleSendJoinRequest(group.id)}
                            className="action-button join-group-button"
                          >
                            <FontAwesomeIcon icon={faUserPlus} /> Solicitar
                          </button>
                        )
                      ) : (
                        <Link to={`/groups/${group.id}`} className="action-button view-group-button">
                          Ver Grupo
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {showCreateGroupModal && (
          <CreateGroupModal
            currentUser={currentUser}
            onClose={() => setShowCreateGroupModal(false)}
            onCreateGroup={handleCreateGroup}
            showToast={showToast}
          />
        )}
      </div>
    </div>
  );
}

GroupsPage.propTypes = {
  currentUser: PropTypes.object,
};

export default GroupsPage;