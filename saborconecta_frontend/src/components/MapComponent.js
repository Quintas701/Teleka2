// saborconecta_frontend/src/components/MapComponent.js

import React, { useEffect, useRef } from 'react';
import PropTypes from 'prop-types';
import { MapContainer, TileLayer, Marker, Popup, useMapEvents } from 'react-leaflet';
import MarkerClusterGroup from 'react-leaflet-markercluster';

import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster/dist/MarkerCluster.Default.css';
import 'leaflet.markercluster/dist/MarkerCluster.css';

import L from 'leaflet';
import iconRetinaUrl from 'leaflet/dist/images/marker-icon-2x.png';
import iconUrl from 'leaflet/dist/images/marker-icon.png';
import shadowUrl from 'leaflet/dist/images/marker-shadow.png';

import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faDirections } from '@fortawesome/free-solid-svg-icons';

// Ajuste dos paths do ícone padrão do Leaflet
L.Icon.Default.mergeOptions({
  iconRetinaUrl,
  iconUrl,
  shadowUrl,
});

// ===============================
// Helpers de ícones maiores (44px)
// ===============================
const ICON_BASE_SIZE = 44; // maior e fácil de localizar
const ICON_FONT_SCALE = 0.45; // % do tamanho do pin para o ícone FA

const createFaPinIcon = (bg = 'var(--color-primary)', faClass = 'fa-map-pin', size = ICON_BASE_SIZE) => {
  const fontSize = Math.round(size * ICON_FONT_SCALE);
  return L.divIcon({
    className: 'custom-fa-marker',
    html: `
      <div style="
        background-color:${bg};
        width:${size}px;height:${size}px;
        border-radius:50%;
        display:flex;justify-content:center;align-items:center;
        border:2px solid white;
        box-shadow:0 0 8px rgba(0,0,0,.35);
      ">
        <i class="fas ${faClass}" style="color:#fff;font-size:${fontSize}px;"></i>
      </div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size],        // ponta inferior do pin
    popupAnchor: [0, -size * 0.65],      // popup acima do centro do pin
  });
};

const createUserIcon = (avatarUrl, isCurrentUser = false, size = ICON_BASE_SIZE) => {
  const borderColor = isCurrentUser ? 'var(--color-secondary)' : 'var(--color-primary)';
  const zIndex = isCurrentUser ? 1000 : 600;
  return L.divIcon({
    className: `custom-user-marker ${isCurrentUser ? 'current-user-marker' : ''}`,
    html: `
      <img src="${avatarUrl || 'https://via.placeholder.com/44'}"
           alt="User Avatar"
           style="
             width:${size}px;height:${size}px;border-radius:50%;
             border:3px solid ${borderColor};
             box-shadow:0 0 8px rgba(0,0,0,.35);
             object-fit:cover;
           " />`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size * 0.4],
    zIndexOffset: zIndex,
  });
};

// ===============================
// Componente para enviar viewport
// ===============================
function MapEventsHandler({ onViewportChange }) {
  const map = useMapEvents({
    moveend: () => {
      const bounds = map.getBounds();
      const c = map.getCenter();
      onViewportChange?.({
        center: { lat: c.lat, lng: c.lng },
        zoom: map.getZoom(),
        bounds: {
          south: bounds.getSouth(),
          west: bounds.getWest(),
          north: bounds.getNorth(),
          east: bounds.getEast(),
        },
      });
    },
    zoomend: () => {
      const bounds = map.getBounds();
      const c = map.getCenter();
      onViewportChange?.({
        center: { lat: c.lat, lng: c.lng },
        zoom: map.getZoom(),
        bounds: {
          south: bounds.getSouth(),
          west: bounds.getWest(),
          north: bounds.getNorth(),
          east: bounds.getEast(),
        },
      });
    },
  });
  return null;
}

MapEventsHandler.propTypes = {
  onViewportChange: PropTypes.func,
};

// ===============================
// Abrir direções no Google Maps
// ===============================
const openGoogleMapsDirections = (lat, lon) => {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
  const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
  const scheme = isMobile ? 'comgooglemaps://' : 'https://www.google.com/maps/dir/?api=1';
  const url = isMobile
    ? `${scheme}?daddr=${lat},${lon}&travelmode=driving`
    : `${scheme}&destination=${lat},${lon}&travelmode=driving`;
  window.open(url, '_blank');
};

// ===============================
// MapComponent
// ===============================
function MapComponent({
  center,
  zoom,
  markers,
  onMarkerClick,
  onViewportChange,
  onNavigateToEstablishment,
  onNavigateToGroup,
  onNavigateToProfile,
}) {
  const mapRef = useRef(null);

  // posiciona o mapa com segurança (evita erros de _leaflet_pos)
  useEffect(() => {
    if (
      mapRef.current &&
      center &&
      Number.isFinite(center.lat) &&
      Number.isFinite(center.lng) &&
      Number.isFinite(zoom)
    ) {
      mapRef.current.setView([center.lat, center.lng], zoom, { animate: false });
    }
  }, [center, zoom]);

  return (
    <MapContainer
      center={center}
      zoom={zoom}
      scrollWheelZoom
      preferCanvas
      style={{ height: '100%', width: '100%', minHeight: '400px' }}
      whenCreated={(map) => {
        mapRef.current = map;
      }}
    >
      <TileLayer
        attribution='© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />

      <MapEventsHandler onViewportChange={onViewportChange} />

      <MarkerClusterGroup>
        {markers.map((markerData, index) => {
          // Escolha de ícone por tipo
          let markerIcon;

          switch (markerData.type) {
            case 'current_user':
              markerIcon = createUserIcon(markerData.avatar_url, true);
              break;
            case 'user':
              markerIcon = createUserIcon(markerData.avatar_url, false);
              break;
            case 'establishment':
              markerIcon = createFaPinIcon('var(--color-primary)', 'fa-utensils');
              break;
            case 'event':
              markerIcon = createFaPinIcon('var(--color-secondary)', 'fa-calendar-alt');
              break;
            case 'receita':
              markerIcon = createFaPinIcon('var(--color-success)', 'fa-utensils');
              break;
            default:
              // fallback: usa o padrão do leaflet
              markerIcon = undefined;
          }

          const key = `${markerData.type}-${markerData.id}-${index}`;
          const hasValidCoords =
            Number.isFinite(markerData.lat) && Number.isFinite(markerData.lon);

          if (!hasValidCoords) return null;

          return (
            <Marker
              key={key}
              position={[markerData.lat, markerData.lon]}
              icon={markerIcon}
              eventHandlers={{
                click: () => onMarkerClick?.(markerData),
              }}
            >
              <Popup>
                {/* ESTABELECIMENTO */}
                {markerData.type === 'establishment' && (
                  <div className="map-popup-content">
                    <h4 style={{ marginBottom: 6 }}>{markerData.name}</h4>
                    {markerData.address && (
                      <p style={{ margin: 0, fontSize: '0.9em', color: '#555' }}>
                        Endereço: {markerData.address}
                      </p>
                    )}
                    {markerData.rating != null && (
                      <p style={{ margin: 0, fontSize: '0.9em', color: '#555' }}>
                        Avaliação: {Number(markerData.rating).toFixed(1)}{' '}
                        <span role="img" aria-label="estrela">⭐</span>
                      </p>
                    )}
                    {markerData.is_fast_food && (
                      <p style={{ margin: 0, fontSize: '0.85em', color: '#888' }}>Tipo: Fast-Food</p>
                    )}

                    <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <button
                        onClick={() => onNavigateToEstablishment(markerData.id)}
                        style={{
                          padding: '6px 10px',
                          backgroundColor: 'var(--color-primary)',
                          color: '#fff',
                          border: 'none',
                          borderRadius: 6,
                          cursor: 'pointer',
                          fontSize: '0.9em',
                        }}
                      >
                        Ver Detalhes
                      </button>
                      <button
                        onClick={() => openGoogleMapsDirections(markerData.lat, markerData.lon)}
                        style={{
                          padding: '6px 10px',
                          backgroundColor: 'var(--color-success)',
                          color: '#fff',
                          border: 'none',
                          borderRadius: 6,
                          cursor: 'pointer',
                          fontSize: '0.9em',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                        }}
                      >
                        <FontAwesomeIcon icon={faDirections} />
                        Como Chegar
                      </button>
                    </div>
                  </div>
                )}

                {/* EVENTO */}
                {markerData.type === 'event' && (
                  <div className="map-popup-content">
                    <h4 style={{ marginBottom: 6 }}>{markerData.title}</h4>
                    {markerData.location && (
                      <p style={{ margin: 0, fontSize: '0.9em', color: '#555' }}>
                        Onde: {markerData.location}
                      </p>
                    )}
                    {markerData.start_time && (
                      <p style={{ margin: 0, fontSize: '0.9em', color: '#555' }}>
                        Início:{' '}
                        {new Date(markerData.start_time).toLocaleDateString()}{' '}
                        {new Date(markerData.start_time).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </p>
                    )}
                    {markerData.end_time && (
                      <p style={{ margin: 0, fontSize: '0.9em', color: '#555' }}>
                        Fim:{' '}
                        {new Date(markerData.end_time).toLocaleDateString()}{' '}
                        {new Date(markerData.end_time).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </p>
                    )}
                    {markerData.group_name && (
                      <p style={{ margin: 0, fontSize: '0.85em', color: '#888' }}>
                        Grupo: {markerData.group_name}
                      </p>
                    )}
                    {markerData.group_id && (
                      <button
                        onClick={() => onNavigateToGroup(markerData.group_id)}
                        style={{
                          marginTop: 10,
                          padding: '6px 10px',
                          backgroundColor: 'var(--color-secondary)',
                          color: '#fff',
                          border: 'none',
                          borderRadius: 6,
                          cursor: 'pointer',
                          fontSize: '0.9em',
                        }}
                      >
                        Ver Grupo
                      </button>
                    )}
                  </div>
                )}

                {/* USUÁRIO */}
                {(markerData.type === 'user' || markerData.type === 'current_user') && (
                  <div className="map-popup-content user-popup" style={{ display: 'flex', gap: 10 }}>
                    <img
                      src={markerData.avatar_url || 'https://via.placeholder.com/50'}
                      alt="Avatar"
                      style={{
                        width: 54,
                        height: 54,
                        borderRadius: '50%',
                        objectFit: 'cover',
                        border: '2px solid var(--color-primary)',
                      }}
                    />
                    <div>
                      <h4 style={{ marginBottom: 6 }}>{markerData.name || 'Utilizador'}</h4>
                      {markerData.type === 'current_user' && (
                        <p style={{ margin: 0, fontSize: '0.9em', color: '#555' }}>(Você está aqui)</p>
                      )}
                      <button
                        onClick={() => onNavigateToProfile(markerData.id)}
                        style={{
                          marginTop: 10,
                          padding: '6px 10px',
                          backgroundColor: 'var(--color-gray-dark)',
                          color: '#fff',
                          border: 'none',
                          borderRadius: 6,
                          cursor: 'pointer',
                          fontSize: '0.9em',
                        }}
                      >
                        Ver Perfil
                      </button>
                    </div>
                  </div>
                )}

                {/* RECEITA */}
                {markerData.type === 'receita' && (
                  <div className="map-popup-content">
                    <h4 style={{ marginBottom: 6 }}>{markerData.name || 'Receita'}</h4>
                    {markerData.image_url && (
                      <img
                        src={markerData.image_url}
                        alt={markerData.name || 'Receita'}
                        style={{
                          width: '100%',
                          maxWidth: 240,
                          height: 'auto',
                          borderRadius: 6,
                          marginTop: 6,
                          objectFit: 'cover',
                        }}
                      />
                    )}
                    <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <button
                        onClick={() => onMarkerClick?.(markerData)}
                        style={{
                          padding: '6px 10px',
                          backgroundColor: 'var(--color-primary)',
                          color: '#fff',
                          border: 'none',
                          borderRadius: 6,
                          cursor: 'pointer',
                          fontSize: '0.9em',
                        }}
                      >
                        Ver Receita
                      </button>
                      <button
                        onClick={() => openGoogleMapsDirections(markerData.lat, markerData.lon)}
                        style={{
                          padding: '6px 10px',
                          backgroundColor: 'var(--color-success)',
                          color: '#fff',
                          border: 'none',
                          borderRadius: 6,
                          cursor: 'pointer',
                          fontSize: '0.9em',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                        }}
                      >
                        <FontAwesomeIcon icon={faDirections} />
                        Como Chegar
                      </button>
                    </div>
                  </div>
                )}
              </Popup>
            </Marker>
          );
        })}
      </MarkerClusterGroup>
    </MapContainer>
  );
}

MapComponent.propTypes = {
  center: PropTypes.shape({
    lat: PropTypes.number.isRequired,
    lng: PropTypes.number.isRequired,
  }).isRequired,
  zoom: PropTypes.number.isRequired,
  markers: PropTypes.arrayOf(
    PropTypes.shape({
      lat: PropTypes.number.isRequired,
      lon: PropTypes.number.isRequired,
      type: PropTypes.string.isRequired, // 'establishment' | 'event' | 'user' | 'current_user' | 'receita' | ...
      id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
      name: PropTypes.string,
      title: PropTypes.string,
      address: PropTypes.string,
      location: PropTypes.string,
      rating: PropTypes.number,
      is_fast_food: PropTypes.bool,
      start_time: PropTypes.string,
      end_time: PropTypes.string,
      group_id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
      group_name: PropTypes.string,
      avatar_url: PropTypes.string,
      image_url: PropTypes.string,
    })
  ).isRequired,
  onMarkerClick: PropTypes.func, // opcional (usado para receitas, etc.)
  onViewportChange: PropTypes.func.isRequired,
  onNavigateToEstablishment: PropTypes.func.isRequired,
  onNavigateToGroup: PropTypes.func.isRequired,
  onNavigateToProfile: PropTypes.func.isRequired,
};

export default MapComponent;
