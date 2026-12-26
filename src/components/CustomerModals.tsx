import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Heart,
  MapPin,
  Minus,
  Plus,
  ShoppingBag,
  Smartphone,
  Tag,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import type {
  CartItem,
  Coupon,
  CustomizationOption,
  DeliveryLocation,
  MenuItem,
  Order,
  PaymentMethod,
  SavedAddress,
  StoreConfig,
  UserProfile,
} from '../types';
import { calculateDeliveryQuote, formatINR, generateOrderNumber } from '../lib/geo';
import { createOrder, fetchCustomerOrdersCount } from '../lib/storeService';
import { DishVisual, VegMark } from './DishVisual';
import { DeliveryMap } from './DeliveryMap';

export function LocationPickerModal({
  store,
  currentLocation,
  savedAddresses,
  onSave,
  onClose,
}: {
  store: StoreConfig;
  currentLocation: DeliveryLocation | null;
  savedAddresses: SavedAddress[];
  onSave: (loc: DeliveryLocation) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<DeliveryLocation>(
    currentLocation || {
      address: 'Station Road, Belaganj, Gaya, Bihar 804404',
      landmark: 'Near Belaganj Railway Station',
      lat: 24.9228,
      lng: 84.9912,
    }
  );
  const [roadOverrideKm, setRoadOverrideKm] = useState<number | undefined>();

  const quote = calculateDeliveryQuote(store, draft.lat, draft.lng, 300, roadOverrideKm);

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4">
      <div className="bg-white w-full sm:max-w-2xl rounded-t-3xl sm:rounded-2xl max-h-[92vh] overflow-y-auto shadow-2xl">
        <div className="sticky top-0 z-10 bg-white border-b border-neutral-100 px-5 py-4 flex items-center justify-between">
          <div>
            <h3 className="font-display text-lg font-semibold text-neutral-900">
              Set delivery location
            </h3>
            <p className="text-xs text-neutral-500">
              We deliver within {store.deliveryRadiusKm} km of {store.name}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close location picker"
            className="w-10 h-10 rounded-full hover:bg-neutral-100 flex items-center justify-center text-neutral-600"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <DeliveryMap
            store={store}
            selectedLocation={{ lat: draft.lat, lng: draft.lng, address: draft.address }}
            onSelectLocation={(loc) => {
              setRoadOverrideKm(undefined);
              setDraft((prev) => ({
                ...prev,
                lat: loc.lat,
                lng: loc.lng,
                address: loc.address,
                landmark: loc.landmark ?? prev.landmark,
              }));
            }}
            onRoadDistance={(km) => setRoadOverrideKm(km)}
            heightClass="h-[300px]"
          />

          <div
            className={`rounded-xl px-4 py-3 text-sm flex items-start gap-2.5 border ${
              quote.eligible
                ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            {quote.eligible ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            )}
            <div className="space-y-0.5">
              <p className="font-semibold">
                {quote.eligible
                  ? `Eligible for delivery · ${quote.straightKm.toFixed(1)} km away`
                  : `Outside ${store.deliveryRadiusKm} km delivery area · ${quote.straightKm.toFixed(1)} km away`}
              </p>
              <p className="text-xs opacity-90">
                {quote.eligible
                  ? `Est. road distance ${quote.roadKm.toFixed(1)} km · Delivery fee ${formatINR(quote.deliveryCharge)} · Approx. ${quote.estimatedMins} mins`
                  : 'Delivery orders are blocked outside our service radius. Please pick a pin inside the orange boundary.'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">
                House / street address
              </label>
              <input
                type="text"
                value={draft.address}
                onChange={(e) => setDraft({ ...draft, address: e.target.value })}
                className="w-full h-11 px-3 text-sm border border-neutral-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">
                Landmark (optional)
              </label>
              <input
                type="text"
                value={draft.landmark}
                onChange={(e) => setDraft({ ...draft, landmark: e.target.value })}
                placeholder="Near temple, school, or crossing"
                className="w-full h-11 px-3 text-sm border border-neutral-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
              />
            </div>
          </div>

          {savedAddresses.length > 0 && (
            <div>
              <p className="text-xs font-medium text-neutral-500 mb-2">Saved addresses</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {savedAddresses.map((addr) => (
                  <button
                    key={addr.id}
                    type="button"
                    onClick={() =>
                      setDraft({
                        label: addr.label,
                        address: addr.address,
                        landmark: addr.landmark,
                        lat: addr.lat,
                        lng: addr.lng,
                      })
                    }
                    className="text-left p-3 rounded-xl border border-neutral-200 hover:border-orange-400 transition-colors"
                  >
                    <p className="text-xs font-semibold text-neutral-900">{addr.label}</p>
                    <p className="text-xs text-neutral-500 truncate mt-0.5">{addr.address}</p>
                  </button>
                ))}
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              onSave(draft);
              onClose();
            }}
            className="w-full h-12 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold transition-colors"
          >
            Confirm location
          </button>
        </div>
      </div>
    </div>
  );
}

export function ProductDetailModal({
  item,
  isFavorite,
  onToggleFavorite,
  onAddToCart,
  onClose,
}: {
  item: MenuItem;
  isFavorite: boolean;
  onToggleFavorite: (itemId: string) => void;
  onAddToCart: (item: MenuItem, qty: number, selectedOptions: CustomizationOption[]) => void;
  onClose: () => void;
}) {
  const [qty, setQty] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);

  const effectivePrice =
    item.discountedPrice && item.discountedPrice > 0 && item.discountedPrice < item.price
      ? item.discountedPrice
      : item.price;

  const chosenOptions = (item.customizations || []).filter((opt) => selected.includes(opt.id));
  const optionsExtra = chosenOptions.reduce((sum, opt) => sum + opt.price, 0);
  const lineTotal = (effectivePrice + optionsExtra) * qty;

  const toggleOption = (id: string) => {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4">
      <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl max-h-[90vh] overflow-y-auto shadow-2xl">
        <div className="relative">
          <DishVisual item={item} className="w-full aspect-[4/3] sm:rounded-t-2xl" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dish details"
            className="absolute top-3 right-3 w-10 h-10 rounded-full bg-white/95 shadow-sm flex items-center justify-center text-neutral-800 hover:bg-white"
          >
            <X className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => onToggleFavorite(item.id)}
            aria-label={isFavorite ? 'Remove from favourites' : 'Add to favourites'}
            className="absolute top-3 left-3 w-10 h-10 rounded-full bg-white/95 shadow-sm flex items-center justify-center text-neutral-800 hover:bg-white"
          >
            <Heart
              className={`w-4 h-4 ${isFavorite ? 'fill-red-500 text-red-500' : 'text-neutral-700'}`}
            />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs text-neutral-500">
              <VegMark isVeg={item.isVeg} />
              <span>{item.categoryName}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3 h-3" /> {item.prepTimeMins} min
              </span>
              {item.unitLabel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{item.unitLabel}</span>
                </>
              )}
            </div>
            <h3 className="font-display text-2xl font-semibold text-neutral-900">{item.name}</h3>
            <p className="text-sm text-neutral-600 leading-relaxed">{item.description}</p>
            <div className="flex items-baseline gap-2 pt-1">
              <span className="text-xl font-bold text-neutral-900 tabular-nums">
                {formatINR(effectivePrice)}
              </span>
              {item.discountedPrice && item.discountedPrice < item.price && (
                <span className="text-sm text-neutral-400 line-through tabular-nums">
                  {formatINR(item.price)}
                </span>
              )}
            </div>
          </div>

          {item.customizations && item.customizations.length > 0 && (
            <div className="pt-3 border-t border-neutral-100">
              <p className="text-sm font-semibold text-neutral-900 mb-2.5">Customizations</p>
              <div className="space-y-2">
                {item.customizations.map((opt) => {
                  const active = selected.includes(opt.id);
                  return (
                    <label
                      key={opt.id}
                      className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl border cursor-pointer transition-colors ${
                        active
                          ? 'border-orange-500 bg-orange-50/50'
                          : 'border-neutral-200 hover:bg-neutral-50'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 text-sm text-neutral-800">
                        <input
                          type="checkbox"
                          checked={active}
                          onChange={() => toggleOption(opt.id)}
                          className="accent-orange-600 w-4 h-4 rounded"
                        />
                        {opt.name}
                      </span>
                      <span className="text-xs font-medium text-neutral-600 tabular-nums">
                        {opt.price > 0 ? `+${formatINR(opt.price)}` : 'Included'}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {!item.isAvailable ? (
            <div className="p-3 rounded-xl bg-neutral-100 text-center text-sm text-neutral-600 font-medium">
              Currently unavailable
            </div>
          ) : (
            <div className="flex items-center gap-3 pt-2">
              <div className="flex items-center border border-neutral-200 rounded-xl h-12 shrink-0">
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  aria-label="Decrease quantity"
                  className="w-10 h-full flex items-center justify-center text-neutral-700 hover:bg-neutral-50 rounded-l-xl"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="w-8 text-center text-sm font-semibold tabular-nums">{qty}</span>
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.min(25, q + 1))}
                  aria-label="Increase quantity"
                  className="w-10 h-full flex items-center justify-center text-neutral-700 hover:bg-neutral-50 rounded-r-xl"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  onAddToCart(item, qty, chosenOptions);
                  onClose();
                }}
                className="flex-1 h-12 bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold rounded-xl transition-colors tabular-nums"
              >
                Add to cart · {formatINR(lineTotal)}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const PAYMENT_OPTIONS: { key: PaymentMethod; label: string; desc: string; Icon: typeof Smartphone }[] = [
  { key: 'UPI', label: 'UPI', desc: 'GPay, PhonePe, Paytm', Icon: Smartphone },
  { key: 'COD', label: 'Cash on Delivery', desc: 'Pay when food arrives', Icon: Wallet },
  { key: 'ONLINE', label: 'Online Gateway', desc: 'Razorpay checkout', Icon: CreditCard },
  { key: 'CARD', label: 'Card', desc: 'Debit or credit card', Icon: CreditCard },
];

export function CartCheckoutDrawer({
  isOpen,
  store,
  cart,
  coupons,
  menuItems,
  location,
  userProfile,
  isSignedIn,
  onSignIn,
  onOpenLocationPicker,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onOrderPlaced,
  onClose,
}: {
  isOpen: boolean;
  store: StoreConfig;
  cart: CartItem[];
  coupons: Coupon[];
  menuItems: MenuItem[];
  location: DeliveryLocation | null;
  userProfile: UserProfile | null;
  isSignedIn: boolean;
  onSignIn: () => void;
  onOpenLocationPicker: () => void;
  onUpdateQty: (key: string, delta: number) => void;
  onRemoveItem: (key: string) => void;
  onClearCart: () => void;
  onOrderPlaced: (order: Order) => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState<'cart' | 'checkout'>('cart');
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discount: number; message: string } | null>(null);
  const [couponMsg, setCouponMsg] = useState<string | null>(null);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [landmark, setLandmark] = useState('');
  const [instructions, setInstructions] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const idempotencyRef = useRef<string>('');

  useEffect(() => {
    if (isOpen) {
      if (!idempotencyRef.current) {
        idempotencyRef.current = `idem-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
      }
      setCustomerName((prev) => prev || userProfile?.name || '');
      setCustomerPhone((prev) => prev || userProfile?.phone || '');
      setLandmark((prev) => prev || location?.landmark || '');
    }
  }, [isOpen, userProfile, location]);

  if (!isOpen) return null;

  const subtotal = cart.reduce((sum, item) => sum + item.unitPrice * item.qty, 0);
  const quote = location
    ? calculateDeliveryQuote(store, location.lat, location.lng, subtotal)
    : null;

  const unavailableItems = cart.filter((ci) => {
    const live = menuItems.find((m) => m.id === ci.itemId);
    return live && !live.isAvailable;
  });

  const discountAmount = appliedCoupon ? Math.min(appliedCoupon.discount, subtotal) : 0;
  const taxableAmount = Math.max(0, subtotal - discountAmount);
  const deliveryCharge = quote ? quote.deliveryCharge : 0;
  const taxAmount = Math.round((taxableAmount * (store.taxPercent || 0)) / 100);
  const totalAmount = taxableAmount + deliveryCharge + taxAmount;
  const belowMinOrder = subtotal < store.minOrderAmount;
  const outsideRadius = quote ? !quote.eligible : true;

  const handleApplyCoupon = async (codeRaw?: string) => {
    const code = (codeRaw ?? couponInput).trim().toUpperCase();
    setCouponMsg(null);
    if (!code) return;
    const found = coupons.find((c) => c.code.toUpperCase() === code);
    if (!found) {
      setAppliedCoupon(null);
      setCouponMsg('Coupon code not found.');
      return;
    }

    const prevOrdersCount = userProfile?.uid ? await fetchCustomerOrdersCount(userProfile.uid) : 0;
    try {
      const resp = await fetch('/api/validate-coupon', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          coupon: found,
          subtotal,
          isFirstOrder: prevOrdersCount === 0,
        }),
      });
      const data = await resp.json();
      if (data.valid) {
        setAppliedCoupon({ code: found.code, discount: data.discount, message: data.message });
        setCouponInput(found.code);
        setCouponMsg(data.message);
      } else {
        setAppliedCoupon(null);
        setCouponMsg(data.message || 'Coupon cannot be applied.');
      }
    } catch {
      setCouponMsg('Could not validate coupon right now.');
    }
  };

  const handlePlaceOrder = async () => {
    if (submitting) return;
    setError(null);
    if (!isSignedIn || !userProfile) {
      onSignIn();
      return;
    }
    if (!store.isAcceptingOrders) {
      setError('The kitchen is temporarily paused. Please try again soon.');
      return;
    }
    if (!location) {
      setError('Please select your delivery location on the map.');
      return;
    }
    if (!quote?.eligible) {
      setError(`This address is ${quote?.straightKm.toFixed(1)} km away, outside our ${store.deliveryRadiusKm} km delivery radius.`);
      return;
    }
    if (unavailableItems.length > 0) {
      setError(`Remove unavailable items first: ${unavailableItems.map((i) => i.name).join(', ')}`);
      return;
    }
    if (belowMinOrder) {
      setError(`Minimum order amount is ${formatINR(store.minOrderAmount)}.`);
      return;
    }
    if (customerName.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (customerPhone.replace(/\D/g, '').length < 10) {
      setError('Please enter a valid 10-digit mobile number.');
      return;
    }

    setSubmitting(true);
    try {
      const verifyResp = await fetch('/api/verify-payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ method: paymentMethod }),
      });
      const verifyData = await verifyResp.json();
      if (!verifyData.verified) {
        setError(verifyData.error || 'Payment verification failed.');
        setSubmitting(false);
        return;
      }

      const now = new Date().toISOString();
      const orderNumber = generateOrderNumber();
      const idemKey = idempotencyRef.current || `idem-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      const newOrder: Order = {
        id: `ord-${idemKey}`,
        orderNumber,
        idempotencyKey: idemKey,
        customerUid: userProfile.uid,
        customerName: customerName.trim().slice(0, 100),
        customerPhone: customerPhone.trim().slice(0, 24),
        address: location.address.slice(0, 350),
        landmark: landmark.trim().slice(0, 160),
        deliveryLat: location.lat,
        deliveryLng: location.lng,
        distanceKm: quote.straightKm,
        estimatedMins: quote.estimatedMins,
        instructions: instructions.trim().slice(0, 300),
        items: cart.map((c) => ({
          itemId: c.itemId,
          name: c.name,
          price: c.unitPrice,
          qty: c.qty,
          isVeg: c.isVeg,
          selectedOptions: c.selectedOptions.map((o) => o.name),
        })),
        subtotal,
        discountAmount,
        couponCode: appliedCoupon?.code || '',
        deliveryCharge,
        taxAmount,
        totalAmount,
        paymentMethod,
        paymentStatus: verifyData.paymentStatus || (paymentMethod === 'COD' ? 'pending' : 'paid'),
        paymentRef: verifyData.paymentRef || '',
        status: 'received',
        assignedDeliveryEmail: '',
        assignedDeliveryName: '',
        cancelReason: '',
        refundNote: '',
        statusHistory: [
          {
            status: 'received',
            at: now,
            byName: customerName.trim(),
            note: `Order placed via ${paymentMethod}`,
          },
        ],
        createdAt: now,
        updatedAt: now,
      };

      const saved = await createOrder(newOrder);
      idempotencyRef.current = '';
      setAppliedCoupon(null);
      setCouponInput('');
      setCouponMsg(null);
      setInstructions('');
      setStep('cart');
      onClearCart();
      onOrderPlaced(saved);
    } catch (err) {
      setError(
        err instanceof Error ? 'Could not place order. Please ensure you are signed in and inside the delivery radius.' : 'Order submission failed.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex justify-end">
      <div className="bg-white w-full max-w-md h-full flex flex-col shadow-2xl">
        <div className="px-5 py-4 border-b border-neutral-100 flex items-center justify-between">
          <div>
            <h3 className="font-display text-lg font-semibold text-neutral-900">
              {step === 'cart' ? 'Your cart' : 'Checkout'}
            </h3>
            <p className="text-xs text-neutral-500">
              {cart.reduce((s, i) => s + i.qty, 0)} items · {store.name}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cart"
            className="w-10 h-10 rounded-full hover:bg-neutral-100 flex items-center justify-center text-neutral-600"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {cart.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12">
              <ShoppingBag className="w-10 h-10 text-neutral-300 mb-3" />
              <p className="font-medium text-neutral-800">Your cart is empty</p>
              <p className="text-sm text-neutral-500 mt-1 max-w-xs">
                Browse fresh sweets, crispy samosas, hot thalis, and chilled lassi to start your order.
              </p>
            </div>
          ) : step === 'cart' ? (
            <>
              <div className="space-y-3">
                {cart.map((item) => {
                  const unavailable = unavailableItems.some((u) => u.key === item.key);
                  return (
                    <div
                      key={item.key}
                      className={`flex items-start gap-3 pb-3 border-b border-neutral-100 ${
                        unavailable ? 'opacity-60' : ''
                      }`}
                    >
                      <div className="w-16 h-16 rounded-xl overflow-hidden shrink-0">
                        <DishVisual
                          item={{
                            name: item.name,
                            imageUrl: item.imageUrl,
                            visualTheme: item.visualTheme,
                            unitLabel: '',
                            categoryName: '',
                          }}
                          className="w-full h-full"
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <VegMark isVeg={item.isVeg} />
                            <p className="text-sm font-semibold text-neutral-900 truncate">
                              {item.name}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onRemoveItem(item.key)}
                            aria-label={`Remove ${item.name}`}
                            className="text-neutral-400 hover:text-red-600 p-0.5"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        {item.selectedOptions.length > 0 && (
                          <p className="text-xs text-neutral-500 mt-0.5 truncate">
                            {item.selectedOptions.map((o) => o.name).join(', ')}
                          </p>
                        )}
                        {unavailable && (
                          <p className="text-xs text-red-600 font-medium mt-0.5">
                            Currently unavailable — remove to proceed
                          </p>
                        )}
                        <div className="flex items-center justify-between mt-2">
                          <span className="text-sm font-semibold tabular-nums text-neutral-900">
                            {formatINR(item.unitPrice * item.qty)}
                          </span>
                          <div className="flex items-center border border-neutral-200 rounded-lg h-8">
                            <button
                              type="button"
                              onClick={() => onUpdateQty(item.key, -1)}
                              aria-label="Decrease"
                              className="w-7 h-full flex items-center justify-center text-neutral-600 hover:bg-neutral-50"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="w-6 text-center text-xs font-semibold tabular-nums">
                              {item.qty}
                            </span>
                            <button
                              type="button"
                              onClick={() => onUpdateQty(item.key, 1)}
                              aria-label="Increase"
                              className="w-7 h-full flex items-center justify-center text-neutral-600 hover:bg-neutral-50"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-neutral-700 flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-orange-600" /> Apply coupon
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                    placeholder="Enter code (e.g. WELCOME50)"
                    className="flex-1 h-10 px-3 text-sm border border-neutral-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/30"
                  />
                  <button
                    type="button"
                    onClick={() => void handleApplyCoupon()}
                    className="px-4 h-10 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-semibold whitespace-nowrap"
                  >
                    Apply
                  </button>
                </div>
                {couponMsg && (
                  <p className={`text-xs ${appliedCoupon ? 'text-emerald-700' : 'text-red-600'}`}>
                    {couponMsg}
                  </p>
                )}
                {coupons.filter((c) => c.isActive).length > 0 && (
                  <div className="flex gap-2 overflow-x-auto no-scrollbar pt-1">
                    {coupons
                      .filter((c) => c.isActive)
                      .map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => void handleApplyCoupon(c.code)}
                          className="text-left px-2.5 py-1.5 rounded-lg border border-dashed border-orange-300 bg-orange-50/50 text-[11px] font-medium text-orange-800 whitespace-nowrap shrink-0 hover:bg-orange-50"
                        >
                          {c.code} · Min {formatINR(c.minOrderAmount)}
                        </button>
                      ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={onOpenLocationPicker}
                className="w-full p-3 rounded-xl border border-neutral-200 hover:border-orange-400 text-left flex items-start gap-2.5 transition-colors"
              >
                <MapPin className="w-4 h-4 text-orange-600 shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-neutral-900">
                    {location ? 'Delivering to' : 'Select delivery location'}
                  </p>
                  <p className="text-xs text-neutral-500 truncate mt-0.5">
                    {location ? location.address : 'Tap to pin your address inside 10 km'}
                  </p>
                  {quote && (
                    <p
                      className={`text-[11px] font-medium mt-0.5 ${
                        quote.eligible ? 'text-emerald-700' : 'text-red-600'
                      }`}
                    >
                      {quote.eligible
                        ? `${quote.straightKm.toFixed(1)} km · Approx. ${quote.estimatedMins} mins`
                        : `Outside ${store.deliveryRadiusKm} km radius (${quote.straightKm.toFixed(1)} km)`}
                    </p>
                  )}
                </div>
                <span className="text-xs font-medium text-orange-700 shrink-0">Change</span>
              </button>

              <div className="space-y-1.5 text-sm pt-2 border-t border-neutral-100">
                <div className="flex justify-between text-neutral-600">
                  <span>Subtotal</span>
                  <span className="tabular-nums">{formatINR(subtotal)}</span>
                </div>
                {discountAmount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Discount ({appliedCoupon?.code})</span>
                    <span className="tabular-nums">-{formatINR(discountAmount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-neutral-600">
                  <span>
                    Delivery charge
                    {quote?.freeDelivery ? ' (Free above ₹' + store.freeDeliveryThreshold + ')' : ''}
                  </span>
                  <span className="tabular-nums">
                    {!location ? '—' : deliveryCharge === 0 ? 'Free' : formatINR(deliveryCharge)}
                  </span>
                </div>
                <div className="flex justify-between text-neutral-600">
                  <span>GST ({store.taxPercent}%)</span>
                  <span className="tabular-nums">{formatINR(taxAmount)}</span>
                </div>
                <div className="flex justify-between font-bold text-neutral-900 pt-2 border-t border-neutral-200 text-base">
                  <span>Total payable</span>
                  <span className="tabular-nums">{formatINR(totalAmount)}</span>
                </div>
              </div>

              {belowMinOrder && (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                  Add {formatINR(store.minOrderAmount - subtotal)} more to reach the minimum order of{' '}
                  {formatINR(store.minOrderAmount)}.
                </p>
              )}
              {location && outsideRadius && (
                <p className="text-xs text-red-800 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                  Your selected location is outside our {store.deliveryRadiusKm} km delivery radius.
                </p>
              )}
            </>
          ) : (
            <div className="space-y-4">
              {!isSignedIn && (
                <div className="p-3.5 rounded-xl bg-orange-50 border border-orange-200 flex items-center justify-between gap-3">
                  <p className="text-xs text-orange-900">
                    Sign in to place your order and track live delivery status.
                  </p>
                  <button
                    type="button"
                    onClick={onSignIn}
                    className="px-3 py-1.5 rounded-lg bg-orange-600 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    Sign in
                  </button>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">Full name</label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Enter your name"
                  className="w-full h-11 px-3 text-sm border border-neutral-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/30"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">
                  Mobile number
                </label>
                <input
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="10-digit mobile number"
                  className="w-full h-11 px-3 text-sm border border-neutral-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/30"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-neutral-700">Delivery address</label>
                  <button
                    type="button"
                    onClick={onOpenLocationPicker}
                    className="text-xs font-medium text-orange-700 hover:underline"
                  >
                    Change on map
                  </button>
                </div>
                <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200 text-xs text-neutral-700">
                  {location ? location.address : 'No location selected'}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">Landmark</label>
                <input
                  type="text"
                  value={landmark}
                  onChange={(e) => setLandmark(e.target.value)}
                  placeholder="Near market, temple, or crossing"
                  className="w-full h-11 px-3 text-sm border border-neutral-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/30"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">
                  Delivery instructions (optional)
                </label>
                <textarea
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  rows={2}
                  placeholder="Call on arrival, extra chutney, ring doorbell..."
                  className="w-full p-3 text-sm border border-neutral-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/30"
                />
              </div>

              <div>
                <p className="text-xs font-semibold text-neutral-800 mb-2">Payment method</p>
                <div className="grid grid-cols-2 gap-2">
                  {PAYMENT_OPTIONS.filter((p) => store.paymentMethods.includes(p.key)).map(
                    ({ key, label, desc, Icon }) => {
                      const active = paymentMethod === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setPaymentMethod(key)}
                          className={`text-left p-3 rounded-xl border transition-colors ${
                            active
                              ? 'border-orange-600 bg-orange-50/60'
                              : 'border-neutral-200 hover:bg-neutral-50'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <Icon className={`w-4 h-4 ${active ? 'text-orange-600' : 'text-neutral-500'}`} />
                            {active && <Check className="w-3.5 h-3.5 text-orange-600" />}
                          </div>
                          <p className="text-xs font-semibold text-neutral-900 mt-1.5">{label}</p>
                          <p className="text-[11px] text-neutral-500">{desc}</p>
                        </button>
                      );
                    }
                  )}
                </div>
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
                  {error}
                </div>
              )}
            </div>
          )}
        </div>

        {cart.length > 0 && (
          <div className="p-5 border-t border-neutral-100 bg-white">
            {step === 'cart' ? (
              <button
                type="button"
                disabled={belowMinOrder || unavailableItems.length > 0 || (location !== null && outsideRadius)}
                onClick={() => {
                  if (!location) {
                    onOpenLocationPicker();
                    return;
                  }
                  setStep('checkout');
                }}
                className="w-full h-12 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:bg-neutral-300 disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors tabular-nums"
              >
                {!location
                  ? 'Select location to continue'
                  : `Proceed to checkout · ${formatINR(totalAmount)}`}
              </button>
            ) : (
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setStep('cart')}
                  className="h-12 px-4 rounded-xl border border-neutral-200 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
                >
                  Back
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handlePlaceOrder()}
                  className="flex-1 h-12 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:bg-orange-400 text-white text-sm font-semibold transition-colors tabular-nums"
                >
                  {submitting ? 'Placing order…' : `Place order · ${formatINR(totalAmount)}`}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
