import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Crosshair, MapPin, Search, X } from 'lucide-react';
import type { Order, StoreConfig } from '../types';
import { NEARBY_PRESET_LANDMARKS } from '../lib/seedData';
import { haversineDistanceKm } from '../lib/geo';

interface GeocodeSuggestion {
  placeId: string;
  displayName: string;
  lat: number;
  lng: number;
}

interface DeliveryMapProps {
  store: StoreConfig;
  selectedLocation?: { lat: number; lng: number; address: string } | null;
  onSelectLocation?: (loc: { lat: number; lng: number; address: string; landmark?: string }) => void;
  activeOrders?: Order[];
  showSearch?: boolean;
  showRoute?: boolean;
  onRoadDistance?: (km: number, mins: number) => void;
  heightClass?: string;
  interactivePin?: boolean;
}

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createPinIcon(color: string, size = 28) {
  return L.divIcon({
    className: 'sgj-map-pin',
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px 9999px 9999px 0;transform:rotate(-45deg);background:${color};border:3px solid #ffffff;box-shadow:0 4px 10px rgba(0,0,0,0.28);display:flex;align-items:center;justify-content:center;"><div style="width:${Math.round(
      size * 0.32
    )}px;height:${Math.round(size * 0.32)}px;border-radius:9999px;background:#ffffff;transform:rotate(45deg);"></div></div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size],
    popupAnchor: [0, -size],
  });
}

export function DeliveryMap({
  store,
  selectedLocation,
  onSelectLocation,
  activeOrders,
  showSearch = true,
  showRoute = true,
  onRoadDistance,
  heightClass = 'h-[340px]',
  interactivePin = true,
}: DeliveryMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const circleRef = useRef<L.Circle | null>(null);
  const storeMarkerRef = useRef<L.Marker | null>(null);
  const customerMarkerRef = useRef<L.Marker | null>(null);
  const routeLineRef = useRef<L.Polyline | null>(null);
  const ordersLayerRef = useRef<L.LayerGroup | null>(null);
  const onSelectRef = useRef(onSelectLocation);
  const onRoadRef = useRef(onRoadDistance);

  const [searchText, setSearchText] = useState('');
  const [suggestions, setSuggestions] = useState<GeocodeSuggestion[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);

  useEffect(() => {
    onSelectRef.current = onSelectLocation;
    onRoadRef.current = onRoadDistance;
  });

  const distanceKm = selectedLocation
    ? haversineDistanceKm(store.lat, store.lng, selectedLocation.lat, selectedLocation.lng)
    : null;
  const isEligible = distanceKm === null ? true : distanceKm <= store.deliveryRadiusKm;

  // Initialize Leaflet map once with OpenStreetMap tiles (free open API, no API key needed)
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [store.lat, store.lng],
      zoom: 12,
      zoomControl: true,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    ordersLayerRef.current = L.layerGroup().addTo(map);

    if (interactivePin) {
      map.on('click', async (ev: L.LeafletMouseEvent) => {
        if (!onSelectRef.current) return;
        const { lat, lng } = ev.latlng;
        onSelectRef.current({
          lat,
          lng,
          address: `Pinned location (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
        });
        try {
          const resp = await fetch(`/api/reverse-geocode?lat=${lat}&lng=${lng}`);
          if (resp.ok) {
            const data = (await resp.json()) as { address?: string };
            if (data.address && onSelectRef.current) {
              onSelectRef.current({ lat, lng, address: data.address });
            }
          }
        } catch {
          // Keep fallback coordinate string
        }
      });
    }

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      circleRef.current = null;
      storeMarkerRef.current = null;
      customerMarkerRef.current = null;
      routeLineRef.current = null;
      ordersLayerRef.current = null;
    };
  }, [interactivePin, store.lat, store.lng]);

  // Keep store pin & delivery radius circle synced
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const color = isEligible ? '#d9480f' : '#dc2626';
    const fill = isEligible ? '#fb923c' : '#ef4444';

    if (!circleRef.current) {
      circleRef.current = L.circle([store.lat, store.lng], {
        radius: store.deliveryRadiusKm * 1000,
        color,
        weight: 2,
        opacity: 0.8,
        fillColor: fill,
        fillOpacity: 0.12,
      }).addTo(map);
    } else {
      circleRef.current.setLatLng([store.lat, store.lng]);
      circleRef.current.setRadius(store.deliveryRadiusKm * 1000);
      circleRef.current.setStyle({ color, fillColor: fill });
    }

    if (!storeMarkerRef.current) {
      storeMarkerRef.current = L.marker([store.lat, store.lng], {
        icon: createPinIcon('#d9480f', 30),
        title: store.name,
      })
        .addTo(map)
        .bindPopup(
          `<div style="min-width:160px"><strong>${escapeHtml(store.name)}</strong><br/><span style="font-size:12px;color:#525252">${escapeHtml(store.address)}</span><br/><span style="font-size:11px;color:#c2410c;font-weight:600">${store.deliveryRadiusKm} km delivery radius</span></div>`
        );
    } else {
      storeMarkerRef.current.setLatLng([store.lat, store.lng]);
    }
  }, [store.lat, store.lng, store.deliveryRadiusKm, store.name, store.address, isEligible]);

  // Keep customer marker synced + optional OSRM road route polyline
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!selectedLocation) {
      customerMarkerRef.current?.remove();
      customerMarkerRef.current = null;
      routeLineRef.current?.remove();
      routeLineRef.current = null;
      return;
    }

    const pinColor = isEligible ? '#15803d' : '#dc2626';
    if (!customerMarkerRef.current) {
      const marker = L.marker([selectedLocation.lat, selectedLocation.lng], {
        icon: createPinIcon(pinColor, 26),
        draggable: interactivePin && Boolean(onSelectRef.current),
        title: 'Delivery location',
      }).addTo(map);

      marker.on('dragend', async () => {
        const pos = marker.getLatLng();
        if (!onSelectRef.current) return;
        onSelectRef.current({
          lat: pos.lat,
          lng: pos.lng,
          address: `Pinned location (${pos.lat.toFixed(4)}, ${pos.lng.toFixed(4)})`,
        });
        try {
          const resp = await fetch(`/api/reverse-geocode?lat=${pos.lat}&lng=${pos.lng}`);
          if (resp.ok) {
            const data = (await resp.json()) as { address?: string };
            if (data.address && onSelectRef.current) {
              onSelectRef.current({ lat: pos.lat, lng: pos.lng, address: data.address });
            }
          }
        } catch {
          // Keep coordinate fallback
        }
      });

      customerMarkerRef.current = marker;
    } else {
      customerMarkerRef.current.setLatLng([selectedLocation.lat, selectedLocation.lng]);
      customerMarkerRef.current.setIcon(createPinIcon(pinColor, 26));
    }

    if (!showRoute || !isEligible) {
      routeLineRef.current?.remove();
      routeLineRef.current = null;
      map.panTo([selectedLocation.lat, selectedLocation.lng]);
      return;
    }

    let cancelled = false;
    const qs = new URLSearchParams({
      originLat: String(store.lat),
      originLng: String(store.lng),
      destLat: String(selectedLocation.lat),
      destLng: String(selectedLocation.lng),
    });

    fetch(`/api/route?${qs.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (data: { distanceKm?: number; durationMins?: number; coordinates?: [number, number][] } | null) => {
          if (cancelled || !mapRef.current || !data?.coordinates?.length) return;
          routeLineRef.current?.remove();
          routeLineRef.current = L.polyline(data.coordinates, {
            color: '#d9480f',
            weight: 4,
            opacity: 0.88,
          }).addTo(mapRef.current);
          mapRef.current.fitBounds(routeLineRef.current.getBounds(), { padding: [36, 36] });
          if (data.distanceKm && onRoadRef.current) {
            onRoadRef.current(data.distanceKm, data.durationMins || 20);
          }
        }
      )
      .catch(() => {
        // Fallback silently to straight-line distance calculator
      });

    return () => {
      cancelled = true;
    };
  }, [
    selectedLocation?.lat,
    selectedLocation?.lng,
    store.lat,
    store.lng,
    isEligible,
    showRoute,
    interactivePin,
  ]);

  // Render active order markers on Owner Delivery Management map
  useEffect(() => {
    const group = ordersLayerRef.current;
    if (!group) return;
    group.clearLayers();
    if (!activeOrders?.length) return;

    for (const order of activeOrders) {
      const markerColor = order.status === 'out_for_delivery' ? '#2563eb' : '#111827';
      L.marker([order.deliveryLat, order.deliveryLng], {
        icon: createPinIcon(markerColor, 22),
      })
        .bindPopup(
          `<div style="min-width:170px"><strong>${escapeHtml(order.orderNumber)}</strong><br/><span style="font-size:12px">${escapeHtml(order.customerName)}</span><br/><span style="font-size:11px;color:#666">${escapeHtml(order.address)}</span><br/><span style="font-size:11px;color:#c2410c;font-weight:600;text-transform:capitalize">${escapeHtml(order.status.replace(/_/g, ' '))} · ${order.distanceKm.toFixed(1)} km</span></div>`
        )
        .addTo(group);
    }
  }, [activeOrders]);

  // Debounced Nominatim address search via backend proxy
  useEffect(() => {
    const q = searchText.trim();
    if (q.length < 3) {
      setSuggestions([]);
      setSearchError(null);
      setIsSearching(false);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setIsSearching(true);
      setSearchError(null);
      try {
        const resp = await fetch(
          `/api/geocode?q=${encodeURIComponent(q)}&lat=${store.lat}&lng=${store.lng}`
        );
        if (!resp.ok) throw new Error('Search unavailable');
        const data = (await resp.json()) as { results?: GeocodeSuggestion[] };
        if (!cancelled) {
          setSuggestions(data.results || []);
          setIsSearching(false);
        }
      } catch {
        if (!cancelled) {
          setSuggestions([]);
          setSearchError('OpenStreetMap search unavailable right now. Pick a landmark or tap the map.');
          setIsSearching(false);
        }
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchText, store.lat, store.lng]);

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation || !onSelectLocation) {
      setGpsStatus('Geolocation is not supported by your browser.');
      return;
    }
    setGpsStatus('Detecting GPS location...');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        onSelectLocation({
          lat,
          lng,
          address: `Pinned location (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
        });
        setGpsStatus(null);
        try {
          const resp = await fetch(`/api/reverse-geocode?lat=${lat}&lng=${lng}`);
          if (resp.ok) {
            const data = (await resp.json()) as { address?: string };
            if (data.address) {
              onSelectLocation({ lat, lng, address: data.address });
            }
          }
        } catch {
          // Keep coordinate label
        }
      },
      () => {
        setGpsStatus('Location access denied. Select a landmark or tap the map.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  return (
    <div className="space-y-3">
      {showSearch && onSelectLocation && (
        <div className="space-y-2">
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Search village, road, or landmark near Belaganj"
                className="w-full h-11 pl-9 pr-9 text-sm bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
              />
              {searchText && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchText('');
                    setSuggestions([]);
                  }}
                  aria-label="Clear address search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 p-1"
                >
                  <X className="w-4 h-4" />
                </button>
              )}

              {suggestions.length > 0 && (
                <ul className="absolute z-30 left-0 right-0 mt-1 bg-white border border-neutral-200 rounded-xl shadow-lg overflow-hidden max-h-60 overflow-y-auto">
                  {suggestions.map((s) => (
                    <li key={s.placeId}>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectLocation({ lat: s.lat, lng: s.lng, address: s.displayName });
                          setSearchText('');
                          setSuggestions([]);
                        }}
                        className="w-full text-left px-3.5 py-2.5 text-sm hover:bg-orange-50 transition-colors flex items-start gap-2.5 border-b border-neutral-100 last:border-b-0"
                      >
                        <MapPin className="w-4 h-4 text-orange-600 shrink-0 mt-0.5" />
                        <span className="text-neutral-800">{s.displayName}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {isSearching && (
                <div className="absolute right-9 top-1/2 -translate-y-1/2 text-[11px] text-neutral-400">
                  Searching…
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleUseCurrentLocation}
              className="h-11 px-4 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-sm font-medium text-neutral-800 flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors"
            >
              <Crosshair className="w-4 h-4 text-orange-600" />
              Use GPS
            </button>
          </div>

          {searchError && <p className="text-xs text-amber-700">{searchError}</p>}
          {gpsStatus && <p className="text-xs text-neutral-600">{gpsStatus}</p>}

          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
            {NEARBY_PRESET_LANDMARKS.map((lm) => {
              const d = haversineDistanceKm(store.lat, store.lng, lm.lat, lm.lng);
              return (
                <button
                  key={lm.label}
                  type="button"
                  onClick={() =>
                    onSelectLocation({
                      lat: lm.lat,
                      lng: lm.lng,
                      address: lm.address,
                      landmark: lm.landmark,
                    })
                  }
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-neutral-200 bg-white hover:border-orange-400 hover:text-orange-700 text-neutral-700 whitespace-nowrap shrink-0 transition-colors"
                >
                  {lm.label} · {d.toFixed(1)} km
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div
        ref={containerRef}
        className={`w-full rounded-2xl overflow-hidden border border-neutral-200 bg-neutral-100 relative ${heightClass}`}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-600">
        <span>
          OpenStreetMap · Base: {store.lat.toFixed(4)}, {store.lng.toFixed(4)} · Radius:{' '}
          <strong className="text-neutral-900 tabular-nums">{store.deliveryRadiusKm} km</strong>
        </span>
        <a
          href={`https://www.openstreetmap.org/?mlat=${store.lat}&mlon=${store.lng}#map=15/${store.lat}/${store.lng}`}
          target="_blank"
          rel="noopener noreferrer"
          className="text-orange-700 hover:text-orange-800 font-medium underline underline-offset-2"
        >
          Open in OpenStreetMap
        </a>
      </div>
    </div>
  );
}
