// src/pages/CulinaryMapPage.js
import React, { useState, useEffect, useCallback } from 'react';
import { apiService } from '../services/api';
import MapComponent from '../components/MapComponent';
import LoadingSpinner from '../components/LoadingSpinner';
import ErrorMessage from '../components/ErrorMessage';
import { useInteraction } from '../context/InteractionContext';

// Centro aproximado de Angola
const ANGOLA_CENTER = { lat: -12.5, lng: 18.5 };
const INITIAL_ZOOM = 6;

// util de timeout para evitar loading infinito
function withTimeout(promise, ms = 8000) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms)),
  ]);
}

function CulinaryMapPage() {
  const { onShowPostDetail } = useInteraction();
  const [recipeMarkers, setRecipeMarkers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [mapCenter, setMapCenter] = useState(ANGOLA_CENTER);
  const [mapZoom, setMapZoom] = useState(INITIAL_ZOOM);

  const fetchMapData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const raw = await withTimeout(apiService.receitas.fetchMapaCulinario(), 8000);

      // aceita tanto {results: []} quanto []
      const list = Array.isArray(raw?.results) ? raw.results : (Array.isArray(raw) ? raw : []);

      // filtra coordenadas inválidas
      const markers = list
        .filter(r => Number.isFinite(r?.latitude) && Number.isFinite(r?.longitude))
        .map(r => ({
          lat: Number(r.latitude),
          lon: Number(r.longitude),
          type: 'receita',
          id: r.id,
          name: r.titulo || 'Receita',
          image_url: r.image_url || r.imagem_url || null,
        }));

      setRecipeMarkers(markers);
    } catch (err) {
      console.error('Erro ao carregar dados do mapa culinário:', err);
      setError('Não foi possível carregar os dados do mapa culinário.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchMapData(); }, [fetchMapData]);

  const handleMarkerClick = useCallback((markerData) => {
    onShowPostDetail(markerData);
  }, [onShowPostDetail]);

  const handleViewportChange = useCallback((vp) => {
    if (!vp?.center || !Number.isFinite(vp.zoom)) return;
    setMapCenter(vp.center);
    setMapZoom(vp.zoom);
  }, []);

  if (loading) return <LoadingSpinner text="A carregar o mapa culinário..." />;
  if (error)   return <ErrorMessage message={error} onRetry={fetchMapData} />;

  return (
    <div className="culinary-map-page-container">
      <header className="culinary-map-header">
        <h1>Mapa Culinário de Angola</h1>
        <p>Explore as receitas e os sabores de cada região.</p>
      </header>
      <div className="map-display-area">
        <MapComponent
          center={mapCenter}
          zoom={mapZoom}
          markers={recipeMarkers}
          onMarkerClick={handleMarkerClick}
          onViewportChange={handleViewportChange}
          onNavigateToEstablishment={() => {}}
          onNavigateToGroup={() => {}}
          onNavigateToProfile={() => {}}
        />
      </div>
    </div>
  );
}

export default CulinaryMapPage;
