// saborconecta_project/saborconecta_frontend/src/RegisterEstablishmentPage.js

import React, { useState, useCallback, useEffect, useRef } from 'react';
import { apiService } from './services/api';
import { useNavigate } from 'react-router-dom';
import LoadingSpinner from './components/LoadingSpinner';
import ErrorMessage from './components/ErrorMessage';
import EmptyState from './components/EmptyState';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBuilding } from '@fortawesome/free-solid-svg-icons';
import PropTypes from 'prop-types';
import { parseErrorMessage } from './utils/errorParser';
import { useAuth } from './hooks/useAuth';

function RegisterEstablishmentPage({ currentUser, onUpdateUser, showToast }) {
    const navigate = useNavigate();
    const { user: authUser } = useAuth();
    
    const [name, setName] = useState('');
    const [description, setDescription] = useState('');
    const [address, setAddress] = useState('');
    const [phoneNumber, setPhoneNumber] = useState('');
    const [website, setWebsite] = useState('');
    const [openingHours, setOpeningHours] = useState({});
    const [isFastFood, setIsFastFood] = useState(false);
    const [profilePicture, setProfilePicture] = useState(null);
    const [coverPhoto, setCoverPhoto] = useState(null);

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [success, setSuccess] = useState(false);
    
    // NOVO: Estado para a localização
    const [location, setLocation] = useState(null);
    const [locationError, setLocationError] = useState('');

    const profilePictureInputRef = useRef(null);
    const coverPhotoInputRef = useRef(null);

    // NOVO: Lógica para obter a localização do usuário
    useEffect(() => {
        if ('geolocation' in navigator) {
            navigator.geolocation.getCurrentPosition(
                (position) => {
                    setLocation({
                        latitude: position.coords.latitude,
                        longitude: position.coords.longitude
                    });
                    showToast("Localização obtida com sucesso!", "success");
                },
                (err) => {
                    setLocationError("Não foi possível obter a sua localização. Por favor, ative a geolocalização no seu navegador.");
                    showToast("Permissão de localização negada.", "error");
                }
            );
        } else {
            setLocationError("O seu navegador não suporta geolocalização.");
            showToast("O seu navegador não suporta geolocalização.", "error");
        }
    }, [showToast]);

    const handleSubmit = useCallback(async (e) => {
        e.preventDefault();
        setError(null);
        setSuccess(false);
        setLoading(true);

        const formData = new FormData();
        formData.append('user', currentUser.id);
        formData.append('name', name);
        formData.append('description', description);
        formData.append('address', address);
        formData.append('phone_number', phoneNumber);
        formData.append('website', website);
        formData.append('opening_hours_json', JSON.stringify(openingHours));
        formData.append('is_fast_food', isFastFood);

        if (location) {
            formData.append('latitude', location.latitude);
            formData.append('longitude', location.longitude);
        }

        if (profilePicture) formData.append('profile_picture', profilePicture);
        if (coverPhoto) formData.append('cover_photo', coverPhoto);
        
        try {
            await apiService.establishments.createEstablishment(formData);
            setSuccess(true);
            showToast("Estabelecimento registrado com sucesso!", "success");
            await onUpdateUser();
            navigate('/establishment-dashboard');
        } catch (err) {
            const errorMessage = parseErrorMessage(err);
            setError(errorMessage);
            showToast(errorMessage, "error");
        } finally {
            setLoading(false);
        }
    }, [currentUser, name, description, address, phoneNumber, website, openingHours, isFastFood, profilePicture, coverPhoto, location, onUpdateUser, navigate, showToast]);

    useEffect(() => {
        if (currentUser && currentUser.is_establishment_owner) {
            showToast("Você já tem um estabelecimento registrado.", "info");
            navigate('/establishment-dashboard');
        }
    }, [currentUser, navigate, showToast]);

    if (!currentUser) {
        return (
            <div className="main-middle">
                <EmptyState
                    icon={faBuilding}
                    title="Acesso Restrito"
                    message="Faça login para registrar seu estabelecimento."
                />
            </div>
        );
    }
    
    return (
        <div className="register-establishment-container">
            <h2><FontAwesomeIcon icon={faBuilding} /> Registrar Seu Estabelecimento</h2>
            <form onSubmit={handleSubmit} noValidate>
                <div className="form-group">
                    <label htmlFor="name">Nome do Estabelecimento *</label>
                    <input type="text" id="name" value={name} onChange={(e) => setName(e.target.value)} required />
                </div>
                <div className="form-group">
                    <label htmlFor="description">Descrição</label>
                    <textarea id="description" value={description} onChange={(e) => setDescription(e.target.value)} rows="3" />
                </div>
                <div className="form-group">
                    <label htmlFor="address">Endereço *</label>
                    <input type="text" id="address" value={address} onChange={(e) => setAddress(e.target.value)} required />
                </div>
                
                {/* Campos de localização removidos, agora são automáticos */}
                <div className="form-group">
                    <label htmlFor="phone_number">Número de Telefone</label>
                    <input type="tel" id="phone_number" value={phoneNumber} onChange={(e) => setPhoneNumber(e.target.value)} />
                </div>
                <div className="form-group">
                    <label htmlFor="website">Website</label>
                    <input type="url" id="website" value={website} onChange={(e) => setWebsite(e.target.value)} />
                </div>

                <div className="form-group checkbox-group">
                    <input type="checkbox" id="is_fast_food" checked={isFastFood} onChange={(e) => setIsFastFood(e.target.checked)} />
                    <label htmlFor="is_fast_food">É Fast-Food?</label>
                </div>

                <div className="form-group">
                    <label htmlFor="profile_picture">Foto de Perfil do Estabelecimento</label>
                    <input type="file" id="profile_picture" accept="image/*" onChange={(e) => setProfilePicture(e.target.files[0])} ref={profilePictureInputRef} />
                </div>
                <div className="form-group">
                    <label htmlFor="cover_photo">Foto de Capa do Estabelecimento</label>
                    <input type="file" id="cover_photo" accept="image/*" onChange={(e) => setCoverPhoto(e.target.files[0])} ref={coverPhotoInputRef} />
                </div>

                <button type="submit" disabled={loading} className="primary-button">
                    {loading ? 'Registrando...' : 'Registrar Estabelecimento'}
                </button>
                {error && <p className="error-message">{error}</p>}
                {locationError && <p className="error-message">{locationError}</p>}
                {success && <p className="success-message">Registro bem-sucedido!</p>}
            </form>
        </div>
    );
}

RegisterEstablishmentPage.propTypes = {
    currentUser: PropTypes.object,
    onUpdateUser: PropTypes.func.isRequired,
    showToast: PropTypes.func.isRequired,
};

export default RegisterEstablishmentPage;