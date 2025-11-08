// Funções de utilidade movidas de MarketplacePage.js

export const getDeliveryKm = (v) => {
    const a = typeof v?.delivery_radius_km === 'number' ? v.delivery_radius_km : undefined;
    const b = typeof v?.delivery_radius === 'number' ? v.delivery_radius : undefined;
    return typeof a === 'number' ? a : (typeof b === 'number' ? b : 0);
};

export const hasPickup = (v) => !!(v?.pickup_available ?? v?.supports_pickup ?? v?.pickup ?? false);

export const getVendorCoords = (v) => {
    const pick = (...keys) => {
        for (const k of keys) {
            const val = k.split('.').reduce((acc, part) => (acc && acc[part] != null ? acc[part] : undefined), v);
            if (val != null) return val;
        }
        return undefined;
    };
    let lat = pick('latitude', 'lat', 'location.lat');
    let lng = pick('longitude', 'lon', 'lng', 'location.lng');
    lat = lat != null ? Number(lat) : undefined;
    lng = lng != null ? Number(lng) : undefined;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    return { lat, lng };
};

const toRad = (deg) => (deg * Math.PI) / 180;

export const haversineKm = (a, b) => {
    if (!a || !b) return Infinity;
    const R = 6371;
    const dLat = toRad(b.lat - a.lat);
    const dLon = toRad(b.lng - a.lng);
    const s1 = Math.sin(dLat / 2) ** 2;
    const s2 = Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
    const c = 2 * Math.asin(Math.sqrt(s1 + s2));
    return R * c;
};

export const formatKm = (v) => (Number.isFinite(v) ? `${v.toFixed(v < 10 ? 1 : 0)} km` : '—');