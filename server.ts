import express from 'express';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set('trust proxy', 1);

// Capture raw body for payment webhook HMAC verification
app.use(
  express.json({
    limit: '1mb',
    verify: (req: any, _res, buf) => {
      req.rawBody = buf;
    },
  })
);

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'shree-guru-jee-delivery-api',
    paymentsConfigured: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
    notificationsConfigured: Boolean(process.env.WHATSAPP_API_TOKEN || process.env.SMS_PROVIDER_API_KEY),
  });
});

// Server-side delivery eligibility & charge calculation
app.post('/api/calculate-delivery', (req, res) => {
  const {
    storeLat,
    storeLng,
    customerLat,
    customerLng,
    radiusKm = 10,
    subtotal = 0,
    baseDeliveryCharge = 25,
    perKmCharge = 8,
    freeDeliveryThreshold = 499,
    avgPrepMins = 18,
  } = req.body ?? {};

  const nums = [storeLat, storeLng, customerLat, customerLng, radiusKm, subtotal];
  if (nums.some((n) => typeof n !== 'number' || !Number.isFinite(n))) {
    return res.status(400).json({ error: 'Invalid coordinate or pricing values.' });
  }

  const straightKm = haversineKm(storeLat, storeLng, customerLat, customerLng);
  // Estimate realistic road distance (~1.28x straight line for local highways/streets)
  const estimatedRoadKm = Math.round(straightKm * 1.28 * 100) / 100;
  const eligible = straightKm <= radiusKm;
  const freeDelivery = freeDeliveryThreshold > 0 && subtotal >= freeDeliveryThreshold;
  const calculatedCharge = eligible
    ? freeDelivery
      ? 0
      : Math.round(baseDeliveryCharge + Math.max(0, estimatedRoadKm - 2) * perKmCharge)
    : 0;
  const estimatedMins = Math.round(avgPrepMins + estimatedRoadKm * 3.5);

  return res.json({
    straightKm,
    estimatedRoadKm,
    radiusKm,
    eligible,
    deliveryCharge: calculatedCharge,
    freeDelivery,
    estimatedMins,
  });
});

// Server-side coupon calculation helper
app.post('/api/validate-coupon', (req, res) => {
  const { coupon, subtotal, isFirstOrder } = req.body ?? {};
  if (!coupon || typeof subtotal !== 'number' || subtotal < 0) {
    return res.status(400).json({ valid: false, message: 'Invalid coupon request.' });
  }
  if (!coupon.isActive) {
    return res.json({ valid: false, message: 'This coupon is currently inactive.' });
  }
  if (coupon.expiresAt && new Date(coupon.expiresAt).getTime() < Date.now()) {
    return res.json({ valid: false, message: 'This coupon has expired.' });
  }
  if (coupon.usageLimit && (coupon.usedCount ?? 0) >= coupon.usageLimit) {
    return res.json({ valid: false, message: 'Coupon usage limit reached.' });
  }
  if (coupon.firstOrderOnly && !isFirstOrder) {
    return res.json({ valid: false, message: 'Valid on first order only.' });
  }
  if (subtotal < (coupon.minOrderAmount ?? 0)) {
    return res.json({
      valid: false,
      message: `Add ₹${Math.ceil((coupon.minOrderAmount ?? 0) - subtotal)} more to use ${coupon.code}.`,
    });
  }

  let discount = 0;
  if (coupon.type === 'percent') {
    discount = Math.round((subtotal * Number(coupon.value || 0)) / 100);
    if (coupon.maxDiscount && Number(coupon.maxDiscount) > 0) {
      discount = Math.min(discount, Number(coupon.maxDiscount));
    }
  } else {
    discount = Math.round(Number(coupon.value || 0));
  }
  discount = Math.min(discount, subtotal);

  return res.json({
    valid: true,
    discount,
    message: `Saved ₹${discount} with ${coupon.code}`,
  });
});

// Server-side payment verification (Razorpay HMAC SHA-256)
app.post('/api/verify-payment', (req, res) => {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature, method } = req.body ?? {};
  const secret = process.env.RAZORPAY_KEY_SECRET;

  if (method === 'COD') {
    return res.json({ verified: true, mode: 'cod', paymentStatus: 'pending' });
  }

  if (!secret) {
    return res.json({
      verified: true,
      mode: 'sandbox',
      paymentStatus: 'paid',
      paymentRef: `SIM-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      note: 'Payment gateway secret is not configured in Secrets yet; order recorded in test mode.',
    });
  }

  if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
    return res.status(400).json({ verified: false, error: 'Missing payment signature fields.' });
  }

  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${razorpay_order_id}|${razorpay_payment_id}`)
    .digest('hex');

  const sigBuf = Buffer.from(String(razorpay_signature), 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  const verified = sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf);

  if (!verified) {
    return res.status(400).json({ verified: false, error: 'Invalid payment signature.' });
  }

  return res.json({ verified: true, mode: 'live', paymentStatus: 'paid', paymentRef: razorpay_payment_id });
});

// Razorpay webhook endpoint (verifies x-razorpay-signature header)
app.post('/api/webhooks/razorpay', (req: any, res) => {
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!webhookSecret) {
    return res.status(503).json({ error: 'Webhook secret not configured.' });
  }
  const signature = String(req.headers['x-razorpay-signature'] || '');
  const expected = crypto.createHmac('sha256', webhookSecret).update(req.rawBody || '').digest('hex');
  const sigBuf = Buffer.from(signature, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return res.status(400).json({ error: 'Webhook signature verification failed.' });
  }
  return res.json({ received: true, event: req.body?.event || 'unknown' });
});

// Safe allowlisted Google Maps short-link resolver (for owner store setup)
app.post('/api/resolve-map-link', async (req, res) => {
  const rawUrl = String(req.body?.url || '').trim();
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return res.status(400).json({ error: 'Invalid URL.' });
  }

  const allowedHosts = ['maps.app.goo.gl', 'goo.gl', 'www.google.com', 'maps.google.com'];
  if (parsed.protocol !== 'https:' || !allowedHosts.includes(parsed.hostname)) {
    return res.status(400).json({ error: 'Only HTTPS Google Maps links are supported.' });
  }

  try {
    const response = await fetch(parsed.toString(), { redirect: 'follow', method: 'GET' });
    const finalUrl = response.url;
    // Prefer exact pin (!3d...!4d...) over viewport (@lat,lng)
    const pinMatch = finalUrl.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
    const atMatch = finalUrl.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
    const match = pinMatch || atMatch;
    if (!match) {
      return res.json({ resolvedUrl: finalUrl, found: false });
    }
    return res.json({
      resolvedUrl: finalUrl,
      found: true,
      lat: Number(match[1]),
      lng: Number(match[2]),
    });
  } catch {
    return res.status(502).json({ error: 'Could not resolve link right now. Please enter coordinates manually.' });
  }
});

// Open API: Nominatim OpenStreetMap address search (no API key required)
app.get('/api/geocode', async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 140);
  if (q.length < 2) {
    return res.json({ results: [] });
  }
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  const params = new URLSearchParams({
    q,
    format: 'jsonv2',
    limit: '6',
    countrycodes: 'in',
    addressdetails: '1',
  });
  if (Number.isFinite(lat) && Number.isFinite(lng)) {
    const d = 0.35;
    params.set('viewbox', `${lng - d},${lat + d},${lng + d},${lat - d}`);
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const resp = await fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`, {
      headers: {
        'User-Agent': 'ShreeGuruJeeDeliveryApp/1.0 (local-food-delivery)',
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!resp.ok) {
      return res.status(502).json({ error: 'Geocoding service unavailable.' });
    }
    const raw = (await resp.json()) as Array<{
      place_id: number;
      display_name: string;
      lat: string;
      lon: string;
    }>;
    return res.json({
      results: (raw || []).map((item) => ({
        placeId: String(item.place_id),
        displayName: item.display_name,
        lat: Number(item.lat),
        lng: Number(item.lon),
      })),
    });
  } catch {
    return res.status(502).json({ error: 'Could not reach OpenStreetMap search service.' });
  }
});

// Open API: Nominatim reverse geocoding (pin coordinates -> address)
app.get('/api/reverse-geocode', async (req, res) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return res.status(400).json({ error: 'Invalid latitude or longitude.' });
  }
  const params = new URLSearchParams({
    lat: String(lat),
    lon: String(lng),
    format: 'jsonv2',
  });
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const resp = await fetch(`https://nominatim.openstreetmap.org/reverse?${params.toString()}`, {
      headers: {
        'User-Agent': 'ShreeGuruJeeDeliveryApp/1.0 (local-food-delivery)',
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!resp.ok) {
      return res.status(502).json({ error: 'Reverse geocoding unavailable.' });
    }
    const data = (await resp.json()) as { display_name?: string };
    return res.json({
      address: data.display_name || `Pinned location (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
    });
  } catch {
    return res.status(502).json({
      address: `Pinned location (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
    });
  }
});

// Open API: OSRM driving route (real road distance, ETA, and polyline — no API key)
app.get('/api/route', async (req, res) => {
  const oLat = Number(req.query.originLat);
  const oLng = Number(req.query.originLng);
  const dLat = Number(req.query.destLat);
  const dLng = Number(req.query.destLng);
  const valid = [oLat, oLng, dLat, dLng].every((v) => Number.isFinite(v));
  if (!valid || Math.abs(oLat) > 90 || Math.abs(dLat) > 90 || Math.abs(oLng) > 180 || Math.abs(dLng) > 180) {
    return res.status(400).json({ error: 'Invalid route coordinates.' });
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const url = `https://router.project-osrm.org/route/v1/driving/${oLng},${oLat};${dLng},${dLat}?overview=full&geometries=geojson`;
    const resp = await fetch(url, {
      headers: { 'User-Agent': 'ShreeGuruJeeDeliveryApp/1.0' },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!resp.ok) {
      return res.status(502).json({ error: 'Routing service unavailable.' });
    }
    const data = (await resp.json()) as {
      routes?: Array<{
        distance: number;
        duration: number;
        geometry: { coordinates: Array<[number, number]> };
      }>;
    };
    const route = data.routes?.[0];
    if (!route) {
      return res.status(404).json({ error: 'No driving route found.' });
    }
    const coordinates = (route.geometry?.coordinates || []).map(([lng, lat]) => [lat, lng] as [number, number]);
    return res.json({
      distanceKm: Math.round((route.distance / 1000) * 100) / 100,
      durationMins: Math.max(1, Math.round(route.duration / 60)),
      coordinates,
    });
  } catch {
    return res.status(502).json({ error: 'Could not reach OSRM routing service.' });
  }
});

// OpenAPI 3.0.3 Specification
app.get('/api/openapi.json', (_req, res) => {
  res.json({
    openapi: '3.0.3',
    info: {
      title: 'Shree Guru Jee Sweets & Namkeen Delivery API',
      version: '1.0.0',
      description: 'Open API backend using OpenStreetMap (Nominatim) & OSRM for delivery routing, plus coupon validation, payment verification, and delivery charge calculation.',
    },
    servers: [{ url: '/' }],
    paths: {
      '/api/health': {
        get: { summary: 'Service health and configured integrations', responses: { '200': { description: 'OK' } } },
      },
      '/api/geocode': {
        get: {
          summary: 'Search addresses using OpenStreetMap Nominatim',
          parameters: [
            { name: 'q', in: 'query', required: true, schema: { type: 'string' } },
            { name: 'lat', in: 'query', schema: { type: 'number' } },
            { name: 'lng', in: 'query', schema: { type: 'number' } },
          ],
          responses: { '200': { description: 'Matched addresses' } },
        },
      },
      '/api/reverse-geocode': {
        get: {
          summary: 'Convert pin coordinates to address via Nominatim',
          parameters: [
            { name: 'lat', in: 'query', required: true, schema: { type: 'number' } },
            { name: 'lng', in: 'query', required: true, schema: { type: 'number' } },
          ],
          responses: { '200': { description: 'Formatted address' } },
        },
      },
      '/api/route': {
        get: {
          summary: 'Compute road distance, ETA, and route polyline via OSRM',
          parameters: [
            { name: 'originLat', in: 'query', required: true, schema: { type: 'number' } },
            { name: 'originLng', in: 'query', required: true, schema: { type: 'number' } },
            { name: 'destLat', in: 'query', required: true, schema: { type: 'number' } },
            { name: 'destLng', in: 'query', required: true, schema: { type: 'number' } },
          ],
          responses: { '200': { description: 'Driving route geometry and summary' } },
        },
      },
      '/api/calculate-delivery': {
        post: { summary: 'Check 10 km eligibility, delivery fee, and ETA', responses: { '200': { description: 'Delivery quote' } } },
      },
      '/api/validate-coupon': {
        post: { summary: 'Validate coupon code, expiry, minimum order, and discount', responses: { '200': { description: 'Validation result' } } },
      },
      '/api/verify-payment': {
        post: { summary: 'Verify Razorpay HMAC signature or record COD/test order', responses: { '200': { description: 'Verification status' } } },
      },
      '/api/webhooks/razorpay': {
        post: { summary: 'Razorpay webhook endpoint with signature check', responses: { '200': { description: 'Received' } } },
      },
      '/api/resolve-map-link': {
        post: { summary: 'Extract coordinates from HTTPS Google Maps share link', responses: { '200': { description: 'Coordinates' } } },
      },
    },
  });
});

// API documentation endpoint
app.get('/api/docs', (_req, res) => {
  res.json({
    service: 'Shree Guru Jee Sweets & Namkeen Delivery API',
    openapi: '/api/openapi.json',
    mapProvider: 'OpenStreetMap (Leaflet + Nominatim + OSRM)',
    endpoints: [
      { method: 'GET', path: '/api/openapi.json', description: 'OpenAPI 3.0.3 machine-readable specification' },
      { method: 'GET', path: '/api/health', description: 'Service status and configured integrations' },
      { method: 'GET', path: '/api/geocode', description: 'OpenStreetMap Nominatim address search' },
      { method: 'GET', path: '/api/reverse-geocode', description: 'OpenStreetMap Nominatim reverse geocoding' },
      { method: 'GET', path: '/api/route', description: 'OSRM road distance, ETA, and driving polyline' },
      { method: 'POST', path: '/api/calculate-delivery', description: 'Calculates straight/road distance, 10 km eligibility, fee, and ETA' },
      { method: 'POST', path: '/api/validate-coupon', description: 'Validates coupon eligibility, expiry, min order, and discount cap' },
      { method: 'POST', path: '/api/verify-payment', description: 'Verifies Razorpay HMAC signature or handles COD/test payment' },
      { method: 'POST', path: '/api/webhooks/razorpay', description: 'Webhook receiver with x-razorpay-signature verification' },
      { method: 'POST', path: '/api/resolve-map-link', description: 'Allowlisted Google Maps URL coordinate extractor' },
    ],
  });
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const PORT = Number(process.env.PORT || 3000);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
