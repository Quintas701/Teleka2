// saborconecta_project/saborconecta_frontend/src/pages/EstablishmentDetailPage.js

import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { apiService } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import LoadingSpinner from '../components/LoadingSpinner';
import ErrorMessage from '../components/ErrorMessage';
import EmptyState from '../components/EmptyState';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
    faBuilding, faStar, faMapMarkerAlt, faPhone, faGlobe, faClock,
    faUtensils, faTags, faCalendarAlt, faImage, faVideo, faArrowLeft,
    faCheckCircle, faStore, faSpinner // Ícones corrigidos e adicionados
} from '@fortawesome/free-solid-svg-icons';
import PropTypes from 'prop-types';
import { parseErrorMessage } from '../utils/errorParser';
import { useInteraction } from '../context/InteractionContext';

function EstablishmentDetailPage({ currentUser }) {
    const { establishmentId } = useParams();
    const navigate = useNavigate();
    const { showToast, onNavigateToProfile } = useInteraction();
    const { user: authUser } = useAuth();

    const [establishment, setEstablishment] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [activeTab, setActiveTab] = useState('info'); // 'info', 'menu', 'promotions', 'gallery'

    const [menuItems, setMenuItems] = useState([]);
    const [promotions, setPromotions] = useState([]);
    const [events, setEvents] = useState([]);
    const [userMedia, setUserMedia] = useState([]);
    const [loadingContent, setLoadingContent] = useState(true);

    const [isCheckingIn, setIsCheckingIn] = useState(false);
    const [userLocation, setUserLocation] = useState(null);

    const checkInRadius = 500; // Raio de 500 metros para o check-in

    const fetchEstablishmentDetails = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const data = await apiService.establishments.fetchDetail(establishmentId);
            setEstablishment(data);
        } catch (err) {
            const errorMessage = parseErrorMessage(err);
            setError(`Não foi possível carregar os detalhes do estabelecimento: ${errorMessage}`);
            showToast("Erro ao carregar detalhes do estabelecimento.", "error");
        } finally {
            setLoading(false);
        }
    }, [establishmentId, showToast]);

    const fetchTabContent = useCallback(async () => {
        setLoadingContent(true);
        try {
            switch (activeTab) {
                case 'menu':
                    const menuData = await apiService.establishments.fetchMenu(establishmentId);
                    setMenuItems(menuData || []);
                    break;
                case 'promotions':
                    const promosData = await apiService.establishments.fetchPromotions(establishmentId);
                    setPromotions(promosData || []);
                    const eventsData = await apiService.establishments.fetchEvents(establishmentId);
                    setEvents(eventsData || []);
                    break;
                case 'gallery':
                    // Assumindo um endpoint para buscar mídias de utilizadores
                    const mediaData = await apiService.establishments.fetchUserMedia(establishmentId);
                    setUserMedia(mediaData || []);
                    break;
                default:
                    setMenuItems([]);
                    setPromotions([]);
                    setEvents([]);
                    setUserMedia([]);
                    break;
            }
        } catch (err) {
            console.error(`Erro ao carregar conteúdo da aba '${activeTab}':`, err);
            showToast(`Erro ao carregar conteúdo.`, "error");
        } finally {
            setLoadingContent(false);
        }
    }, [activeTab, establishmentId, showToast]);

    const handleCheckIn = useCallback(async () => {
        if (!currentUser || !userLocation) {
            showToast("Não foi possível fazer check-in. Verifique a sua localização.", "error");
            return;
        }

        setIsCheckingIn(true);
        try {
            // Supondo um novo endpoint para check-in
            const response = await apiService.establishments.checkIn(establishmentId, userLocation);
            showToast(response.message || "Check-in realizado com sucesso!", "success");
            // Atualizar perfil para exibir novos badges, se houver
            onNavigateToProfile(currentUser.id);
        } catch (err) {
            const errorMessage = parseErrorMessage(err);
            showToast(`Falha no check-in: ${errorMessage}`, "error");
        } finally {
            setIsCheckingIn(false);
        }
    }, [currentUser, userLocation, establishmentId, showToast, onNavigateToProfile]);

    useEffect(() => {
        fetchEstablishmentDetails();
    }, [fetchEstablishmentDetails]);

    useEffect(() => {
        if (establishment) {
            fetchTabContent();
        }
    }, [establishment, activeTab, fetchTabContent]);

    useEffect(() => {
        if ('geolocation' in navigator) {
            navigator.geolocation.getCurrentPosition((position) => {
                setUserLocation({
                    latitude: position.coords.latitude,
                    longitude: position.coords.longitude
                });
            });
        }
    }, []);

    if (loading) {
        return <div className="main-middle"><LoadingSpinner text="Carregando estabelecimento..." /></div>;
    }
    if (error) {
        return <div className="main-middle"><ErrorMessage title="Erro no Estabelecimento" message={error} onRetry={fetchEstablishmentDetails} /></div>;
    }
    if (!establishment) {
        return <div className="main-middle"><EmptyState title="Estabelecimento não encontrado" message="O estabelecimento solicitado não existe." icon={faBuilding} /></div>;
    }

    const renderTabContent = () => {
        if (loadingContent) {
            return <LoadingSpinner text="Carregando conteúdo..." />;
        }
        
        switch (activeTab) {
            case 'info':
                return (
                    <div className="establishment-info-section">
                        <h3>Sobre</h3>
                        <p>{establishment.description || "Nenhuma descrição fornecida."}</p>
                        <ul>
                            <li><FontAwesomeIcon icon={faMapMarkerAlt} className="fa-icon" /> {establishment.address}</li>
                            {establishment.phone_number && <li><FontAwesomeIcon icon={faPhone} className="fa-icon" /> {establishment.phone_number}</li>}
                            {establishment.website && <li><FontAwesomeIcon icon={faGlobe} className="fa-icon" /> <a href={establishment.website} target="_blank" rel="noopener noreferrer">{establishment.website}</a></li>}
                            {establishment.opening_hours_json && (
                                <li>
                                    <FontAwesomeIcon icon={faClock} className="fa-icon" /> Horário:
                                    <ul>
                                        {Object.entries(establishment.opening_hours_json).map(([day, hours]) => (
                                            <li key={day}>{day}: {hours}</li>
                                        ))}
                                    </ul>
                                </li>
                            )}
                        </ul>
                    </div>
                );
            case 'menu':
                return (
                    <div className="establishment-menu-section">
                        <h3>Menu <FontAwesomeIcon icon={faUtensils} /></h3>
                        {menuItems.length === 0 ? (
                            <EmptyState title="Menu Vazio" message="Nenhum item no menu ainda." icon={faUtensils} />
                        ) : (
                            <div className="menu-items-grid">
                                {menuItems.map(item => (
                                    <div key={item.id} className="menu-item-card">
                                        <img src={item.image_url} alt={item.name} />
                                        <h4>{item.name}</h4>
                                        <p>{item.description}</p>
                                        <span className="price">{item.price} Kz</span>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                );
            case 'promotions':
                return (
                    <div className="establishment-promotions-section">
                        <h3>Promoções & Eventos</h3>
                        <div className="promotions-list">
                            {promotions.length > 0 ? (
                                promotions.map(p => (
                                    <div key={p.id} className="promotion-card">
                                        <h4>{p.title}</h4>
                                        <p>{p.description}</p>
                                        <span className="dates">{p.start_date} - {p.end_date}</span>
                                    </div>
                                ))
                            ) : (
                                <EmptyState title="Sem Promoções" message="Nenhuma promoção ativa no momento." icon={faTags} />
                            )}
                        </div>
                        <div className="events-list" style={{ marginTop: '30px' }}>
                            {events.length > 0 ? (
                                events.map(e => (
                                    <div key={e.id} className="event-card">
                                        <h4>{e.title}</h4>
                                        <p>{e.description}</p>
                                        <span className="dates">{e.start_time} - {e.end_time}</span>
                                    </div>
                                ))
                            ) : (
                                <EmptyState title="Sem Eventos" message="Nenhum evento agendado." icon={faCalendarAlt} />
                            )}
                        </div>
                    </div>
                );
            case 'gallery':
                return (
                    <div className="establishment-gallery-section">
                        <h3>Galeria de Clientes <FontAwesomeIcon icon={faImage} /></h3>
                        {userMedia.length === 0 ? (
                             <EmptyState title="Galeria Vazia" message="Nenhum cliente publicou fotos ou vídeos deste local ainda." icon={faImage} />
                        ) : (
                            <div className="media-grid">
                                {userMedia.map(media => (
                                    <div key={media.id} className="media-item" onClick={() => { /* lógica para abrir o modal de visualização */ }}>
                                        {media.type === 'video' ? (
                                            <video src={media.url} controls={false} />
                                        ) : (
                                            <img src={media.url} alt="Mídia do cliente" />
                                        )}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                );
            default:
                return null;
        }
    };

    const isOwner = currentUser?.id === establishment.user?.id;
    const isNear = userLocation && establishment.location && (
        // Lógica de cálculo de distância (exemplo simplificado)
        // A lógica mais precisa estaria no backend
        Math.abs(userLocation.latitude - establishment.location.latitude) < 0.005 &&
        Math.abs(userLocation.longitude - establishment.location.longitude) < 0.005
    );

    return (
        <div className="main-container-single-column">
            <div className="establishment-detail-page-container">
                <div className="establishment-header-section">
                    <img src={establishment.cover_photo_url} alt="Capa" className="establishment-cover-photo" />
                    <div className="establishment-profile-picture-wrapper">
                        <img src={establishment.profile_picture_url} alt="Perfil" className="establishment-profile-picture" />
                    </div>
                    <div className="establishment-header-content">
                        <h1>{establishment.name}</h1>
                        <p>{establishment.description}</p>
                        <div className="establishment-rating-summary">
                            <span className="star-rating-display">
                                {[...Array(5)].map((_, i) => (
                                    <FontAwesomeIcon key={i} icon={faStar} className={i < establishment.average_rating ? "star-filled" : "star-empty"} />
                                ))}
                            </span>
                            <span>({establishment.total_reviews} avaliações)</span>
                        </div>
                        <div className="establishment-header-actions">
                            {isOwner && (
                                <button className="action-button" onClick={() => navigate(`/establishment-dashboard`)}>
                                    <FontAwesomeIcon icon={faStore} /> Ir para o Dashboard
                                </button>
                            )}
                            {currentUser && !isOwner && (
                                <button
                                    className="action-button primary-button"
                                    onClick={handleCheckIn}
                                    disabled={!isNear || isCheckingIn}
                                    title={!isNear ? "Você precisa estar perto do local para fazer check-in." : "Fazer check-in neste local"}
                                >
                                    {isCheckingIn ? <FontAwesomeIcon icon={faSpinner} spin /> : <FontAwesomeIcon icon={faCheckCircle} />}
                                    Fazer Check-in
                                </button>
                            )}
                        </div>
                    </div>
                </div>

                <div className="establishment-tabs">
                    <button className={`tab-button ${activeTab === 'info' ? 'active' : ''}`} onClick={() => setActiveTab('info')}>
                        <FontAwesomeIcon icon={faBuilding} /> Info
                    </button>
                    <button className={`tab-button ${activeTab === 'menu' ? 'active' : ''}`} onClick={() => setActiveTab('menu')}>
                        <FontAwesomeIcon icon={faUtensils} /> Menu
                    </button>
                    <button className={`tab-button ${activeTab === 'promotions' ? 'active' : ''}`} onClick={() => setActiveTab('promotions')}>
                        <FontAwesomeIcon icon={faTags} /> Promoções & Eventos
                    </button>
                    <button className={`tab-button ${activeTab === 'gallery' ? 'active' : ''}`} onClick={() => setActiveTab('gallery')}>
                        <FontAwesomeIcon icon={faImage} /> Galeria
                    </button>
                </div>
                
                <div className="tab-content">
                    {renderTabContent()}
                </div>
            </div>
        </div>
    );
}

EstablishmentDetailPage.propTypes = {
    currentUser: PropTypes.object,
};

export default EstablishmentDetailPage;