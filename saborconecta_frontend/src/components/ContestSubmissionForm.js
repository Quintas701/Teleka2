// saborconecta_project/saborconecta_frontend/src/components/ContestSubmissionForm.js

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react'; //
import PropTypes from 'prop-types';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'; //
import { faTimes, faSearch, faUtensils, faNewspaper, faFileUpload } from '@fortawesome/free-solid-svg-icons';
import LoadingSpinner from './LoadingSpinner'; //
import ErrorMessage from './ErrorMessage'; //
import EmptyState from './EmptyState'; //
import { apiService } from '../services/api';
import { parseErrorMessage } from '../utils/errorParser';

function ContestSubmissionForm({ contestId, currentUser, onClose, onSubmissionSuccess, showToast }) { //
    const [submissionTitle, setSubmissionTitle] = useState(''); //
    const [submissionDescription, setSubmissionDescription] = useState(''); //
    const [selectedContentType, setSelectedContentType] = useState('receita'); //
    const [searchTerm, setSearchTerm] = useState('');
    const [searchResults, setSearchResults] = useState([]); //
    const [selectedContentId, setSelectedContentId] = useState(null); // ID da receita/publicação selecionada
    const [loading, setLoading] = useState(false); //
    const [error, setError] = useState(null); //

    const searchTimeoutRef = useRef(null);

    const handleSearchContent = useCallback(async (query, contentType) => {
        if (!query.trim()) {
            setSearchResults([]);
            return;
        }
        setLoading(true);
        setError(null);
        try {
            let data;

            if (contentType === 'receita') {
                data = await apiService.receitas.fetchList(`q=${encodeURIComponent(query)}&autor_id=${currentUser.id}`); // 
            } else if (contentType === 'publicacao') {
                data = await apiService.publicacoes.fetchList(`q=${encodeURIComponent(query)}&autor_id=${currentUser.id}`); // 
            }
            // Filtra o conteúdo para mostrar apenas o que o usuário logado é o autor ou pertence a grupos/estabelecimentos que ele gerencia
            // Por enquanto, confiamos que `autor_id` no queryParams já faz parte da filtragem do backend
            setSearchResults(data.results || []); //
        } catch (err) {
            console.error("Erro ao buscar conteúdo para submissão:", err); //
            const errorMessage = parseErrorMessage(err); //
            setError(`Erro ao buscar conteúdo: ${errorMessage}`); //
            showToast(`Erro ao buscar conteúdo: ${errorMessage}`, "error"); //
        } finally {
            setLoading(false); //
        }
    }, [currentUser, showToast]); //

    useEffect(() => {
        if (searchTimeoutRef.current) {
            clearTimeout(searchTimeoutRef.current); //
        }
        searchTimeoutRef.current = setTimeout(() => {
            handleSearchContent(searchTerm, selectedContentType);
        }, 300);
        return () => {
            if (searchTimeoutRef.current) {
                clearTimeout(searchTimeoutRef.current); //
            }
        };
    }, [searchTerm, selectedContentType, handleSearchContent]);

    const handleSelectContent = useCallback((contentId) => { //
        setSelectedContentId(contentId);
        setSearchTerm('');
        setSearchResults([]);
        // showToast(`Conteúdo ID ${contentId} selecionado.`, "info");
    }, [showToast]);

    const handleSubmit = useCallback(async (e) => { //
        e.preventDefault();
        setLoading(true);
        setError(null);

        if (!submissionTitle.trim()) {
            const msg = "O título da submissão é obrigatório."; //
            setError(msg);
            showToast(msg, "error");
            setLoading(false);
            return; //
        }
        if (!selectedContentId) {
            const msg = "Você deve selecionar uma receita ou publicação para submeter."; //
            setError(msg);
            showToast(msg, "error");
            setLoading(false);
            return; // 
        }

        try {
            // Obter o content_type ID para 'receita' ou 'publicacao'
            const contentTypeId = await apiService.getContentTypeId(selectedContentType); //

            const submissionData = {
                title: submissionTitle.trim(), //
                description: submissionDescription.trim(), //
                content_type: contentTypeId, //
                object_id: selectedContentId, //
            };
            await apiService.contests.createSubmission(contestId, submissionData); //
            onSubmissionSuccess(); // Chama o callback de sucesso do pai
        } catch (err) {
            console.error("Erro ao enviar submissão:", err); //
            const errorMessage = parseErrorMessage(err); //
            setError(errorMessage); //
            showToast(`Não foi possível enviar a submissão: ${errorMessage}`, "error"); //
        } finally {
            setLoading(false); //
        }
    }, [submissionTitle, submissionDescription, selectedContentType, selectedContentId, contestId, onSubmissionSuccess, showToast]); //

    const selectedContent = useMemo(() => { //
        if (selectedContentId) {
            // Verifica nos resultados da pesquisa se o conteúdo já está lá
            const foundInResults = searchResults.find(item => item.id === selectedContentId);
            if (foundInResults) {
                return foundInResults;
            }
        }
        return null; //
    }, [selectedContentId, searchResults]); //

    return (
        <div className="modal-overlay"> {/* */}
            <div className="modal-content contest-submission-modal">
                <button onClick={onClose} className="close-modal-button" aria-label="Fechar"><FontAwesomeIcon icon={faTimes} /></button>
                <h3>Submeter Criação ao Concurso</h3>
                <form onSubmit={handleSubmit}>
                    <div className="form-group"> {/* */}
                        <label htmlFor="submissionTitle">Título da sua Submissão *</label>
                        <input
                            type="text"
                            id="submissionTitle"
                            value={submissionTitle}
                            onChange={(e) => setSubmissionTitle(e.target.value)}
                            placeholder="Um título para sua criação" //
                            required
                            disabled={loading}
                        />
                    </div>
                    <div className="form-group">
                        <label htmlFor="submissionDescription">Descrição da Submissão (Opcional)</label>
                        <textarea
                            id="submissionDescription"
                            value={submissionDescription}
                            onChange={(e) => setSubmissionDescription(e.target.value)}
                            placeholder="Descreva sua criação, o que a torna especial, etc."
                            disabled={loading}
                            rows="3"
                        />
                    </div>

                    <div className="form-group"> {/* */}
                        <label>Selecionar Conteúdo (Receita ou Publicação) *</label>
                        <div className="content-type-toggle">
                            <button
                                type="button"
                                className={`toggle-button ${selectedContentType === 'receita' ? 'active' : ''}`}
                                onClick={() => {
                                    setSelectedContentType('receita');
                                    setSearchResults([]);
                                    setSelectedContentId(null);
                                }}
                                disabled={loading}
                            >
                                <FontAwesomeIcon icon={faUtensils} /> Receita
                            </button>
                            <button
                                type="button"
                                className={`toggle-button ${selectedContentType === 'publicacao' ? 'active' : ''}`}
                                onClick={() => {
                                    setSelectedContentType('publicacao');
                                    setSearchResults([]);
                                    setSelectedContentId(null);
                                }}
                                disabled={loading}
                            >
                                <FontAwesomeIcon icon={faNewspaper} /> Publicação
                            </button>
                        </div>

                        {!selectedContentId ? (
                            <>
                                <input
                                    type="text"
                                    placeholder={`Pesquisar sua ${selectedContentType === 'receita' ? 'receita' : 'publicação'}...`}
                                    value={searchTerm}
                                    onChange={(e) => setSearchTerm(e.target.value)}
                                    disabled={loading}
                                />
                                {loading && searchTerm.length > 0 ? (
                                    <LoadingSpinner text="A pesquisar..." />
                                ) : error && searchTerm.length > 0 ? (
                                    <ErrorMessage title="Erro de pesquisa" message={error} onRetry={() => handleSearchContent(searchTerm, selectedContentType)} />
                                ) : searchResults.length === 0 && searchTerm.length > 0 ? (
                                    <p className="search-status">Nenhum {selectedContentType === 'receita' ? 'receita' : 'publicação'} encontrada com este termo.</p>
                                ) : (
                                    <ul className="search-results-list">
                                        {searchResults.map(item => (
                                            <li key={item.id} onClick={() => handleSelectContent(item.id)} role="button" tabIndex="0" aria-label={`Selecionar ${item.titulo || item.texto}`}>
                                                <img src={item.image_url || item.video_thumbnail_url || item.imagens?.[0]?.image_url || `https://placehold.co/30x30/cccccc/FFFFFF?text=?`} alt={item.titulo || item.texto?.substring(0, 10)} className="avatar-small" />
                                                <span className="content-title">{item.titulo || item.texto?.substring(0, 50) + '...'}</span>
                                                <span className="content-author">por {item.autor?.username || item.estabelecimento?.name || 'você'}</span>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </>
                        ) : (
                            <div className="selected-content-preview">
                                <p>Conteúdo Selecionado: <strong>{selectedContent?.titulo || selectedContent?.texto?.substring(0, 50) + '...'}</strong></p>
                                <button type="button" onClick={() => setSelectedContentId(null)} className="remove-selected-button">
                                    <FontAwesomeIcon icon={faTimes} /> Trocar Conteúdo
                                </button>
                            </div>
                        )}
                    </div>

                    <button type="submit" disabled={loading || !submissionTitle.trim() || !selectedContentId} className="primary-button submit-contest-submission-button">
                        {loading ? 'Enviando Submissão...' : 'Enviar Submissão'}
                    </button>
                    {error && <p className="error-message">{error}</p>}
                </form>
                <button onClick={onClose} className="secondary-button cancel-submission-form-button">Cancelar</button>
            </div>
        </div>
    );
}

ContestSubmissionForm.propTypes = {
    contestId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
    currentUser: PropTypes.object.isRequired,
    onClose: PropTypes.func.isRequired,
    onSubmissionSuccess: PropTypes.func.isRequired,
    showToast: PropTypes.func.isRequired,
};

export default ContestSubmissionForm;