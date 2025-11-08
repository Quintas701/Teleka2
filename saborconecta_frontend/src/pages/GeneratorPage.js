
// Para: src/pages/GeneratorPage.js
import React, { useState, useCallback, useEffect } from 'react';
import { apiService } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import LoadingSpinner from '../components/LoadingSpinner';
import ErrorMessage from '../components/ErrorMessage';
import EmptyState from '../components/EmptyState';
import PropTypes from 'prop-types';
import { parseErrorMessage } from '../utils/errorParser';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faMagic, faClipboardList, faImage, faHistory, faUtensils } from '@fortawesome/free-solid-svg-icons';
import { useInteraction } from '../context/InteractionContext';

// ========================================================================
function GeneratorPage({ currentUser }) {
    const { showToast } = useInteraction();
    const { user: authUser } = useAuth();

    const [ingredients, setIngredients] = useState('');
    const [generatedRecipe, setGeneratedRecipe] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [activeTab, setActiveTab] = useState('generate'); // 'generate', 'history'
    const [history, setHistory] = useState([]);
    const [loadingHistory, setLoadingHistory] = useState(false);
    const [historyError, setHistoryError] = useState(null);

    const handleGenerateRecipe = useCallback(async (e) => {
        e.preventDefault();
        if (!ingredients.trim()) {
            showToast("Por favor, insira a lista de ingredientes.", "info");
            return;
        }

        setLoading(true);
        setError(null);
        setGeneratedRecipe(null);

        try {
            const data = await apiService.aiGenerator.generateRecipe({ ingredientes: ingredients });
            setGeneratedRecipe(data);
            showToast("Receita gerada com sucesso!", "success");
        } catch (err) {
            const errorMessage = parseErrorMessage(err);
            setError(`Erro ao gerar receita: ${errorMessage}`);
            showToast(`Erro ao gerar receita: ${errorMessage}`, "error");
            console.error("Erro ao gerar receita IA:", err);
        } finally {
            setLoading(false);
        }
    }, [ingredients, showToast]);

    const fetchHistory = useCallback(async () => {
        if (!authUser) {
            setHistory([]);
            return;
        }
        setLoadingHistory(true);
        setHistoryError(null);
        try {
            const data = await apiService.aiGenerator.fetchHistory();
            setHistory(data.results || []);
        } catch (err) {
            const errorMessage = parseErrorMessage(err);
            setHistoryError(`Erro ao carregar histórico: ${errorMessage}`);
            showToast(`Erro ao carregar histórico: ${errorMessage}`, "error");
            console.error("Erro ao carregar histórico IA:", err);
        } finally {
            setLoadingHistory(false);
        }
    }, [authUser, showToast]);

    useEffect(() => {
        if (activeTab === 'history' && authUser) {
            fetchHistory();
        }
    }, [activeTab, authUser, fetchHistory]);

    if (!currentUser) {
        return (
            <div className="main-middle">
                <EmptyState
                    icon={faMagic}
                    title="Acesso Restrito"
                    message="Faça login para usar o Gerador de Receitas."
                />
            </div>
        );
    }

    return (
        <div className="main-container-single-column">
            <div className="generator-page-container">
                <div className="generator-header">
                    <h2>Gerador de Receitas IA <FontAwesomeIcon icon={faMagic} /></h2>
                    <p>Informe seus ingredientes e deixe a IA criar um prato para você!</p>
                </div>

                <div className="generator-tabs-nav">
                    <button
                        onClick={() => setActiveTab('generate')}
                        className={`tab-button ${activeTab === 'generate' ? 'active' : ''}`}
                    >
                        <FontAwesomeIcon icon={faUtensils} /> Gerar Novo
                    </button>
                    <button
                        onClick={() => setActiveTab('history')}
                        className={`tab-button ${activeTab === 'history' ? 'active' : ''}`}
                    >
                        <FontAwesomeIcon icon={faHistory} /> Histórico
                    </button>
                </div>

                {activeTab === 'generate' && (
                    <div className="generator-content-section">
                        <form onSubmit={handleGenerateRecipe} className="generate-form">
                            <div className="form-group">
                                <label htmlFor="ingredients">Ingredientes (separados por vírgula)</label>
                                <textarea
                                    id="ingredients"
                                    value={ingredients}
                                    onChange={(e) => setIngredients(e.target.value)}
                                    placeholder="Ex: arroz, tomate, ovo, cebola"
                                    rows="3"
                                    required
                                    disabled={loading}
                                ></textarea>
                            </div>
                            <button type="submit" disabled={loading} className="primary-button generate-button">
                                {loading ? 'Gerando...' : 'Gerar Receita'}
                            </button>
                            {error && <ErrorMessage message={error} onRetry={() => handleGenerateRecipe({ preventDefault: () => {} })} />}
                        </form>

                        {generatedRecipe && (
                            <div className="generated-recipe-display">
                                <h3>Prato Gerado: {generatedRecipe.descricao_prato}</h3>
                                {generatedRecipe.imagem_prato_url ? (
                                    <div className="recipe-image-container">
                                        <img src={generatedRecipe.imagem_prato_url} alt="Prato Gerado" className="generated-dish-image" />
                                        <p className="image-caption"><FontAwesomeIcon icon={faImage} /> Imagem gerada por IA</p>
                                    </div>
                                ) : (
                                    <p className="no-image-placeholder">Nenhuma imagem gerada ou disponível.</p>
                                )}
                                <h4>Instruções de Preparo:</h4>
                                <div className="instructions-box">
                                    <p style={{ whiteSpace: 'pre-wrap' }}>{generatedRecipe.instrucoes_preparo}</p>
                                </div>
                                <p className="ai-note">
                                    <FontAwesomeIcon icon={faMagic} /> Esta receita foi gerada por inteligência artificial e é baseada apenas nos ingredientes fornecidos. Não foram adicionados temperos ou outros ingredientes que não constavam na sua lista.
                                </p>
                            </div>
                        )}
                    </div>
                )}

                {activeTab === 'history' && (
                    <div className="generator-history-section">
                        <h3>Histórico de Gerações</h3>
                        {loadingHistory ? (
                            <LoadingSpinner text="Carregando histórico..." />
                        ) : historyError ? (
                            <ErrorMessage title="Erro ao carregar histórico" message={historyError} onRetry={fetchHistory} />
                        ) : history.length === 0 ? (
                            <EmptyState
                                icon={faHistory}
                                title="Nenhum histórico encontrado"
                                message="Suas receitas geradas aparecerão aqui."
                            />
                        ) : (
                            <div className="history-list">
                                {history.map(recipe => (
                                    <div key={recipe.id} className="history-item">
                                        <h4>{recipe.descricao_prato}</h4>
                                        <p>Ingredientes: <span>{recipe.ingredientes_originais}</span></p>
                                        <p>Gerado em: {new Date(recipe.data_geracao).toLocaleDateString('pt-PT')}</p>
                                        {recipe.imagem_prato_url && (
                                            <img src={recipe.imagem_prato_url} alt="Prato do Histórico" className="history-dish-thumbnail" />
                                        )}
                                        {/* Opcional: botão para ver detalhes completos ou refazer */}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}

GeneratorPage.propTypes = {
    currentUser: PropTypes.object,
};

export default GeneratorPage;