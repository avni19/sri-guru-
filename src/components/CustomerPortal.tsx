import { useMemo, useState } from 'react';
import {
  ChevronRight,
  Clock,
  Heart,
  LogOut,
  MapPin,
  MessageSquareWarning,
  Minus,
  Plus,
  Printer,
  RotateCcw,
  Search,
  ShieldCheck,
  Truck,
  UtensilsCrossed,
} from 'lucide-react';
import type {
  CartItem,
  Category,
  Complaint,
  Coupon,
  DeliveryLocation,
  MenuItem,
  Order,
  StoreConfig,
  UserProfile,
  UserRole,
} from '../types';
import { HERO_BANNER_IMAGE } from '../lib/seedData';
import { calculateDeliveryQuote, formatDateTime, formatINR } from '../lib/geo';
import { createComplaint, updateOrderStatus } from '../lib/storeService';
import { DishVisual, VegMark } from './DishVisual';
import { ORDER_STATUS_LABEL, OrderReceiptModal, OrderTimeline } from './OrderTracker';

export type CustomerTab = 'home' | 'categories' | 'orders' | 'account';

interface CustomerPortalProps {
  tab: CustomerTab;
  store: StoreConfig;
  categories: Category[];
  menuItems: MenuItem[];
  coupons: Coupon[];
  cart: CartItem[];
  orders: Order[];
  complaints: Complaint[];
  location: DeliveryLocation | null;
  userProfile: UserProfile | null;
  effectiveRole: UserRole;
  isSignedIn: boolean;
  onChangeTab: (tab: CustomerTab) => void;
  onOpenLocation: () => void;
  onOpenProduct: (item: MenuItem) => void;
  onQuickAdd: (item: MenuItem) => void;
  onUpdateCartQty: (key: string, delta: number) => void;
  onToggleFavorite: (itemId: string) => void;
  onReorder: (order: Order) => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onOpenWorkspace: (mode: 'owner' | 'kitchen' | 'delivery') => void;
  onSaveProfilePhone: (name: string, phone: string) => Promise<void>;
  onDeleteAddress: (id: string) => Promise<void>;
  onSaveCurrentLocation: (label: string) => Promise<void>;
}

function DishCard({
  item,
  qtyInCart,
  isFavorite,
  onOpen,
  onQuickAdd,
  onChangeQty,
  onToggleFavorite,
}: {
  item: MenuItem;
  qtyInCart: number;
  isFavorite: boolean;
  onOpen: () => void;
  onQuickAdd: () => void;
  onChangeQty: (delta: number) => void;
  onToggleFavorite: () => void;
}) {
  const effectivePrice =
    item.discountedPrice && item.discountedPrice > 0 && item.discountedPrice < item.price
      ? item.discountedPrice
      : item.price;

  return (
    <article className="group bg-white border border-neutral-200/80 rounded-2xl overflow-hidden flex flex-col transition-shadow duration-200 hover:shadow-md">
      <div className="relative cursor-pointer" onClick={onOpen}>
        <DishVisual item={item} className="w-full aspect-[4/3]" />
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite();
          }}
          aria-label={isFavorite ? 'Remove favourite' : 'Save favourite'}
          className="absolute top-2.5 right-2.5 w-8 h-8 rounded-full bg-white/95 shadow-xs flex items-center justify-center hover:bg-white transition-colors"
        >
          <Heart
            className={`w-4 h-4 ${isFavorite ? 'fill-red-500 text-red-500' : 'text-neutral-500'}`}
          />
        </button>
      </div>

      <div className="p-4 flex-1 flex flex-col">
        <div className="flex items-center gap-1.5 text-xs text-neutral-500 mb-1">
          <VegMark isVeg={item.isVeg} />
          <span className="truncate">{item.categoryName}</span>
          <span aria-hidden="true">·</span>
          <span className="whitespace-nowrap">{item.prepTimeMins} min</span>
          {item.isTodaySpecial && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-orange-700 font-medium whitespace-nowrap">Today&apos;s special</span>
            </>
          )}
        </div>

        <h3
          onClick={onOpen}
          className="text-[15px] font-semibold text-neutral-900 cursor-pointer hover:text-orange-700 transition-colors line-clamp-1"
        >
          {item.name}
        </h3>
        <p className="text-xs text-neutral-500 line-clamp-2 mt-1 leading-relaxed">
          {item.description}
        </p>

        <div className="mt-auto pt-3 flex items-center justify-between gap-2">
          <div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-[15px] font-bold text-neutral-900 tabular-nums">
                {formatINR(effectivePrice)}
              </span>
              {item.discountedPrice && item.discountedPrice < item.price && (
                <span className="text-xs text-neutral-400 line-through tabular-nums">
                  {formatINR(item.price)}
                </span>
              )}
            </div>
            <p className="text-[11px] text-neutral-400">{item.unitLabel}</p>
          </div>

          {!item.isAvailable ? (
            <span className="text-xs font-medium text-neutral-400">Sold out</span>
          ) : qtyInCart > 0 ? (
            <div className="flex items-center bg-orange-600 text-white rounded-xl h-9 overflow-hidden">
              <button
                type="button"
                onClick={() => onChangeQty(-1)}
                aria-label={`Remove one ${item.name}`}
                className="w-8 h-full flex items-center justify-center hover:bg-orange-700 transition-colors"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="w-6 text-center text-xs font-semibold tabular-nums">{qtyInCart}</span>
              <button
                type="button"
                onClick={() => onChangeQty(1)}
                aria-label={`Add one more ${item.name}`}
                className="w-8 h-full flex items-center justify-center hover:bg-orange-700 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onQuickAdd}
              className="h-9 px-4 rounded-xl border border-orange-600 text-orange-700 hover:bg-orange-600 hover:text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              Add
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

export function CustomerPortal(props: CustomerPortalProps) {
  const {
    tab,
    store,
    categories,
    menuItems,
    coupons,
    cart,
    orders,
    complaints,
    location,
    userProfile,
    effectiveRole,
    isSignedIn,
    onChangeTab,
    onOpenLocation,
    onOpenProduct,
    onQuickAdd,
    onUpdateCartQty,
    onToggleFavorite,
    onReorder,
    onSignIn,
    onSignOut,
    onOpenWorkspace,
    onSaveProfilePhone,
    onDeleteAddress,
    onSaveCurrentLocation,
  } = props;

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [onlySpecials, setOnlySpecials] = useState<'all' | 'special' | 'bestseller' | 'recommended'>('all');
  const [receiptOrder, setReceiptOrder] = useState<Order | null>(null);
  const [complaintModal, setComplaintModal] = useState<Order | null>(null);
  const [complaintSubject, setComplaintSubject] = useState('');
  const [complaintMsg, setComplaintMsg] = useState('');
  const [complaintSaving, setComplaintSaving] = useState(false);
  const [editName, setEditName] = useState(userProfile?.name || '');
  const [editPhone, setEditPhone] = useState(userProfile?.phone || '');
  const [addressLabel, setAddressLabel] = useState('Home');
  const [profileMsg, setProfileMsg] = useState<string | null>(null);

  const deliveryQuote = location
    ? calculateDeliveryQuote(store, location.lat, location.lng, 300)
    : null;

  const activeCategories = useMemo(
    () => categories.filter((c) => c.isActive).sort((a, b) => a.sortOrder - b.sortOrder),
    [categories]
  );

  const cartQtyMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (const c of cart) {
      map[c.itemId] = (map[c.itemId] || 0) + c.qty;
    }
    return map;
  }, [cart]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return menuItems.filter((item) => {
      if (selectedCategory !== 'all' && item.categoryId !== selectedCategory) return false;
      if (onlySpecials === 'special' && !item.isTodaySpecial) return false;
      if (onlySpecials === 'bestseller' && !item.isBestSeller) return false;
      if (onlySpecials === 'recommended' && !item.isRecommended) return false;
      if (q) {
        return (
          item.name.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          item.categoryName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [menuItems, search, selectedCategory, onlySpecials]);

  const todaySpecials = useMemo(
    () => menuItems.filter((i) => i.isTodaySpecial && i.isAvailable).slice(0, 6),
    [menuItems]
  );

  const favoriteItems = useMemo(
    () => menuItems.filter((i) => (userProfile?.favorites || []).includes(i.id)),
    [menuItems, userProfile]
  );

  const handleSubmitComplaint = async () => {
    if (!complaintModal || !userProfile || !complaintSubject.trim() || !complaintMsg.trim()) return;
    setComplaintSaving(true);
    try {
      const now = new Date().toISOString();
      await createComplaint({
        orderNumber: complaintModal.orderNumber,
        customerUid: userProfile.uid,
        customerName: userProfile.name,
        customerPhone: userProfile.phone || complaintModal.customerPhone,
        subject: complaintSubject.trim().slice(0, 120),
        message: complaintMsg.trim().slice(0, 600),
        status: 'open',
        resolutionNote: '',
        createdAt: now,
        updatedAt: now,
      });
      setComplaintModal(null);
      setComplaintSubject('');
      setComplaintMsg('');
    } finally {
      setComplaintSaving(false);
    }
  };

  const renderCard = (item: MenuItem) => {
    const qty = cartQtyMap[item.id] || 0;
    const baseKey = cart.find((c) => c.itemId === item.id)?.key || '';
    return (
      <DishCard
        key={item.id}
        item={item}
        qtyInCart={qty}
        isFavorite={(userProfile?.favorites || []).includes(item.id)}
        onOpen={() => onOpenProduct(item)}
        onQuickAdd={() => onQuickAdd(item)}
        onChangeQty={(delta) => {
          if (baseKey) onUpdateCartQty(baseKey, delta);
        }}
        onToggleFavorite={() => onToggleFavorite(item.id)}
      />
    );
  };

  if (tab === 'orders') {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-neutral-900">
              Your orders
            </h1>
            <p className="text-sm text-neutral-500 mt-1">
              Track live kitchen preparation, dispatch updates, and past receipts.
            </p>
          </div>
        </div>

        {!isSignedIn ? (
          <div className="border border-neutral-200 rounded-2xl p-8 text-center">
            <Clock className="w-8 h-8 text-neutral-400 mx-auto mb-3" />
            <h2 className="font-semibold text-neutral-900">Sign in to view your orders</h2>
            <p className="text-sm text-neutral-500 mt-1 max-w-sm mx-auto">
              Your order history and live tracking timeline are private to your account.
            </p>
            <button
              type="button"
              onClick={onSignIn}
              className="mt-5 px-6 h-11 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold"
            >
              Sign in with Google
            </button>
          </div>
        ) : orders.length === 0 ? (
          <div className="border border-neutral-200 rounded-2xl p-8 text-center">
            <UtensilsCrossed className="w-8 h-8 text-neutral-400 mx-auto mb-3" />
            <h2 className="font-semibold text-neutral-900">No orders yet</h2>
            <p className="text-sm text-neutral-500 mt-1">
              Place your first order from {store.name} to track it live here.
            </p>
            <button
              type="button"
              onClick={() => onChangeTab('home')}
              className="mt-5 px-6 h-11 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold"
            >
              Browse menu
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            {orders.map((order) => (
              <div
                key={order.id}
                className="border border-neutral-200 rounded-2xl p-5 bg-white space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-neutral-500">
                      <span className="font-mono font-semibold text-neutral-900">
                        {order.orderNumber}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{formatDateTime(order.createdAt)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{order.distanceKm.toFixed(1)} km</span>
                    </div>
                    <h3 className="text-base font-semibold text-neutral-900 mt-1">
                      {ORDER_STATUS_LABEL[order.status]}
                    </h3>
                    {order.status !== 'delivered' && order.status !== 'cancelled' && (
                      <p className="text-xs text-orange-700 font-medium mt-0.5">
                        Estimated arrival: ~{order.estimatedMins} mins
                      </p>
                    )}
                  </div>
                  <div className="text-right">
                    <p className="text-lg font-bold text-neutral-900 tabular-nums">
                      {formatINR(order.totalAmount)}
                    </p>
                    <p className="text-xs text-neutral-500 capitalize">
                      {order.paymentMethod} · {order.paymentStatus.replace(/_/g, ' ')}
                    </p>
                  </div>
                </div>

                <OrderTimeline status={order.status} />

                <div className="text-xs text-neutral-600 pt-3 border-t border-neutral-100 space-y-1">
                  {order.items.map((it, idx) => (
                    <div key={`${it.itemId}-${idx}`} className="flex justify-between">
                      <span>
                        {it.qty} × {it.name}
                      </span>
                      <span className="tabular-nums">{formatINR(it.price * it.qty)}</span>
                    </div>
                  ))}
                  {order.assignedDeliveryName && (
                    <p className="pt-2 text-neutral-700">
                      Delivery partner: <strong>{order.assignedDeliveryName}</strong>
                    </p>
                  )}
                  {order.cancelReason && (
                    <p className="pt-1 text-red-700">Reason: {order.cancelReason}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => onReorder(order)}
                    className="h-9 px-3.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Reorder
                  </button>
                  <button
                    type="button"
                    onClick={() => setReceiptOrder(order)}
                    className="h-9 px-3.5 rounded-lg border border-neutral-200 hover:bg-neutral-50 text-neutral-800 text-xs font-medium flex items-center gap-1.5"
                  >
                    <Printer className="w-3.5 h-3.5" /> Receipt
                  </button>
                  <button
                    type="button"
                    onClick={() => setComplaintModal(order)}
                    className="h-9 px-3.5 rounded-lg border border-neutral-200 hover:bg-neutral-50 text-neutral-700 text-xs font-medium flex items-center gap-1.5"
                  >
                    <MessageSquareWarning className="w-3.5 h-3.5" /> Support
                  </button>
                  {order.status === 'received' && (
                    <button
                      type="button"
                      onClick={() =>
                        void updateOrderStatus({
                          order,
                          nextStatus: 'cancelled',
                          actorName: userProfile?.name || 'Customer',
                          actorRole: 'customer',
                          cancelReason: 'Cancelled by customer before acceptance',
                        })
                      }
                      className="h-9 px-3.5 rounded-lg border border-red-200 hover:bg-red-50 text-red-700 text-xs font-medium ml-auto"
                    >
                      Cancel order
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {receiptOrder && (
          <OrderReceiptModal
            order={receiptOrder}
            store={store}
            onClose={() => setReceiptOrder(null)}
          />
        )}

        {complaintModal && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
              <h3 className="font-display text-lg font-semibold text-neutral-900">
                Report an issue · {complaintModal.orderNumber}
              </h3>
              <input
                type="text"
                value={complaintSubject}
                onChange={(e) => setComplaintSubject(e.target.value)}
                placeholder="Subject (e.g. Missing item, late delivery)"
                className="w-full h-11 px-3 text-sm border border-neutral-200 rounded-xl"
              />
              <textarea
                rows={3}
                value={complaintMsg}
                onChange={(e) => setComplaintMsg(e.target.value)}
                placeholder="Tell us how we can help resolve this..."
                className="w-full p-3 text-sm border border-neutral-200 rounded-xl"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setComplaintModal(null)}
                  className="h-10 px-4 rounded-xl border border-neutral-200 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={complaintSaving}
                  onClick={() => void handleSubmitComplaint()}
                  className="h-10 px-5 rounded-xl bg-orange-600 text-white text-sm font-semibold"
                >
                  {complaintSaving ? 'Sending…' : 'Submit ticket'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (tab === 'account') {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-neutral-900">
            Account &amp; preferences
          </h1>
          <p className="text-sm text-neutral-500 mt-1">
            Manage saved addresses, favourite dishes, support tickets, and team portals.
          </p>
        </div>

        {!isSignedIn || !userProfile ? (
          <div className="border border-neutral-200 rounded-2xl p-8 text-center">
            <h2 className="text-lg font-semibold text-neutral-900">Sign in to your account</h2>
            <p className="text-sm text-neutral-500 mt-1 max-w-md mx-auto">
              Save your Belaganj delivery addresses, reorder favourites in one tap, and access staff tools if authorized.
            </p>
            <button
              type="button"
              onClick={onSignIn}
              className="mt-5 px-6 h-11 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold"
            >
              Continue with Google
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <section className="border border-neutral-200 rounded-2xl p-5 space-y-4">
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="font-semibold text-neutral-900">{userProfile.name}</h2>
                  <p className="text-xs text-neutral-500">
                    {userProfile.email} · Role: <span className="capitalize">{effectiveRole}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="text-xs font-medium text-neutral-600 hover:text-red-600 flex items-center gap-1"
                >
                  <LogOut className="w-3.5 h-3.5" /> Sign out
                </button>
              </div>
              <div className="space-y-3 pt-2 border-t border-neutral-100">
                <div>
                  <label className="block text-xs font-medium text-neutral-600 mb-1">Display name</label>
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-600 mb-1">Mobile number</label>
                  <input
                    type="tel"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-xl"
                  />
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await onSaveProfilePhone(editName || userProfile.name, editPhone);
                    setProfileMsg('Profile saved.');
                    window.setTimeout(() => setProfileMsg(null), 2500);
                  }}
                  className="h-10 px-4 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-semibold"
                >
                  Save contact info
                </button>
                {profileMsg && <p className="text-xs text-emerald-700">{profileMsg}</p>}
              </div>
            </section>

            <section className="border border-neutral-200 rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-neutral-900">Saved addresses</h2>
                <button
                  type="button"
                  onClick={onOpenLocation}
                  className="text-xs font-medium text-orange-700 hover:underline"
                >
                  Pick on map
                </button>
              </div>
              {location && (
                <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200 space-y-2">
                  <p className="text-xs text-neutral-700 truncate">{location.address}</p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={addressLabel}
                      onChange={(e) => setAddressLabel(e.target.value)}
                      placeholder="Label (Home, Shop)"
                      className="flex-1 h-9 px-2.5 text-xs bg-white border border-neutral-200 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={() => void onSaveCurrentLocation(addressLabel || 'Saved')}
                      className="px-3 h-9 rounded-lg bg-orange-600 text-white text-xs font-semibold"
                    >
                      Save pin
                    </button>
                  </div>
                </div>
              )}
              <div className="space-y-2">
                {(userProfile.savedAddresses || []).length === 0 ? (
                  <p className="text-xs text-neutral-500">No saved addresses yet.</p>
                ) : (
                  userProfile.savedAddresses.map((addr) => (
                    <div
                      key={addr.id}
                      className="flex items-start justify-between gap-3 py-2 border-b border-neutral-100 last:border-b-0"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-neutral-900">{addr.label}</p>
                        <p className="text-xs text-neutral-500 truncate">{addr.address}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void onDeleteAddress(addr.id)}
                        className="text-xs text-neutral-400 hover:text-red-600"
                      >
                        Remove
                      </button>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        )}

        {/* Staff workspace launchers */}
        {(effectiveRole === 'owner' || effectiveRole === 'kitchen' || effectiveRole === 'delivery') && (
          <section className="border border-neutral-200 rounded-2xl p-5 space-y-3">
            <h2 className="font-semibold text-neutral-900">Team workspace</h2>
            <p className="text-xs text-neutral-500">
              Open operations tools authorized for your account role ({effectiveRole}).
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              {effectiveRole === 'owner' && (
                <button
                  type="button"
                  onClick={() => onOpenWorkspace('owner')}
                  className="p-4 rounded-xl border border-neutral-200 hover:border-orange-500 text-left flex items-center justify-between transition-colors"
                >
                  <div>
                    <ShieldCheck className="w-5 h-5 text-orange-600 mb-1.5" />
                    <p className="text-sm font-semibold text-neutral-900">Owner dashboard</p>
                    <p className="text-xs text-neutral-500">Menu, orders, reports</p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-neutral-400" />
                </button>
              )}
              {(effectiveRole === 'owner' || effectiveRole === 'kitchen') && (
                <button
                  type="button"
                  onClick={() => onOpenWorkspace('kitchen')}
                  className="p-4 rounded-xl border border-neutral-200 hover:border-orange-500 text-left flex items-center justify-between transition-colors"
                >
                  <div>
                    <UtensilsCrossed className="w-5 h-5 text-orange-600 mb-1.5" />
                    <p className="text-sm font-semibold text-neutral-900">Kitchen display</p>
                    <p className="text-xs text-neutral-500">Accepted order queue</p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-neutral-400" />
                </button>
              )}
              {(effectiveRole === 'owner' || effectiveRole === 'delivery') && (
                <button
                  type="button"
                  onClick={() => onOpenWorkspace('delivery')}
                  className="p-4 rounded-xl border border-neutral-200 hover:border-orange-500 text-left flex items-center justify-between transition-colors"
                >
                  <div>
                    <Truck className="w-5 h-5 text-orange-600 mb-1.5" />
                    <p className="text-sm font-semibold text-neutral-900">Delivery app</p>
                    <p className="text-xs text-neutral-500">Assigned drops &amp; nav</p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-neutral-400" />
                </button>
              )}
            </div>
          </section>
        )}

        {favoriteItems.length > 0 && (
          <section className="space-y-4">
            <h2 className="font-display text-xl font-semibold text-neutral-900">Favourite dishes</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {favoriteItems.map(renderCard)}
            </div>
          </section>
        )}

        {complaints.length > 0 && (
          <section className="border border-neutral-200 rounded-2xl p-5 space-y-3">
            <h2 className="font-semibold text-neutral-900">Support requests</h2>
            <div className="divide-y divide-neutral-100">
              {complaints.map((c) => (
                <div key={c.id} className="py-3 text-sm">
                  <div className="flex justify-between gap-2">
                    <span className="font-medium text-neutral-900">{c.subject}</span>
                    <span className="text-xs capitalize text-neutral-500">{c.status}</span>
                  </div>
                  <p className="text-xs text-neutral-500 mt-0.5">{c.orderNumber} · {c.message}</p>
                  {c.resolutionNote && (
                    <p className="text-xs text-emerald-700 mt-1">Reply: {c.resolutionNote}</p>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-10 pb-12">
      {tab === 'home' && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-5 sm:pt-7">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-5 flex flex-col justify-center space-y-5 py-2">
              <p className="text-xs font-medium text-orange-700">
                Patna-Gaya Road, Irki, Belaganj · Open {store.openTime}–{store.closeTime}
              </p>
              <h1 className="font-display text-3xl sm:text-4xl lg:text-[44px] font-bold tracking-tight text-neutral-900 leading-[1.12] [text-wrap:balance]">
                Fresh mithai &amp; hot meals delivered inside {store.deliveryRadiusKm} km
              </h1>
              <p className="text-sm sm:text-[15px] text-neutral-600 leading-relaxed max-w-lg">
                {store.tagline}
              </p>

              {/* Delivery location selector card */}
              <button
                type="button"
                onClick={onOpenLocation}
                className="w-full max-w-md text-left p-3.5 rounded-2xl border border-neutral-200 hover:border-orange-500 bg-neutral-50/70 flex items-center gap-3 transition-colors"
              >
                <div className="w-10 h-10 rounded-xl bg-white border border-neutral-200 flex items-center justify-center shrink-0">
                  <MapPin className="w-4 h-4 text-orange-600" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[11px] font-medium text-neutral-500">
                    {location
                      ? deliveryQuote?.eligible
                        ? `Delivering in ~${deliveryQuote.estimatedMins} mins · ${deliveryQuote.straightKm.toFixed(1)} km`
                        : `Outside ${store.deliveryRadiusKm} km radius`
                      : 'Check your delivery address'}
                  </p>
                  <p className="text-sm font-semibold text-neutral-900 truncate">
                    {location ? location.address : 'Select pin on 10 km radius map'}
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-neutral-400 shrink-0" />
              </button>

              {!store.isAcceptingOrders && (
                <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2 max-w-md">
                  Orders are currently paused by the kitchen.
                </p>
              )}
            </div>

            <div className="lg:col-span-7 relative rounded-2xl overflow-hidden bg-neutral-100 min-h-[240px] lg:min-h-[380px]">
              <img
                src={HERO_BANNER_IMAGE}
                alt="Fresh Indian sweets, samosas, gulab jamun, and masala chai spread"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent flex items-end p-5 sm:p-6">
                <div className="text-white space-y-1">
                  <p className="text-xs font-medium text-white/85">
                    Pure vegetarian kitchen · Min order {formatINR(store.minOrderAmount)}
                  </p>
                  <p className="font-display text-lg sm:text-xl font-semibold">
                    {store.banners[0]?.title || 'Free delivery above ₹499'}
                  </p>
                  <p className="text-xs text-white/85">
                    {store.banners[0]?.subtitle || 'Use WELCOME50 for ₹50 off your first order'}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Slim active offers line */}
          {coupons.filter((c) => c.isActive).length > 0 && (
            <div className="mt-6 flex items-center gap-4 overflow-x-auto no-scrollbar py-3 border-y border-neutral-100 text-xs">
              <span className="font-semibold text-neutral-900 whitespace-nowrap shrink-0">
                Active offers
              </span>
              {coupons
                .filter((c) => c.isActive)
                .map((c) => (
                  <span key={c.id} className="text-neutral-600 whitespace-nowrap shrink-0">
                    <strong className="font-mono text-orange-700">{c.code}</strong> · {c.description}
                  </span>
                ))}
            </div>
          )}
        </section>
      )}

      {/* Search & Category filter bar */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search sweets, samosa, thali, lassi..."
              className="w-full h-11 pl-10 pr-4 text-sm bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-neutral-100 rounded-xl overflow-x-auto no-scrollbar">
            {(
              [
                ['all', 'All items'],
                ['special', "Today's special"],
                ['bestseller', 'Best sellers'],
                ['recommended', 'Recommended'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setOnlySpecials(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                  onlySpecials === key
                    ? 'bg-white text-neutral-900 shadow-xs'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Category segmented selector */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`px-4 h-9 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              selectedCategory === 'all'
                ? 'bg-neutral-900 text-white'
                : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200/70'
            }`}
          >
            All Categories
          </button>
          {activeCategories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className={`px-4 h-9 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                selectedCategory === cat.id
                  ? 'bg-neutral-900 text-white'
                  : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200/70'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>

        {/* Today's special strip when viewing home unfiltered */}
        {tab === 'home' && selectedCategory === 'all' && onlySpecials === 'all' && !search && todaySpecials.length > 0 && (
          <div className="space-y-4 pt-2">
            <div className="flex items-baseline justify-between">
              <h2 className="font-display text-2xl font-semibold text-neutral-900">
                Popular &amp; today&apos;s specials
              </h2>
              <button
                type="button"
                onClick={() => onChangeTab('categories')}
                className="text-xs font-medium text-orange-700 hover:underline whitespace-nowrap"
              >
                Explore all categories
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {todaySpecials.map(renderCard)}
            </div>
          </div>
        )}

        {/* Full catalog grid */}
        <div className="space-y-4 pt-4">
          <div className="flex items-baseline justify-between">
            <h2 className="font-display text-2xl font-semibold text-neutral-900">
              {selectedCategory === 'all'
                ? 'Full menu'
                : activeCategories.find((c) => c.id === selectedCategory)?.name || 'Menu'}
            </h2>
            <span className="text-xs text-neutral-500 tabular-nums">
              {filteredItems.length} dishes
            </span>
          </div>

          {filteredItems.length === 0 ? (
            <div className="border border-neutral-200 rounded-2xl p-10 text-center">
              <p className="font-medium text-neutral-800">No dishes match your filter</p>
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setSelectedCategory('all');
                  setOnlySpecials('all');
                }}
                className="mt-3 text-xs font-semibold text-orange-700 hover:underline"
              >
                Clear filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
              {filteredItems.map(renderCard)}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
