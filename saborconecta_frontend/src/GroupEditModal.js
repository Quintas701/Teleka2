// saborconecta_project/saborconecta_frontend/src/GroupEditModal.js

import React, { useState, useEffect, useRef, useCallback } from 'react';
import PropTypes from 'prop-types';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faTimes, faCamera, faTrashAlt } from '@fortawesome/free-solid-svg-icons';
import LoadingSpinner from './components/LoadingSpinner';
import ErrorMessage from './components/ErrorMessage';
import { parseErrorMessage } from './utils/errorParser';
import { apiService } from './services/api';

function GroupEditModal({ group, currentUser, onClose, onUpdateGroup, showToast }) {
    const [name, setName] = useState(group?.name || '');
    const [description, setDescription] = useState(group?.description || '');
    const [rules, setRules] = useState(group?.rules || '');
    const [isPrivate, setIsPrivate] = useState(group?.is_private || false);

    const [photoFile, setPhotoFile] = useState(null);
    const [photoPreview, setPhotoPreview] = useState(group?.photo_url || null);
    const [coverPhotoFile, setCoverPhotoFile] = useState(null);
    const [coverPhotoPreview, setCoverPhotoPreview] = useState(group?.cover_photo_url || null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    
    const photoInputRef = useRef(null);
    const coverPhotoInputRef = useRef(null);

    useEffect(() => {
        if (group) {
            setName(group.name || '');
            setDescription(group.description || '');
            setRules(group.rules || '');
            setIsPrivate(group.is_private || false);
            setPhotoPreview(group.photo_url || null);
            setCoverPhotoPreview(group.cover_photo_url || null);
            setPhotoFile(null);
            setCoverPhotoFile(null);
            if (photoInputRef.current) photoInputRef.current.value = '';
            if (coverPhotoInputRef.current) coverPhotoInputRef.current.value = '';
        }
    }, [group]);
    
    const handleFileChange = useCallback((setFile, setPreview) => (e) => {
        const file = e.target.files[0];
        if (!file) return;
        setFile(file);
        setPreview(URL.createObjectURL(file));
        setError(null);
    }, []);

    const handleRemoveFile = useCallback((setFile, setPreview, fileInputRef) => () => {
        setFile(null);
        setPreview(null);
        if (fileInputRef.current) fileInputRef.current.value = '';
        setError(null);
    }, []);

    const handlePhotoChange = handleFileChange(setPhotoFile, setPhotoPreview);
    const handleRemovePhoto = handleRemoveFile(setPhotoFile, setPhotoPreview, photoInputRef);
    const handleCoverPhotoChange = handleFileChange(setCoverPhotoFile, setCoverPhotoPreview);
    const handleRemoveCoverPhoto = handleRemoveFile(setCoverPhotoFile, setCoverPhotoPreview, coverPhotoInputRef);


    const handleSubmit = useCallback(async (e) => {
        e.preventDefault();
        setLoading(true);
        setError(null);

        if (!name.trim()) {
            setError("O nome do grupo é obrigatório.");
            showToast("O nome do grupo é obrigatório.", "error");
            setLoading(false);
            return;
        }

        const formData = new FormData();
        formData.append('name', name.trim());
        formData.append('description', description.trim());
        formData.append('rules', rules.trim());
        formData.append('is_private', isPrivate);

        if (photoFile) {
            formData.append('photo', photoFile);
        } else if (photoPreview === null && group?.photo_url) {
            formData.append('photo', '');
        }

        if (coverPhotoFile) {
            formData.append('cover_photo', coverPhotoFile);
        } else if (coverPhotoPreview === null && group?.cover_photo_url) {
            formData.append('cover_photo', '');
        }

        try {
            await onUpdateGroup(formData);
            onClose();
        } catch (err) {
            const errorMessage = parseErrorMessage(err);
            setError(`Não foi possível atualizar o grupo: ${errorMessage}`);
            showToast(`Não foi possível atualizar o grupo: ${errorMessage}`, "error");
        } finally {
            setLoading(false);
        }
    }, [name, description, rules, isPrivate, photoFile, photoPreview, coverPhotoFile, coverPhotoPreview, group, onUpdateGroup, onClose, showToast]);

    const isCreator = currentUser?.id === group.creator.id;

    return (
        <div className="modal-overlay">
            <div className="modal-content group-edit-modal">
                <button onClick={onClose} className="close-modal-button" aria-label="Fechar">
                    <FontAwesomeIcon icon={faTimes} />
                </button>
                <h2>Editar Grupo</h2>
                <form onSubmit={handleSubmit}>
                    <div className="form-group">
                        <label htmlFor="group-name">Nome do Grupo *</label>
                        <input
                            type="text"
                            id="group-name"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            required
                            disabled={loading}
                        />
                    </div>
                    <div className="form-group">
                        <label htmlFor="group-description">Descrição</label>
                        <textarea
                            id="group-description"
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                            disabled={loading}
                            rows="3"
                        ></textarea>
                    </div>
                    <div className="form-group">
                        <label htmlFor="groupRules">Regras do Grupo</label>
                        <textarea
                            id="groupRules"
                            value={rules}
                            onChange={(e) => setRules(e.target.value)}
                            placeholder="Regras de conduta e participação do grupo..."
                            disabled={loading}
                            rows="5"
                        />
                    </div>
                    <div className="form-group checkbox-group">
                        <input
                            type="checkbox"
                            id="isPrivate"
                            checked={isPrivate}
                            onChange={(e) => setIsPrivate(e.target.checked)}
                            disabled={loading || !isCreator}
                        />
                        <label htmlFor="isPrivate">Grupo Privado (requer aprovação para entrar)</label>
                        {!isCreator && (
                             <small className="form-text-info">Apenas o criador pode alterar a privacidade do grupo.</small>
                        )}
                    </div>
                    <div className="form-group">
                        <label htmlFor="group-photo">Foto do Grupo</label>
                        <input
                            type="file"
                            id="group-photo"
                            accept="image/*"
                            onChange={handlePhotoChange}
                            ref={photoInputRef}
                            disabled={loading}
                            style={{ display: 'none' }}
                        />
                         <div className="file-upload-display">
                            {photoPreview && <img src={photoPreview} alt="Pré-visualização" className="photo-preview" />}
                            <label htmlFor="group-photo" className="file-upload-label">
                                <FontAwesomeIcon icon={faCamera} /> {photoPreview ? 'Mudar Foto' : 'Escolher Foto'}
                            </label>
                            {photoPreview && (
                                <button type="button" onClick={handleRemovePhoto} className="remove-photo-button">
                                    <FontAwesomeIcon icon={faTimes} />
                                </button>
                            )}
                        </div>
                    </div>
                    <div className="form-group">
                        <label htmlFor="group-cover-photo">Foto de Capa do Grupo</label>
                        <input
                            type="file"
                            id="group-cover-photo"
                            accept="image/*"
                            onChange={handleCoverPhotoChange}
                            ref={coverPhotoInputRef}
                            disabled={loading}
                            style={{ display: 'none' }}
                        />
                        <div className="file-upload-display">
                            {coverPhotoPreview && <img src={coverPhotoPreview} alt="Pré-visualização" className="photo-preview" />}
                            <label htmlFor="group-cover-photo" className="file-upload-label">
                                <FontAwesomeIcon icon={faCamera} /> {coverPhotoPreview ? 'Mudar Capa' : 'Escolher Capa'}
                            </label>
                            {coverPhotoPreview && (
                                <button type="button" onClick={handleRemoveCoverPhoto} className="remove-photo-button">
                                    <FontAwesomeIcon icon={faTimes} />
                                </button>
                            )}
                        </div>
                    </div>
                    <button type="submit" disabled={loading} className="primary-button submit-group-form-button">
                        {loading ? 'Salvando...' : 'Salvar Alterações'}
                    </button>
                    {error && <p className="error-message">{error}</p>}
                </form>
            </div>
        </div>
    );
}

GroupEditModal.propTypes = {
    group: PropTypes.object.isRequired,
    currentUser: PropTypes.object.isRequired,
    onClose: PropTypes.func.isRequired,
    onUpdateGroup: PropTypes.func.isRequired,
    showToast: PropTypes.func.isRequired,
};

export default GroupEditModal;