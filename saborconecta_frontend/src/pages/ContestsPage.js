// src/pages/ContestsPage.js
import React, { useState, useEffect, useCallback } from 'react';
import PropTypes from 'prop-types';
import { useNavigate } from 'react-router-dom';

import { apiService } from '../services/api';
import { useInteraction } from '../context/InteractionContext';
import { parseErrorMessage } from '../utils/errorParser';

import LoadingSpinner from '../components/LoadingSpinner';
import ErrorMessage from '../components/ErrorMessage';
import EmptyState from '../components/EmptyState';
import ContestCard from '../components/ContestCard';

import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faTrophy } from '@fortawesome/free-solid-svg-icons';

function ContestsPage({ currentUser }) {
  const navigate = useNavigate();
  const { onNavigateToContest, showToast } = useInteraction();

  const [contests, setContests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState('active'); // 'active' | 'upcoming' | 'finished'

  // -------- Permissão: mostrar botão de criar --------
  const canCreateContestGuess =
    !!currentUser &&
    (
      currentUser.is_superuser === true ||
      currentUser.is_staff === true ||
      currentUser.can_create_contests === true ||
      currentUser.permissions?.includes?.('contests.add_contest') ||
      currentUser.permissions?.includes?.('receitas.add_concurso') ||
      currentUser.roles?.some?.(r => ['admin', 'owner', 'creator', 'moderator'].includes(r)) ||
      currentUser.group_memberships?.some?.(m =>
        ['creator', 'admin', 'owner', 'moderator'].includes(m?.role)
      ) ||
      (Array.isArray(currentUser.groups_admin_of) && currentUser.groups_admin_of.length > 0)
    );

  // Fallback: utilizador autenticado vê o botão (backend valida depois)
  const showCreateButton = !!currentUser || canCreateContestGuess;

  useEffect(() => {
    // Útil para diagnosticar se o botão aparece (remover depois)
    // eslint-disable-next-line no-console
    console.debug('ContestsPage perms', {
      hasUser: !!currentUser,
      is_superuser: currentUser?.is_superuser,
      is_staff: currentUser?.is_staff,
      can_create_contests: currentUser?.can_create_contests,
      permissions: currentUser?.permissions,
      roles: currentUser?.roles,
      group_memberships: currentUser?.group_memberships,
      canCreateContestGuess,
      showCreateButton,
    });
  }, [currentUser, canCreateContestGuess, showCreateButton]);

  // -------- Fetch --------
  const fetchContests = useCallback(
    async (statusFilter) => {
      setLoading(true);
      setError(null);
      try {
        const qs = statusFilter ? `status=${statusFilter}` : '';
        const res = await apiService.contests.fetchList(qs);
        const items = Array.isArray(res) ? res : (res?.results ?? []);
        setContests(items);
      } catch (err) {
        const msg = parseErrorMessage(err);
        setError(`Não foi possível carregar os concursos: ${msg}`);
        showToast?.('Erro ao carregar concursos.', 'error');
      } finally {
        setLoading(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    fetchContests(filter);
  }, [filter, fetchContests]);

  // -------- Navegação para criar --------
  const handleCreateContest = useCallback(() => {
    let navigated = false;
    try {
      if (typeof onNavigateToContest === 'function') {
        onNavigateToContest('create');
        navigated = true;
      }
    } catch (_) {
      // ignora
    }
    if (!navigated) {
      // Fallback para rotas comuns de criação (ajuste conforme seu AppRoutes)
      navigate('/contests/create', { replace: false });
    }
  }, [navigate, onNavigateToContest]);

  return (
    <div className="main-container-single-column">
      <div className="contests-page-container">
        <div
          className="contests-header"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            marginBottom: 16,
          }}
        >
          <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            <FontAwesomeIcon icon={faTrophy} />
            Concursos
          </h2>

          {showCreateButton && (
            <button
              type="button"
              className="create-contest-button"
              onClick={handleCreateContest}
              title="Criar um novo concurso"
              data-perm-debug={String(canCreateContestGuess)}
              style={{
                padding: '8px 12px',
                borderRadius: 8,
                border: 'none',
                cursor: 'pointer',
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                background: 'var(--color-primary, #ff6a00)',
                color: '#fff',
              }}
            >
              <FontAwesomeIcon icon={faTrophy} />
              Criar Concurso
            </button>
          )}
        </div>

        {/* Tabs de filtro */}
        <div
          className="filter-tabs"
          style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}
        >
          {[
            { key: 'active', label: 'Ativos' },
            { key: 'upcoming', label: 'Em Breve' },
            { key: 'finished', label: 'Finalizados' },
          ].map(tab => (
            <button
              key={tab.key}
              className={`tab-btn ${filter === tab.key ? 'active' : ''}`}
              aria-pressed={filter === tab.key}
              onClick={() => setFilter(tab.key)}
              style={{
                padding: '6px 10px',
                borderRadius: 8,
                border: '1px solid var(--color-border, #ddd)',
                background: filter === tab.key ? 'var(--color-secondary, #333)' : '#fff',
                color: filter === tab.key ? '#fff' : 'inherit',
                cursor: 'pointer',
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Lista / estados */}
        {loading ? (
          <LoadingSpinner text="A carregar concursos..." />
        ) : error ? (
          <ErrorMessage
            title="Erro ao Carregar"
            message={error}
            onRetry={() => fetchContests(filter)}
          />
        ) : contests.length === 0 ? (
          <EmptyState
            title="Nenhum Concurso Encontrado"
            message={`Não há concursos com o status "${filter}" no momento.`}
            icon={faTrophy}
          />
        ) : (
          <div
            className="contests-grid"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
              gap: 16,
            }}
          >
            {contests.map(contest => (
              <ContestCard
                key={contest.id}
                contest={contest}
                onNavigateToContest={onNavigateToContest}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

ContestsPage.propTypes = {
  currentUser: PropTypes.object,
};

export default ContestsPage;


