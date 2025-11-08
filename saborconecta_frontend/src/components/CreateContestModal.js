// saborconecta_project/saborconecta_frontend/src/components/CreateContestModal.js

import React, { useState, useCallback, useEffect, useRef } from 'react';
import { apiService } from '../services/api';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faTimes, faUsers, faLayerGroup, faTrophy, faPlus, faTrashAlt, faGlobe, faLock } from '@fortawesome/free-solid-svg-icons';
import LoadingSpinner from './LoadingSpinner';
import ErrorMessage from './ErrorMessage';
import PropTypes from 'prop-types';
import { parseErrorMessage } from '../utils/errorParser';

function CreateContestModal({ currentUser, onClose, onCreateContest, showToast }) {
    const [title, setTitle] = useState('');
    const [description, setDescription] = useState('');
    const [rules, setRules] = useState('');
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [groupId, setGroupId] = useState('');
    const [groupSearchTerm, setGroupSearchTerm] = useState('');
    const [groupSearchResults, setGroupSearchResults] = useState([]);
    const [selectedGroup, setSelectedGroup] = useState(null);

    const [prizes, setPrizes] = useState([]);
    const [newPrize, setNewPrize] = useState({ title: '', description: '', value: '', establishment_partner_id: '', image: null });
    const [establishmentSearchTerm, setEstablishmentSearchTerm] = useState('');
    const [establishmentSearchResults, setEstablishmentSearchResults] = useState([]);
    const [loadingEstablishments, setLoadingEstablishments] = useState(false);
    
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);

    const groupSearchTimeoutRef = useRef(null);
    const establishmentSearchTimeoutRef = useRef(null);
    const prizeImageInputRef = useRef(null);

    const handleGroupSearch = useCallback(async (query) => {
        if (!query.trim()) {
            setGroupSearchResults([]);
            return;
        }
        clearTimeout(groupSearchTimeoutRef.current);
        groupSearchTimeoutRef.current = setTimeout(async () => {
            try {
                // A busca por grupos deve incluir apenas grupos que o usuário gerencia
                const data = await apiService.search.searchContent(query, 'grupo', 'tipo_grupo=comunidade');
                const managedGroups = (data.results || []).filter(g => g.current_user_membership?.some(m => m.role === 'creator' || m.role === 'admin'));
                setGroupSearchResults(managedGroups);
            } catch (err) {
                console.error("Erro ao buscar grupos:", err);
                setGroupSearchResults([]);
            }
        }, 300);
    }, []);

    const handleEstablishmentSearch = useCallback(async (query) => {
        if (!query.trim()) {
            setEstablishmentSearchResults([]);
            return;
        }
        setLoadingEstablishments(true);
        clearTimeout(establishmentSearchTimeoutRef.current);
        establishmentSearchTimeoutRef.current = setTimeout(async () => {
            try {
                const data = await apiService.establishments.fetchList(`q=${query}`);
                setEstablishmentSearchResults(data.results || []);
            } catch (err) {
                console.error("Erro ao buscar estabelecimentos:", err);
                setEstablishmentSearchResults([]);
            } finally {
                setLoadingEstablishments(false);
            }
        }, 300);
    }, []);

    const handleAddPrize = useCallback((e) => {
        e.preventDefault();
        if (!newPrize.title.trim()) {
            showToast("O título do prêmio é obrigatório.", "error");
            return;
        }
        setPrizes(prevPrizes => [...prevPrizes, {
            ...newPrize,
            // Armazena o objeto completo do parceiro para exibição
            establishment_partner: establishmentSearchResults.find(est => est.id === newPrize.establishment_partner_id) || null
        }]);
        setNewPrize({ title: '', description: '', value: '', establishment_partner_id: '', image: null });
        setEstablishmentSearchTerm('');
        setEstablishmentSearchResults([]);
        if (prizeImageInputRef.current) {
            prizeImageInputRef.current.value = null;
        }
    }, [newPrize, establishmentSearchResults, showToast]);

    const handleRemovePrize = useCallback((indexToRemove) => {
        setPrizes(prevPrizes => prevPrizes.filter((_, index) => index !== indexToRemove));
    }, []);

    const handleSubmit = useCallback(async (e) => {
        e.preventDefault();
        setLoading(true);
        setError(null);

        const contestData = new FormData();
        contestData.append('title', title);
        contestData.append('description', description);
        contestData.append('rules', rules);
        contestData.append('start_date', startDate);
        contestData.append('end_date', endDate);

        if (selectedGroup) {
            contestData.append('group', selectedGroup.id);
        }

        prizes.forEach((prize, index) => {
            // Anexa os dados do prêmio como strings. O backend deve conseguir fazer o parse.
            contestData.append(`prizes[${index}][title]`, prize.title);
            contestData.append(`prizes[${index}][description]`, prize.description);
            if (prize.value) contestData.append(`prizes[${index}][value]`, prize.value);
            if (prize.establishment_partner_id) contestData.append(`prizes[${index}][establishment_partner]`, prize.establishment_partner_id);
            // Anexa o arquivo de imagem
            if (prize.image) contestData.append(`prizes[${index}][image]`, prize.image, prize.image.name);
        });
        
        try {
            await onCreateContest(contestData);
            onClose();
            showToast("Concurso criado com sucesso!", "success");
        } catch (err) {
            const errorMessage = parseErrorMessage(err);
            setError(errorMessage);
            showToast(`Erro ao criar concurso: ${errorMessage}`, "error");
            console.error("Erro ao criar concurso:", err);
        } finally {
            setLoading(false);
        }
    }, [title, description, rules, startDate, endDate, selectedGroup, prizes, onCreateContest, onClose, showToast]);

    useEffect(() => {
        if (!groupSearchTerm.trim()) {
            setGroupSearchResults([]);
            return;
        }
        const handler = setTimeout(() => {
            handleGroupSearch(groupSearchTerm);
        }, 500);
        return () => clearTimeout(handler);
    }, [groupSearchTerm, handleGroupSearch]);

    useEffect(() => {
        if (!establishmentSearchTerm.trim()) {
            setEstablishmentSearchResults([]);
            return;
        }
        const handler = setTimeout(() => {
            handleEstablishmentSearch(establishmentSearchTerm);
        }, 500);
        return () => clearTimeout(handler);
    }, [establishmentSearchTerm, handleEstablishmentSearch]);


    return (
        <div className="modal-overlay">
            <div className="create-contest-modal">
                <h3>Criar Novo Concurso</h3>
                <button onClick={onClose} className="close-modal-button" aria-label="Fechar modal"><FontAwesomeIcon icon={faTimes} /></button>
                <form onSubmit={handleSubmit}>
                    <div className="form-group">
                        <label htmlFor="title">Título do Concurso</label>
                        <input
                            type="text"
                            id="title"
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                            required
                            disabled={loading}
                        />
                    </div>
                    <div className="form-group">
                        <label htmlFor="description">Descrição</label>
                        <textarea
                            id="description"
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                            required
                            disabled={loading}
                        ></textarea>
                    </div>
                    <div className="form-group">
                        <label htmlFor="rules">Regras (Opcional)</label>
                        <textarea
                            id="rules"
                            value={rules}
                            onChange={(e) => setRules(e.target.value)}
                            disabled={loading}
                        ></textarea>
                    </div>
                    <div className="form-group">
                        <label htmlFor="startDate">Data de Início</label>
                        <input
                            type="datetime-local"
                            id="startDate"
                            value={startDate}
                            onChange={(e) => setStartDate(e.target.value)}
                            required
                            disabled={loading}
                        />
                    </div>
                    <div className="form-group">
                        <label htmlFor="endDate">Data de Término</label>
                        <input
                            type="datetime-local"
                            id="endDate"
                            value={endDate}
                            onChange={(e) => setEndDate(e.target.value)}
                            required
                            disabled={loading}
                        />
                    </div>

                    <div className="form-group">
                        <label htmlFor="groupSearch">Associar a um Grupo (Opcional)</label>
                        <input
                            type="text"
                            id="groupSearch"
                            value={selectedGroup ? selectedGroup.name : groupSearchTerm}
                            onChange={(e) => {
                                setGroupSearchTerm(e.target.value);
                                if (selectedGroup && !e.target.value) setSelectedGroup(null);
                            }}
                            placeholder="Pesquisar grupos que você administra..."
                            disabled={loading || (selectedGroup && !groupSearchTerm)}
                        />
                        {groupSearchTerm && groupSearchResults.length > 0 && (
                            <ul className="search-results-list">
                                {groupSearchResults.map(group => (
                                    <li key={group.id} onClick={() => {
                                        setSelectedGroup(group);
                                        setGroupSearchTerm(group.name);
                                        setGroupSearchResults([]);
                                    }}>
                                        <img src={group.photo_url || `https://placehold.co/30x30/cccccc/FFFFFF?text=${group.name.charAt(0).toUpperCase()}`} alt={group.name} className="avatar-small" />
                                        <span className="group-name">{group.name}</span>
                                        <FontAwesomeIcon icon={group.is_private ? faLock : faGlobe} />
                                        <span className="group-members-count">({group.members_count || 0} membros)</span>
                                    </li>
                                ))}
                            </ul>
                        )}
                        {selectedGroup && (
                            <div className="selected-group-info">
                                <p>Grupo selecionado: <strong>{selectedGroup.name}</strong>
                                    <button type="button" onClick={() => { setSelectedGroup(null); setGroupSearchTerm(''); }} className="remove-selected-button">
                                        <FontAwesomeIcon icon={faTimes} /> Remover
                                    </button>
                                </p>
                            </div>
                        )}
                    </div>

                    <div className="form-group contest-prizes-section">
                        <h4>Prêmios <FontAwesomeIcon icon={faTrophy} /></h4>
                        <div className="prize-input-group">
                            <input
                                type="text"
                                placeholder="Título do Prêmio (ex: Jantar Gratuito)"
                                value={newPrize.title}
                                onChange={(e) => setNewPrize(prev => ({ ...prev, title: e.target.value }))}
                                disabled={loading}
                            />
                            <input
                                type="number"
                                placeholder="Valor Estimado (opcional)"
                                value={newPrize.value}
                                onChange={(e) => setNewPrize(prev => ({ ...prev, value: e.target.value }))}
                                disabled={loading}
                            />
                            <textarea
                                placeholder="Descrição do Prêmio (ex: Voucher de 5000 Kz no Restaurante X)"
                                value={newPrize.description}
                                onChange={(e) => setNewPrize(prev => ({ ...prev, description: e.target.value }))}
                                disabled={loading}
                                rows="2"
                            ></textarea>
                            <input
                                type="text"
                                placeholder="Pesquisar Estabelecimento Parceiro (opcional)"
                                value={newPrize.establishment_partner_id ? establishmentSearchResults.find(est => est.id === newPrize.establishment_partner_id)?.name || newPrize.establishment_partner?.name || '' : establishmentSearchTerm}
                                onChange={(e) => {
                                    setEstablishmentSearchTerm(e.target.value);
                                    setNewPrize(prev => ({ ...prev, establishment_partner_id: '', establishment_partner: null }));
                                }}
                                disabled={loading || (newPrize.establishment_partner_id && !establishmentSearchTerm)}
                            />
                            {loadingEstablishments && <LoadingSpinner text="Buscando estabelecimentos..." small />}
                            {establishmentSearchTerm && establishmentSearchResults.length > 0 && (
                                <ul className="search-results-list">
                                    {establishmentSearchResults.map(est => (
                                        <li key={est.id} onClick={() => {
                                            setNewPrize(prev => ({ ...prev, establishment_partner_id: est.id, establishment_partner: est }));
                                            setEstablishmentSearchTerm(est.name);
                                            setEstablishmentSearchResults([]);
                                        }}>
                                            <img src={est.profile_picture_url || `https://placehold.co/30x30/cccccc/FFFFFF?text=${est.name.charAt(0).toUpperCase()}`} alt={est.name} className="avatar-small" />
                                            <span className="user-name">{est.name}</span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                            {newPrize.establishment_partner && (
                                <div className="selected-group-info">
                                    <p>Parceiro: <strong>{newPrize.establishment_partner.name}</strong>
                                        <button type="button" onClick={() => { setNewPrize(prev => ({ ...prev, establishment_partner_id: '', establishment_partner: null })); setEstablishmentSearchTerm(''); }} className="remove-selected-button">
                                            <FontAwesomeIcon icon={faTimes} /> Remover
                                        </button>
                                    </p>
                                </div>
                            )}
                            <div className="file-input-group">
                                <label htmlFor="prizeImage" className="file-upload-label">
                                    <FontAwesomeIcon icon={faPlus} /> Imagem do Prêmio (opcional)
                                </label>
                                <input
                                    type="file"
                                    id="prizeImage"
                                    accept="image/*"
                                    onChange={(e) => setNewPrize(prev => ({ ...prev, image: e.target.files[0] }))}
                                    ref={prizeImageInputRef}
                                    disabled={loading}
                                    style={{ display: 'none' }}
                                />
                                {newPrize.image && (
                                    <p className="current-file-info">
                                        Arquivo: {newPrize.image.name}
                                        <button type="button" onClick={() => { setNewPrize(prev => ({ ...prev, image: null })); prizeImageInputRef.current.value = null; }} className="remove-file-button-small">
                                            <FontAwesomeIcon icon={faTrashAlt} />
                                        </button>
                                    </p>
                                )}
                            </div>
                        </div>
                        <button type="button" onClick={handleAddPrize} className="action-button primary-button add-prize-button" disabled={loading || !newPrize.title.trim()}>
                            <FontAwesomeIcon icon={faPlus} /> Adicionar Prêmio
                        </button>

                        {prizes.length > 0 && (
                            <div className="added-prizes-list">
                                <h4>Prêmios Adicionados</h4>
                                <ul>
                                    {prizes.map((prize, index) => (
                                        <li key={index}>
                                            {prize.title} {prize.value && `(${prize.value} Kz)`}
                                            {prize.establishment_partner && ` - Parceiro: ${prize.establishment_partner.name}`}
                                            <button type="button" onClick={() => handleRemovePrize(index)} className="remove-prize-button">
                                                <FontAwesomeIcon icon={faTrashAlt} />
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}
                    </div>

                    <button type="submit" disabled={loading} className="primary-button submit-contest-form-button">
                        {loading ? 'Criando Concurso...' : 'Criar Concurso'}
                    </button>
                    {error && <p className="error-message">{error}</p>}
                </form>
                <button onClick={onClose} className="secondary-button cancel-contest-form-button">Cancelar</button>
            </div>
        </div>
    );
}

CreateContestModal.propTypes = {
    currentUser: PropTypes.object.isRequired,
    onClose: PropTypes.func.isRequired,
    onCreateContest: PropTypes.func.isRequired,
    showToast: PropTypes.func.isRequired,
};

export default CreateContestModal;