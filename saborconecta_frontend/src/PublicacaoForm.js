// saborconecta_project/saborconecta_frontend/src/PublicacaoForm.js

import React, { useState, useEffect, useCallback, useRef } from 'react';
import PropTypes from 'prop-types';
import { apiService } from './services/api';
import LoadingSpinner from './components/LoadingSpinner';
import ErrorMessage from './components/ErrorMessage';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faImage, faVideo, faTimes, faUser, faBuilding, faUsers } from '@fortawesome/free-solid-svg-icons';
import { parseErrorMessage } from './utils/errorParser';

function PublicacaoForm({ onSave, currentUser, editingPublicacao, onCancel, showToast, establishmentId, groupId }) {
    const [text, setText] = useState(editingPublicacao?.texto || '');
    const [imageFiles, setImageFiles] = useState([]);
    const [videoFile, setVideoFile] = useState(null);
    const [videoType, setVideoType] = useState(editingPublicacao?.video_type || 'POST');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);

    // --- LÓGICA DE ASSOCIAÇÃO (OWNER) ---
    const [ownedEstablishments, setOwnedEstablishments] = useState([]);
    const [managedGroups, setManagedGroups] = useState([]);
    const [ownerType, setOwnerType] = useState('user');
    const [selectedEstablishmentId, setSelectedEstablishmentId] = useState(null);
    const [selectedGroupId, setSelectedGroupId] = useState(null);

    // --- Media Refs e Estados ---
    const [clearImages, setClearImages] = useState(false);
    const [clearVideo, setClearVideo] = useState(false);
    // CORRIGIDO: Adicionada a declaração de estado para a imagem principal
    const [clearImagem, setClearImagem] = useState(false); 
    const imageInputRef = useRef(null);
    const videoInputRef = useRef(null);
    
    useEffect(() => {
        if (editingPublicacao) {
            setText(editingPublicacao.texto || '');
            setVideoType(editingPublicacao.video_type || 'POST');
            setImageFiles([]);
            setVideoFile(null);
            setClearImages(false);
            setClearVideo(false);

            if (editingPublicacao.autor?.id === currentUser?.id) {
                setOwnerType('user');
            } else if (editingPublicacao.estabelecimento?.id) {
                setOwnerType('establishment');
                setSelectedEstablishmentId(editingPublicacao.estabelecimento.id);
            } else if (editingPublicacao.grupo?.id) {
                setOwnerType('group');
                setSelectedGroupId(editingPublicacao.grupo.id);
            }
        } else {
            setText('');
            setImageFiles([]);
            setVideoFile(null);
            setClearImages(false);
            setClearVideo(false);
            setVideoType('POST');
            setOwnerType('user');
            setSelectedEstablishmentId(null);
            setSelectedGroupId(null);
        }
        setError(null);
    }, [editingPublicacao, currentUser]);

    useEffect(() => {
        async function fetchOwnedEntities() {
            if (!currentUser || !currentUser.id) return;
            setLoading(true);
            try {
                const [estData, groupData] = await Promise.all([
                    apiService.users.getOwnedEstablishments(currentUser.id),
                    apiService.users.getManagedGroups(currentUser.id)
                ]);

                setOwnedEstablishments(estData.results || []);
                setManagedGroups(groupData.results || []);

                if (establishmentId && currentUser.is_establishment_owner && currentUser.establishment_info?.id === establishmentId) {
                    setOwnerType('establishment');
                    setSelectedEstablishmentId(establishmentId);
                } else if (groupId && groupData.results?.some(g => g.id === groupId)) {
                    setOwnerType('group');
                    setSelectedGroupId(groupId);
                } else if (!editingPublicacao) {
                    setOwnerType('user');
                }
            } catch (err) {
                console.error("Erro ao carregar entidades gerenciadas:", err);
                showToast("Erro ao carregar seus estabelecimentos e grupos.", "error");
            } finally {
                setLoading(false);
            }
        }
        fetchOwnedEntities();
    }, [currentUser, establishmentId, groupId, showToast, editingPublicacao]);


    const handleImageChange = (e) => {
        setImageFiles(Array.from(e.target.files));
        setVideoFile(null);
        setClearVideo(true);
        setError(null);
    };

    const handleVideoChange = (e) => {
        setVideoFile(e.target.files[0]);
        setImageFiles([]);
        setClearImages(true);
        setError(null);
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);
        setError(null);

        if (!text.trim() && imageFiles.length === 0 && !videoFile && !editingPublicacao?.video_url && !editingPublicacao?.imagens?.length) {
            setError("A publicação deve ter texto, imagens ou um vídeo.");
            showToast("A publicação deve ter texto, imagens ou um vídeo.", "error");
            setLoading(false);
            return;
        }

        const formData = new FormData();
        formData.append('texto', text);

        if (videoFile) {
            formData.append('video', videoFile);
            formData.append('video_type', videoType);
        } else if (clearVideo) {
            formData.append('video', '');
            formData.append('video_type', '');
        } else if (editingPublicacao && editingPublicacao.video_url && !videoFile) {
            formData.append('video_type', videoType);
        }

        if (imageFiles.length > 0) {
            imageFiles.forEach((file) => {
                formData.append(`image_files`, file);
            });
            formData.append('clear_images', false);
        } else if (clearImages) {
            formData.append('clear_images', true);
        }

        if (ownerType === 'user') {
            formData.append('autor', currentUser.id);
            formData.append('estabelecimento', '');
            formData.append('grupo', '');
        } else if (ownerType === 'establishment' && selectedEstablishmentId) {
            formData.append('estabelecimento', selectedEstablishmentId);
            formData.append('autor', '');
            formData.append('grupo', '');
        } else if (ownerType === 'group' && selectedGroupId) {
            formData.append('grupo', selectedGroupId);
            formData.append('autor', '');
            formData.append('estabelecimento', '');
        } else {
            setError("Selecione um proprietário válido para a publicação.");
            showToast("Selecione um proprietário válido para a publicação.", "error");
            setLoading(false);
            return;
        }


        try {
            await onSave(formData);
        } catch (err) {
            const errorMessage = parseErrorMessage(err);
            setError(errorMessage);
            showToast(`Erro ao salvar publicação: ${errorMessage}`, "error");
            console.error("Erro ao salvar publicação:", err);
        } finally {
            setLoading(false);
        }
    };

    const handleClearImagem = () => {
        setImageFiles([]);
        setClearImages(true);
        if (imageInputRef.current) imageInputRef.current.value = null;
    };

    const handleClearVideo = () => {
        setVideoFile(null);
        setClearVideo(true);
        if (videoInputRef.current) videoInputRef.current.value = null;
    };

    return (
        <div className="publicacao-form-container">
            <h2>{editingPublicacao ? 'Editar Publicação' : 'Criar Nova Publicação'}</h2>
            <form onSubmit={handleSubmit}>
                <div className="owner-selection-group">
                    <label>Publicar como:</label>
                    <div className="radio-group">
                        <input
                            type="radio"
                            id="owner-user"
                            value="user"
                            checked={ownerType === 'user'}
                            onChange={() => setOwnerType('user')}
                            disabled={loading}
                        />
                        <label htmlFor="owner-user"><FontAwesomeIcon icon={faUser} /> Seu perfil pessoal</label>
                    </div>
                    {ownedEstablishments.length > 0 && (
                        <div className="radio-group">
                            <input
                                type="radio"
                                id="owner-establishment"
                                value="establishment"
                                checked={ownerType === 'establishment'}
                                onChange={() => setOwnerType('establishment')}
                                disabled={loading}
                            />
                            <label htmlFor="owner-establishment"><FontAwesomeIcon icon={faBuilding} /> Um dos seus estabelecimentos</label>
                            {ownerType === 'establishment' && (
                                <select
                                    value={selectedEstablishmentId || ''}
                                    onChange={(e) => setSelectedEstablishmentId(e.target.value)}
                                    disabled={loading}
                                    required
                                >
                                    <option value="">Selecione um estabelecimento</option>
                                    {ownedEstablishments.map(est => (
                                        <option key={est.id} value={est.id}>{est.name}</option>
                                    ))}
                                </select>
                            )}
                        </div>
                    )}
                    {managedGroups.length > 0 && (
                        <div className="radio-group">
                            <input
                                type="radio"
                                id="owner-group"
                                value="group"
                                checked={ownerType === 'group'}
                                onChange={() => setOwnerType('group')}
                                disabled={loading}
                            />
                            <label htmlFor="owner-group"><FontAwesomeIcon icon={faUsers} /> Um grupo que você administra</label>
                            {ownerType === 'group' && (
                                <select
                                    value={selectedGroupId || ''}
                                    onChange={(e) => setSelectedGroupId(e.target.value)}
                                    disabled={loading}
                                    required
                                >
                                    <option value="">Selecione um grupo</option>
                                    {managedGroups.map(group => (
                                        <option key={group.id} value={group.id}>{group.name}</option>
                                    ))}
                                </select>
                            )}
                        </div>
                    )}
                    {(ownerType === 'establishment' && !selectedEstablishmentId && ownedEstablishments.length > 0) &&
                        <p className="form-info-text error-message">Por favor, selecione um estabelecimento.</p>}
                    {(ownerType === 'group' && !selectedGroupId && managedGroups.length > 0) &&
                        <p className="form-info-text error-message">Por favor, selecione um grupo.</p>}
                </div>

                <div className="form-group">
                    <label htmlFor="post-text">Texto da Publicação</label>
                    <textarea
                        id="post-text"
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                        placeholder="Escreva algo..."
                        rows="5"
                        disabled={loading}
                    ></textarea>
                </div>

                <div className="media-upload-section">
                    <h4>Mídia (opcional, imagem ou vídeo)</h4>
                    <div className="form-group file-input-wrapper">
                        <label htmlFor="image-upload" className="file-upload-label">
                            <FontAwesomeIcon icon={faImage} /> Escolher Imagens
                        </label>
                        <input
                            type="file"
                            id="image-upload"
                            accept="image/*"
                            multiple
                            onChange={handleImageChange}
                            disabled={loading || (videoFile || (editingPublicacao && editingPublicacao.video_url && !clearVideo))}
                            ref={imageInputRef}
                            style={{ display: 'none' }}
                        />
                        {imageFiles.length > 0 && (
                            <p className="current-file-info">
                                {imageFiles.length} imagem(ns) selecionada(s).
                                <button type="button" onClick={handleClearImagem} className="remove-file-button-small">
                                    <FontAwesomeIcon icon={faTimes} /> Remover tudo
                                </button>
                            </p>
                        )}
                        {editingPublicacao && editingPublicacao.imagens && editingPublicacao.imagens.length > 0 && !imageFiles.length && !clearImages && (
                            <p className="current-file-info">
                                Imagens existentes: {editingPublicacao.imagens.length}
                                <button type="button" onClick={handleClearImagem} className="remove-file-button-small">
                                    <FontAwesomeIcon icon={faTimes} /> Limpar Existentes
                                </button>
                            </p>
                        )}
                    </div>

                    <div className="form-group file-input-wrapper">
                        <label htmlFor="video-upload" className="file-upload-label">
                            <FontAwesomeIcon icon={faVideo} /> Escolher Vídeo
                        </label>
                        <input
                            type="file"
                            id="video-upload"
                            accept="video/*"
                            onChange={handleVideoChange}
                            disabled={loading || (imageFiles.length > 0 || (editingPublicacao && editingPublicacao.imagens?.length > 0 && !clearImages))}
                            ref={videoInputRef}
                            style={{ display: 'none' }}
                        />
                        {videoFile && (
                            <p className="current-file-info">
                                Vídeo: {videoFile.name}
                                <button type="button" onClick={handleClearVideo} className="remove-file-button-small">
                                    <FontAwesomeIcon icon={faTimes} /> Remover
                                </button>
                            </p>
                        )}
                        {editingPublicacao && editingPublicacao.video_url && !videoFile && !clearVideo && (
                            <p className="current-file-info">
                                Vídeo existente.
                                <button type="button" onClick={handleClearVideo} className="remove-file-button-small">
                                    <FontAwesomeIcon icon={faTimes} /> Limpar Existente
                                </button>
                            </p>
                        )}
                    </div>
                    {videoFile && (
                        <div className="form-group">
                            <label htmlFor="videoType">Tipo de Vídeo</label>
                            <select id="videoType" value={videoType} onChange={(e) => setVideoType(e.target.value)}>
                                <option value="POST">Post Normal</option>
                                <option value="REEL">Reel</option>
                            </select>
                        </div>
                    )}
                </div>

                {error && <ErrorMessage message={error} />}
                <div className="form-actions">
                    <button type="submit" className="primary-button" disabled={loading}>
                        {loading ? 'Publicando...' : (editingPublicacao ? 'Atualizar Publicação' : 'Publicar')}
                    </button>
                    <button type="button" onClick={onCancel} className="secondary-button" disabled={loading}>Cancelar</button>
                </div>
            </form>
        </div>
    );
}

PublicacaoForm.propTypes = {
    onSave: PropTypes.func.isRequired,
    currentUser: PropTypes.object.isRequired,
    editingPublicacao: PropTypes.object,
    onCancel: PropTypes.func.isRequired,
    showToast: PropTypes.func.isRequired,
    establishmentId: PropTypes.number,
    groupId: PropTypes.number,
};

export default PublicacaoForm;