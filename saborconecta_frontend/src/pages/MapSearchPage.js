// Para: src/pages/MapSearchPage.js
import React, { useState, useEffect, useCallback, useRef } from 'react';
import MapComponent from '../components/MapComponent';
import LoadingSpinner from '../components/LoadingSpinner';
import ErrorMessage from '../components/ErrorMessage';
import { apiService } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { websocketService } from '../services/websocketService';
import PropTypes from 'prop-types';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faMapMarkedAlt, faUtensils, faCalendarAlt, faFilter, faSearch, faLocationCrosshairs, faBan, faUserCircle } from '@fortawesome/free-solid-svg-icons';
import { useInteraction } from '../context/InteractionContext';

// ========================================================================
const LUANDA_CENTER = { lat: -8.838333, lng: 13.234444 };
const DEFAULT_ZOOM = 13;
const LOCATION_THROTTLE_INTERVAL = 5000;

function MapSearchPage() {
  const { authUser, currentUser, loadingAuth, setAuthUser } = useAuth();
  const { showToast, onNavigateToEstablishment, onNavigateToGroup, onNavigateToProfile } = useInteraction();

  const [mapCenter, setMapCenter] = useState(LUANDA_CENTER);
  const [mapZoom, setMapZoom] = useState(DEFAULT_ZOOM);
  const [mapBounds, setMapBounds] = useState(null);

  const [establishments, setEstablishments] = useState([]);
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [selectedFilterType, setSelectedFilterType] = useState('establishments');
  const [searchTerm, setSearchTerm] = useState('');

  const [selectedCuisine, setSelectedCuisine] = useState('');
  const [isVeganFilter, setIsVeganFilter] = useState(false);

  const searchInputRef = useRef(null);
  const lastLocationSendTime = useRef(0);

  const [isLocationSharingActive, setIsLocationSharingActive] = useState(true);
  const watchId = useRef(null);

  const [otherUsersLocations, setOtherUsersLocations] = useState({});

  const fetchDataForMap = useCallback(async (currentBounds, currentFilterType, currentSearchTerm) => {
    if (!currentBounds) return;

    setLoading(true);
    setError(null);

    const bboxString = `${currentBounds.west},${currentBounds.south},${currentBounds.east},${currentBounds.north}`;
    let queryParams = `bbox=${bboxString}`;

    if (currentSearchTerm) {
      queryParams += `&q=${encodeURIComponent(currentSearchTerm)}`;
    }

    if (selectedCuisine) {
        queryParams += `&categoria=${encodeURIComponent(selectedCuisine)}`;
    }
    if (isVeganFilter) {
        queryParams += `&vegano=true`;
    }

    try {
      if (currentFilterType === 'establishments') {
        const response = await apiService.geo.fetchEstablishments(queryParams);
        const mappedMarkers = (response.results || []).map(est => ({
          lat: est.latitude,
          lon: est.longitude,
          type: 'establishment',
          id: est.id,
          name: est.name,
          address: est.address,
          rating: est.average_rating,
          is_fast_food: est.is_fast_food,
        }));
        setEstablishments(mappedMarkers);
        setEvents([]);
      } else {
        const response = await apiService.geo.fetchEvents(queryParams);
        const mappedMarkers = (response.results || []).map(event => ({
          lat: event.event_latitude,
          lon: event.event_longitude,
          type: 'event',
          id: event.id,
          title: event.title,
          location: event.location,
          start_time: event.start_time,
          end_time: event.end_time,
          group_id: event.group,
          group_name: event.group_info ? event.group_info.name : 'N/A',
        }));
        setEvents(mappedMarkers);
        setEstablishments([]);
      }
    } catch (err) {
      console.error("Erro ao carregar dados do mapa:", err);
      setError("Não foi possível carregar os dados no mapa.");
      showToast("Erro ao carregar dados do mapa.", "error");
    } finally {
      setLoading(false);
    }
  }, [showToast, selectedCuisine, isVeganFilter]);

  const getUserLocation = useCallback(() => {
    if (!navigator.geolocation) {
      showToast("Seu navegador não suporta geolocalização.", "error");
      return;
    }

    if (watchId.current) {
        navigator.geolocation.clearWatch(watchId.current);
        watchId.current = null;
    }

    if (!isLocationSharingActive) {
        showToast("Partilha de localização desativada.", "info");
        return;
    }

    showToast("A obter sua localização...", "info");
    watchId.current = navigator.geolocation.watchPosition(
      (position) => {
        const userLat = position.coords.latitude;
        const userLon = position.coords.longitude;
        const newCenter = { lat: userLat, lng: userLon };

        setMapCenter(newCenter);

        if (authUser && authUser.token && (Date.now() - lastLocationSendTime.current > LOCATION_THROTTLE_INTERVAL)) {
          websocketService.send('user_location_update', {
            latitude: userLat,
            longitude: userLon,
          });
          lastLocationSendTime.current = Date.now();
        }
      },
      (geoError) => {
        console.warn("Erro ao obter localização do usuário:", geoError);
        if (geoError.code === geoError.PERMISSION_DENIED) {
          showToast("Permissão de localização negada. Ative nas configurações do navegador.", "error");
          setIsLocationSharingActive(false);
        } else {
          showToast("Não foi possível obter sua localização. Usando localização padrão.", "info");
        }
        if (watchId.current) {
            navigator.geolocation.clearWatch(watchId.current);
            watchId.current = null;
        }
        setMapCenter(LUANDA_CENTER);
      },
      { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 }
    );
  }, [authUser, showToast, isLocationSharingActive]);

  useEffect(() => {
    if (authUser) {
      getUserLocation();
    } else {
      if (watchId.current) {
        navigator.geolocation.clearWatch(watchId.current);
        watchId.current = null;
      }
      setIsLocationSharingActive(false);
    }
  }, [authUser, getUserLocation, isLocationSharingActive]);

  const toggleLocationSharing = useCallback(() => {
      const newState = !isLocationSharingActive;
      setIsLocationSharingActive(newState);
      if (!newState && authUser) {
        websocketService.send('user_location_stop', { userId: authUser.id });
      }
  }, [isLocationSharingActive, authUser]);


  useEffect(() => {
    const handleLocationUpdateMessage = (payload) => {
      if (authUser && payload.user_id === authUser.id) {
        return;
      }

      setOtherUsersLocations(prevLocations => ({
        ...prevLocations,
        [payload.user_id]: {
          lat: payload.latitude,
          lon: payload.longitude,
          username: payload.username,
          avatar_url: payload.avatar_url,
          nome_completo: payload.nome_completo,
        },
      }));
    };

    const handleLocationRemoveMessage = (payload) => {
        if (authUser && payload.user_id === authUser.id) {
            return;
        }
        setOtherUsersLocations(prevLocations => {
            const newLocations = { ...prevLocations };
            delete newLocations[payload.user_id];
            return newLocations;
        });
        showToast(`${payload.username || 'Um usuário'} saiu do mapa.`, "info");
    };


    const handleError = (errorPayload) => {
        console.error("WebSocket Error:", errorPayload);
        showToast(`Erro no WebSocket: ${errorPayload.message}`, "error");
    };

    websocketService.on('user_location_update', handleLocationUpdateMessage);
    websocketService.on('user_location_remove', handleLocationRemoveMessage);
    websocketService.on('error', handleError);

    return () => {
      websocketService.off('user_location_update', handleLocationUpdateMessage);
      websocketService.off('user_location_remove', handleLocationRemoveMessage);
      websocketService.off('error', handleError);
    };
  }, [authUser, showToast]);


  const handleViewportChange = useCallback((newViewport) => {
    setMapCenter(newViewport.center);
    setMapZoom(newViewport.zoom);
    setMapBounds(newViewport.bounds);
    fetchDataForMap(newViewport.bounds, selectedFilterType, searchTerm);
  }, [fetchDataForMap, selectedFilterType, searchTerm]);

  const handleFilterTypeChange = useCallback((type) => {
    setSelectedFilterType(type);
    setEstablishments([]);
    setEvents([]);
    fetchDataForMap(mapBounds, type, searchTerm);
  }, [mapBounds, searchTerm, fetchDataForMap]);

  const handleSearchSubmit = useCallback((e) => {
    e.preventDefault();
    const query = searchInputRef.current.value;
    setSearchTerm(query);
    fetchDataForMap(mapBounds, selectedFilterType, query);
  }, [mapBounds, selectedFilterType, fetchDataForMap]);

  useEffect(() => {
    if (mapBounds) {
      fetchDataForMap(mapBounds, selectedFilterType, searchTerm);
    }
  }, [mapBounds, selectedFilterType, searchTerm, fetchDataForMap]);

  const markersToDisplay = selectedFilterType === 'establishments' ? establishments : events;

  const allMarkersToDisplay = [
    ...markersToDisplay,
    ...Object.values(otherUsersLocations).map(loc => ({
      lat: loc.lat,
      lon: loc.lon,
      type: 'user',
      id: loc.user_id,
      name: loc.nome_completo || loc.username,
      avatar_url: loc.avatar_url,
    })),
    ...(isLocationSharingActive && currentUser && mapCenter.lat !== null && mapCenter.lng !== null ? [
      {
        lat: mapCenter.lat,
        lon: mapCenter.lng,
        type: 'current_user',
        id: currentUser.id,
        name: currentUser.nome_completo || currentUser.username,
        avatar_url: currentUser.perfil?.avatar_url,
      }
    ] : [])
  ];

return (
    <div className="map-search-page-container">
        <div className="map-controls">
            <h2><FontAwesomeIcon icon={faMapMarkedAlt} /> Explorar no Mapa</h2>
            <p>Encontre estabelecimentos e eventos próximos a você ou em qualquer lugar do mundo.</p>

            <form onSubmit={handleSearchSubmit} className="search-input-container">
                <input
                    type="text"
                    placeholder="Buscar por nome ou endereço..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    ref={searchInputRef}
                    className="search-input-full-width"
                />
                <button type="submit" className="action-button primary-button"><FontAwesomeIcon icon={faSearch} /> Buscar</button>
            </form>

            <div className="advanced-filters">
                <select value={selectedCuisine} onChange={(e) => setSelectedCuisine(e.target.value)}>
                    <option value="">Todas as Culinárias</option>
                    <option value="Angolana">Angolana</option>
                    <option value="Portuguesa">Portuguesa</option>
                    <option value="Italiana">Italiana</option>
                    <option value="Asiática">Asiática</option>
                </select>

                <div className="checkbox-filter">
                    <input
                        type="checkbox"
                        id="vegan-filter"
                        checked={isVeganFilter}
                        onChange={(e) => setIsVeganFilter(e.target.checked)}
                    />
                    <label htmlFor="vegan-filter">Amigável a Veganos</label>
                </div>
            </div>

            <div className="filter-buttons">
                <button
                    onClick={() => handleFilterTypeChange('establishments')}
                    className={`filter-button ${selectedFilterType === 'establishments' ? 'active' : ''}`}
                >
                    <FontAwesomeIcon icon={faUtensils} /> Estabelecimentos
                </button>
                <button
                    onClick={() => handleFilterTypeChange('events')}
                    className={`filter-button ${selectedFilterType === 'events' ? 'active' : ''}`}
                >
                    <FontAwesomeIcon icon={faCalendarAlt} /> Eventos
                </button>
            </div>

            {authUser && (
                <div className="location-sharing-control">
                    <button
                        onClick={toggleLocationSharing}
                        className={`action-button ${isLocationSharingActive ? 'active' : 'inactive'}`}
                    >
                        <FontAwesomeIcon icon={isLocationSharingActive ? faLocationCrosshairs : faBan} />
                        {isLocationSharingActive ? 'Partilha de Localização ON' : 'Partilha de Localização OFF'}
                    </button>
                </div>
            )}
        </div>

        <div className="map-display-area">
            {error && <ErrorMessage message={error} onRetry={() => fetchDataForMap(mapBounds, selectedFilterType, searchTerm)} />}
            {loading && <LoadingSpinner overlay text={`Carregando ${selectedFilterType === 'establishments' ? 'estabelecimentos' : 'eventos'}...`} />}

            <MapComponent
                center={mapCenter}
                zoom={mapZoom}
                markers={allMarkersToDisplay}
                onViewportChange={handleViewportChange}
                onNavigateToEstablishment={onNavigateToEstablishment}
                onNavigateToGroup={onNavigateToGroup}
                onNavigateToProfile={onNavigateToProfile}
            />
            <div className="map-legend">
                <h4>Legenda</h4>
                <div className="legend-item">
                    <div className="legend-icon user-icon"></div><span>Você / Amigos</span>
                </div>
                <div className="legend-item">
                    <div className="legend-icon establishment-icon"></div><span>Estabelecimentos</span>
                </div>
                <div className="legend-item">
                    <div className="legend-icon event-icon"></div><span>Eventos</span>
                </div>
            </div>
        </div>

        <div className="map-results-summary">
            {selectedFilterType === 'establishments' && <p>Mostrando {establishments.length} estabelecimentos no mapa.</p>}
            {selectedFilterType === 'events' && <p>Mostrando {events.length} eventos no mapa.</p>}
        </div>
    </div>
);
}

MapSearchPage.propTypes = {};
export default MapSearchPage;