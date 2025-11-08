
// Para: src/pages/LeaderboardPage.js
import React, { useState, useEffect, useCallback } from 'react';
import { apiService } from '../services/api';
import LoadingSpinner from '../components/LoadingSpinner';
import ErrorMessage from '../components/ErrorMessage';
import EmptyState from '../components/EmptyState';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faTrophy, faMapMarkerAlt } from '@fortawesome/free-solid-svg-icons';
import { useInteraction } from '../context/InteractionContext';

// ========================================================================
function LeaderboardPage() {
    const { showToast, onNavigateToProfile } = useInteraction();
    const [leaderboard, setLeaderboard] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [cityFilter, setCityFilter] = useState(''); // Estado para o filtro de cidade

    const fetchLeaderboard = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const data = await apiService.leaderboards.fetchExploradoresLocais(cityFilter);
            setLeaderboard(data || []);
        } catch (err) {
            console.error("Erro ao carregar o ranking:", err);
            setError("Não foi possível carregar o ranking de exploradores.");
            showToast("Erro ao carregar o ranking.", "error");
        } finally {
            setLoading(false);
        }
    }, [cityFilter, showToast]);

    useEffect(() => {
        fetchLeaderboard();
    }, [fetchLeaderboard]);

    return (
        <div className="main-container-single-column">
            <div className="leaderboard-page-container">
                <header className="leaderboard-header">
                    <FontAwesomeIcon icon={faTrophy} size="3x" />
                    <h1>Exploradores Locais</h1>
                    <p>Veja quem mais explora a culinária local!</p>
                </header>

                <div className="leaderboard-filters">
                    <input
                        type="text"
                        placeholder="Filtrar por cidade (ex: Lobito, Benguela)..."
                        value={cityFilter}
                        onChange={(e) => setCityFilter(e.target.value)}
                        className="city-filter-input"
                    />
                </div>

                {loading ? (
                    <LoadingSpinner text="A carregar ranking..." />
                ) : error ? (
                    <ErrorMessage message={error} onRetry={fetchLeaderboard} />
                ) : leaderboard.length === 0 ? (
                    <EmptyState
                        icon={faMapMarkerAlt}
                        title="Ranking Vazio"
                        message={cityFilter ? `Nenhum explorador encontrado para "${cityFilter}".` : "Ninguém fez check-in ainda. Seja o primeiro!"}
                    />
                ) : (
                    <ol className="leaderboard-list">
                        {leaderboard.map((entry, index) => (
                            <li key={entry.user.id} className="leaderboard-item">
                                <span className="rank">{index + 1}</span>
                                <img
                                    src={entry.user.perfil?.avatar_url || 'https://placehold.co/50x50/cccccc/FFFFFF?text=?'}
                                    alt={entry.user.username}
                                    className="user-avatar"
                                    onClick={() => onNavigateToProfile(entry.user.id)}
                                />
                                <div className="user-info" onClick={() => onNavigateToProfile(entry.user.id)}>
                                    <span className="username">{entry.user.nome_completo || entry.user.username}</span>
                                    <span className="location-info">{entry.user.perfil?.cidade || 'Localização não definida'}</span>
                                </div>
                                <div className="check-in-count">
                                    <strong>{entry.check_in_count}</strong>
                                    <span>check-ins</span>
                                </div>
                            </li>
                        ))}
                    </ol>
                )}
            </div>
        </div>
    );
}

export default LeaderboardPage;