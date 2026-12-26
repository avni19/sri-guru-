import type { StoreConfig } from '../types';

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

export interface DeliveryQuote {
  straightKm: number;
  roadKm: number;
  eligible: boolean;
  deliveryCharge: number;
  freeDelivery: boolean;
  estimatedMins: number;
  zoneLabel?: string;
}

export function calculateDeliveryQuote(
  store: StoreConfig,
  customerLat: number,
  customerLng: number,
  subtotal: number,
  roadDistanceOverrideKm?: number
): DeliveryQuote {
  const straightKm = haversineDistanceKm(
    store.lat,
    store.lng,
    customerLat,
    customerLng
  );
  const roadKm =
    typeof roadDistanceOverrideKm === 'number' && roadDistanceOverrideKm > 0
      ? Math.round(roadDistanceOverrideKm * 100) / 100
      : Math.round(straightKm * 1.28 * 100) / 100;

  const limitKm = Math.min(store.deliveryRadiusKm, store.maxDeliveryKm || store.deliveryRadiusKm);
  const eligible = straightKm <= limitKm;
  const freeDelivery =
    store.freeDeliveryThreshold > 0 && subtotal >= store.freeDeliveryThreshold;

  let zoneCharge: number | null = null;
  let zoneLabel: string | undefined;
  for (const zone of store.zones || []) {
    if (straightKm >= zone.minKm && straightKm <= zone.maxKm) {
      zoneCharge = zone.charge;
      zoneLabel = zone.label;
      break;
    }
  }

  const baseCalculated =
    zoneCharge !== null
      ? zoneCharge
      : Math.round(store.baseDeliveryCharge + Math.max(0, roadKm - 2) * store.perKmCharge);

  const deliveryCharge = eligible ? (freeDelivery ? 0 : baseCalculated) : 0;
  const estimatedMins = Math.max(15, Math.round((store.avgPrepMins || 18) + roadKm * 3.5));

  return {
    straightKm,
    roadKm,
    eligible,
    deliveryCharge,
    freeDelivery,
    estimatedMins,
    zoneLabel,
  };
}

export function formatINR(amount: number): string {
  const rounded = Math.round(Number(amount || 0));
  return `₹${rounded.toLocaleString('en-IN')}`;
}

export function formatDateTime(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatShortDate(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function generateOrderNumber(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yy = String(now.getFullYear()).slice(-2);
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `SGJ-${dd}${mm}${yy}-${rand}`;
}

export function sanitizeId(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_.\-@]/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 120);
}
