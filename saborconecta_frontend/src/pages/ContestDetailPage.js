
/* Substitua as importações no topo de: src/pages/ContestDetailPage.js */
import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { apiService } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import LoadingSpinner from '../components/LoadingSpinner';
import ErrorMessage from '../components/ErrorMessage';
import EmptyState from '../components/EmptyState';
import ContestSubmissionForm from '../components/ContestSubmissionForm';
import ContestSubmissionItem from '../components/ContestSubmissionItem';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
    faTrophy, faCalendarAlt, faHourglassHalf, faCheckCircle, faTimesCircle,
    faPlus, faUsers, faInfoCircle, faClipboardList, faSignInAlt, faSortNumericDown,
    faSortNumericUpAlt, faStar, faGavel, faCrown, faListOl, faDollarSign
} from '@fortawesome/free-solid-svg-icons';
import PropTypes from 'prop-types';
import { parseErrorMessage } from '../utils/errorParser';
import { useInteraction } from '../context/InteractionContext';

function ContestDetailPage({ currentUser }) {
    const { contestId } = useParams();
    const navigate = useNavigate();
    const { user: authUser } = useAuth();
    const { showToast, onNavigateToProfile, onNavigateToGroup, onShowPostDetail } = useInteraction();

    const [contest, setContest] = useState(null);
    const [loadingContest, setLoadingContest] = useState(true);
    const [error, setError] = useState(null);
    const [submissions, setSubmissions] = useState([]);
    const [ranking, setRanking] = useState([]); // NOVO: Estado para o ranking
    const [loadingSubmissions, setLoadingSubmissions] = useState(false);
    const [activeTab, setActiveTab] = useState('submissions');
    const [showSubmissionForm, setShowSubmissionForm] = useState(false);
    
    // ... (outros estados e variáveis derivadas)

    const fetchContestDetails = useCallback(async () => {
        if (!contestId) {
            setError("ID do concurso não fornecido.");
            setLoadingContest(false);
            return;
        }
        setLoadingContest(true);
        setError(null);
        try {
            const data = await apiService.contests.fetchDetail(contestId);
            setContest(data);
        } catch (err) {
            const errorMessage = parseErrorMessage(err);
            setError(`Não foi possível carregar os detalhes do concurso: ${errorMessage}`);
            console.error("Erro ao carregar detalhes do concurso:", err);
            showToast("Não foi possível carregar os detalhes do concurso.", "error");
        } finally {
            setLoadingContest(false);
        }
    }, [contestId, showToast]);

    const fetchSubmissions = useCallback(async () => {
        if (!contestId) return;
        setLoadingSubmissions(true);
        try {
            const data = await apiService.contests.fetchSubmissions(contestId);
            setSubmissions(data.results || []);
        } catch (err) {
            console.error("Erro ao carregar submissões:", err);
            setSubmissions([]);
            showToast("Erro ao carregar submissões do concurso.", "error");
        } finally {
            setLoadingSubmissions(false);
        }
    }, [contestId, showToast]);
    
    // NOVO: Função para buscar o ranking das submissões
    const fetchRanking = useCallback(async () => {
        if (!contestId) return;
        setLoadingSubmissions(true);
        try {
            const data = await apiService.contests.fetchRanking(contestId);
            setRanking(data.results || []);
        } catch (err) {
            console.error("Erro ao carregar ranking:", err);
            setRanking([]);
            showToast("Erro ao carregar o ranking do concurso.", "error");
        } finally {
            setLoadingSubmissions(false);
        }
    }, [contestId, showToast]);


    useEffect(() => {
        fetchContestDetails();
    }, [fetchContestDetails]);

    useEffect(() => {
        if (contest) {
            if (activeTab === 'submissions') {
                fetchSubmissions();
            }
            if (activeTab === 'ranking') { // Chama a função de ranking na aba "Ranking"
                fetchRanking();
            }
        }
    }, [contest, activeTab, fetchSubmissions, fetchRanking]);

    // ... (restante dos handlers)
    
    // Handler para votar, atualiza as submissões e o ranking
    const handleVote = useCallback(async (submissionId) => {
        // ... (lógica de votação existente)
        try {
            await apiService.contests.toggleVote(submissionId);
            showToast("Voto registrado!", "success");
            fetchSubmissions(); // Recarrega submissões para atualizar contagens de voto
            fetchRanking(); // NOVO: Recarrega o ranking também
        } catch (err) {
            // ...
        } finally {
            // ...
        }
    }, [authUser, isContestActive, showToast, fetchSubmissions, fetchRanking]);
    
    // ... (restante do código JSX)
    
    return (
        <div className="main-container-single-column">
            <div className="contest-detail-page-container">
                {/* ... (Header do Concurso) */}

                <div className="contest-tabs-nav">
                    <button onClick={() => setActiveTab('submissions')} className={`tab-button ${activeTab === 'submissions' ? 'active' : ''}`}>
                        <FontAwesomeIcon icon={faClipboardList} /> Submissões
                    </button>
                    {isContestFinished && contest.winning_submission && (
                        <button onClick={() => setActiveTab('winners')} className={`tab-button ${activeTab === 'winners' ? 'active' : ''}`}>
                            <FontAwesomeIcon icon={faCrown} /> Vencedor
                        </button>
                    )}
                    {contest.prizes && contest.prizes.length > 0 && (
                        <button onClick={() => setActiveTab('prizes')} className={`tab-button ${activeTab === 'prizes' ? 'active' : ''}`}>
                            <FontAwesomeIcon icon={faDollarSign} /> Prêmios
                        </button>
                    )}
                    <button onClick={() => setActiveTab('ranking')} className={`tab-button ${activeTab === 'ranking' ? 'active' : ''}`}>
                        <FontAwesomeIcon icon={faListOl} /> Ranking
                    </button> {/* NOVO: Aba de Ranking */}
                    <button onClick={() => setActiveTab('rules')} className={`tab-button ${activeTab === 'rules' ? 'active' : ''}`}>
                        <FontAwesomeIcon icon={faGavel} /> Regras
                    </button>
                </div>

                <div className="tab-content">
                    {/* ... (aba de submissões, vencedores, prêmios, regras) ... */}
                    
                    {/* NOVO: Aba de Ranking */}
                    {activeTab === 'ranking' && (
                        <div className="contest-ranking-section">
                            <h3>Classificação das Submissões</h3>
                            {loadingSubmissions ? (
                                <LoadingSpinner text="Carregando ranking..." />
                            ) : ranking.length === 0 ? (
                                <EmptyState
                                    icon={faTrophy}
                                    title="Nenhuma submissão no ranking"
                                    message="O ranking será exibido quando houver submissões e votos."
                                />
                            ) : (
                                <ul className="ranking-list">
                                    {ranking.map((submission, index) => (
                                        <li key={submission.id} className="ranking-list-item">
                                            <span className="ranking-position">{index + 1}</span>
                                            <ContestSubmissionItem
                                                submission={submission}
                                                currentUser={authUser}
                                                contestStatus={contest.status}
                                                onVote={handleVote}
                                                onNavigateToProfile={onNavigateToProfile}
                                                onShowPostDetail={onShowPostDetail}
                                                showToast={showToast}
                                            />
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

export default ContestDetailPage;