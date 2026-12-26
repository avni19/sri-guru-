import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  CheckCircle2,
  Grid2x2,
  Home,
  MapPin,
  ReceiptText,
  ShoppingBag,
  User as UserIcon,
} from 'lucide-react';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './lib/firebase';
import {
  BOOTSTRAP_OWNER_EMAIL,
  DEFAULT_CATEGORIES,
  DEFAULT_COUPONS,
  DEFAULT_MENU_ITEMS,
  DEFAULT_STORE_CONFIG,
} from './lib/seedData';
import {
  fetchAllStaff,
  fetchAllUsers,
  fetchAuditLogs,
  fetchCategories,
  fetchCoupons,
  fetchMenuItems,
  fetchStaffByEmail,
  fetchStoreConfig,
  fetchUserProfile,
  upsertUserProfile,
} from './lib/storeService';
import { formatINR } from './lib/geo';
import type {
  AuditLog,
  CartItem,
  Category,
  Complaint,
  Coupon,
  CustomizationOption,
  DeliveryLocation,
  MenuItem,
  Order,
  StaffMember,
  StoreConfig,
  UserProfile,
  UserRole,
} from './types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { CustomerPortal, type CustomerTab } from './components/CustomerPortal';
import {
  CartCheckoutDrawer,
  LocationPickerModal,
  ProductDetailModal,
} from './components/CustomerModals';
import { AdminDashboard } from './components/AdminDashboard';
import { KitchenPortal } from './components/KitchenPortal';
import { DeliveryPortal } from './components/DeliveryPortal';

type WorkspaceMode = 'customer' | 'owner' | 'kitchen' | 'delivery';

const CART_STORAGE_KEY = 'sgj_cart_v1';
const LOC_STORAGE_KEY = 'sgj_loc_v1';

function AppContent() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [effectiveRole, setEffectiveRole] = useState<UserRole>('customer');

  const [workspace, setWorkspace] = useState<WorkspaceMode>('customer');
  const [customerTab, setCustomerTab] = useState<CustomerTab>('home');

  const [store, setStore] = useState<StoreConfig>(DEFAULT_STORE_CONFIG);
  const [categories, setCategories] = useState<Category[]>(DEFAULT_CATEGORIES);
  const [menuItems, setMenuItems] = useState<MenuItem[]>(DEFAULT_MENU_ITEMS);
  const [coupons, setCoupons] = useState<Coupon[]>(DEFAULT_COUPONS);

  const [orders, setOrders] = useState<Order[]>([]);
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [customers, setCustomers] = useState<UserProfile[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const raw = localStorage.getItem(CART_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as CartItem[]) : [];
    } catch {
      return [];
    }
  });

  const [location, setLocation] = useState<DeliveryLocation | null>(() => {
    try {
      const raw = localStorage.getItem(LOC_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as DeliveryLocation) : null;
    } catch {
      return null;
    }
  });

  const [showLocationModal, setShowLocationModal] = useState(false);
  const [showCartDrawer, setShowCartDrawer] = useState(false);
  const [activeProduct, setActiveProduct] = useState<MenuItem | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Ignore storage errors
    }
  }, [cart]);

  useEffect(() => {
    try {
      if (location) localStorage.setItem(LOC_STORAGE_KEY, JSON.stringify(location));
    } catch {
      // Ignore storage errors
    }
  }, [location]);

  const loadCatalog = useCallback(async () => {
    const [cfg, cats, items, cps] = await Promise.all([
      fetchStoreConfig(),
      fetchCategories(),
      fetchMenuItems(),
      fetchCoupons(),
    ]);
    if (cfg) setStore(cfg);
    if (cats.length > 0) setCategories(cats);
    if (items.length > 0) setMenuItems(items);
    if (cps.length > 0) setCoupons(cps);
  }, []);

  const loadOwnerCollections = useCallback(async () => {
    try {
      const [usersData, staffData, logsData] = await Promise.all([
        fetchAllUsers(),
        fetchAllStaff(),
        fetchAuditLogs(),
      ]);
      setCustomers(usersData);
      setStaff(staffData);
      setAuditLogs(logsData);
    } catch (err) {
      console.warn('Owner collections fetch skipped:', err);
    }
  }, []);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  // Auth listener & RBAC role resolution
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setUserProfile(null);
        setEffectiveRole('customer');
        setOrders([]);
        setComplaints([]);
        setWorkspace('customer');
        setAuthReady(true);
        return;
      }

      const email = (user.email || '').toLowerCase().trim();
      let role: UserRole = 'customer';
      if (email === BOOTSTRAP_OWNER_EMAIL && user.emailVerified) {
        role = 'owner';
      } else if (email && user.emailVerified) {
        const staffDoc = await fetchStaffByEmail(email);
        if (staffDoc && staffDoc.isActive) {
          role = staffDoc.role;
        }
      }
      setEffectiveRole(role);

      let profile = await fetchUserProfile(user.uid);
      if (!profile) {
        profile = {
          uid: user.uid,
          name: user.displayName || email.split('@')[0] || 'Customer',
          email,
          phone: '',
          role: 'customer',
          savedAddresses: [],
          favorites: [],
        };
        try {
          await upsertUserProfile(profile);
        } catch {
          // Allow browsing if rules reject initial write
        }
      }
      setUserProfile(profile);
      setAuthReady(true);

      if (role === 'owner') {
        void loadOwnerCollections();
      }
    });
    return unsub;
  }, [loadOwnerCollections]);

  // Live orders subscription strictly scoped by role
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const email = (firebaseUser.email || '').toLowerCase().trim();
    const uid = firebaseUser.uid;

    let q;
    if (effectiveRole === 'owner') {
      q = query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(150));
    } else if (effectiveRole === 'kitchen') {
      q = query(
        collection(db, 'orders'),
        where('status', 'in', ['accepted', 'preparing', 'ready']),
        limit(80)
      );
    } else if (effectiveRole === 'delivery') {
      q = query(
        collection(db, 'orders'),
        where('assignedDeliveryEmail', '==', email),
        limit(80)
      );
    } else {
      q = query(collection(db, 'orders'), where('customerUid', '==', uid), limit(50));
    }

    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) }))
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setOrders(rows);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'orders');
      }
    );
    return unsub;
  }, [authReady, firebaseUser, effectiveRole]);

  // Live complaints subscription
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const q =
      effectiveRole === 'owner'
        ? query(collection(db, 'complaints'), limit(100))
        : query(
            collection(db, 'complaints'),
            where('customerUid', '==', firebaseUser.uid),
            limit(30)
          );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setComplaints(
          snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<Complaint, 'id'>) }))
            .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
        );
      },
      (err) => {
        console.warn('Complaints subscription skipped:', err);
      }
    );
    return unsub;
  }, [authReady, firebaseUser, effectiveRole]);

  const handleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      console.error('Sign in failed:', err);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setWorkspace('customer');
    setCustomerTab('home');
  };

  const addToCart = (item: MenuItem, qty: number, selectedOptions: CustomizationOption[]) => {
    if (!item.isAvailable) return;
    const basePrice =
      item.discountedPrice && item.discountedPrice > 0 && item.discountedPrice < item.price
        ? item.discountedPrice
        : item.price;
    const extra = selectedOptions.reduce((s, o) => s + o.price, 0);
    const optionKey = selectedOptions
      .map((o) => o.id)
      .sort()
      .join(',');
    const key = `${item.id}::${optionKey}`;

    setCart((prev) => {
      const idx = prev.findIndex((c) => c.key === key);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], qty: copy[idx].qty + qty };
        return copy;
      }
      return [
        ...prev,
        {
          key,
          itemId: item.id,
          name: item.name,
          basePrice,
          unitPrice: basePrice + extra,
          qty,
          isVeg: item.isVeg,
          imageUrl: item.imageUrl,
          visualTheme: item.visualTheme,
          prepTimeMins: item.prepTimeMins,
          selectedOptions,
        },
      ];
    });
  };

  const updateCartQty = (key: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => (c.key === key ? { ...c, qty: c.qty + delta } : c))
        .filter((c) => c.qty > 0)
    );
  };

  const removeCartItem = (key: string) => {
    setCart((prev) => prev.filter((c) => c.key !== key));
  };

  const handleReorder = (order: Order) => {
    const newItems: CartItem[] = [];
    for (const snap of order.items) {
      const live = menuItems.find((m) => m.id === snap.itemId);
      if (!live || !live.isAvailable) continue;
      const basePrice =
        live.discountedPrice && live.discountedPrice < live.price ? live.discountedPrice : live.price;
      newItems.push({
        key: `${live.id}::reorder`,
        itemId: live.id,
        name: live.name,
        basePrice,
        unitPrice: basePrice,
        qty: snap.qty,
        isVeg: live.isVeg,
        imageUrl: live.imageUrl,
        visualTheme: live.visualTheme,
        prepTimeMins: live.prepTimeMins,
        selectedOptions: [],
      });
    }
    if (newItems.length > 0) {
      setCart(newItems);
      setShowCartDrawer(true);
    }
  };

  const handleToggleFavorite = async (itemId: string) => {
    if (!userProfile || !firebaseUser) {
      void handleSignIn();
      return;
    }
    const current = userProfile.favorites || [];
    const next = current.includes(itemId)
      ? current.filter((x) => x !== itemId)
      : [...current, itemId];
    const updated = { ...userProfile, favorites: next };
    setUserProfile(updated);
    await upsertUserProfile(updated);
  };

  const handleSaveProfilePhone = async (name: string, phone: string) => {
    if (!userProfile) return;
    const updated = { ...userProfile, name: name.trim(), phone: phone.trim() };
    setUserProfile(updated);
    await upsertUserProfile(updated);
  };

  const handleSaveCurrentLocation = async (label: string) => {
    if (!userProfile || !location) return;
    const saved = {
      id: `addr-${Date.now()}`,
      label,
      address: location.address,
      landmark: location.landmark,
      lat: location.lat,
      lng: location.lng,
    };
    const updated = {
      ...userProfile,
      savedAddresses: [saved, ...(userProfile.savedAddresses || [])].slice(0, 10),
    };
    setUserProfile(updated);
    await upsertUserProfile(updated);
  };

  const handleDeleteAddress = async (id: string) => {
    if (!userProfile) return;
    const updated = {
      ...userProfile,
      savedAddresses: (userProfile.savedAddresses || []).filter((a) => a.id !== id),
    };
    setUserProfile(updated);
    await upsertUserProfile(updated);
  };

  const cartSummary = useMemo(() => {
    const count = cart.reduce((s, c) => s + c.qty, 0);
    const total = cart.reduce((s, c) => s + c.unitPrice * c.qty, 0);
    return { count, total };
  }, [cart]);

  const reloadAll = async () => {
    await loadCatalog();
    if (effectiveRole === 'owner') {
      await loadOwnerCollections();
    }
  };

  return (
    <div className="min-h-screen bg-white text-neutral-900 flex flex-col">
      {workspace === 'owner' && effectiveRole === 'owner' ? (
        <AdminDashboard
          store={store}
          categories={categories}
          menuItems={menuItems}
          coupons={coupons}
          orders={orders}
          customers={customers}
          staff={staff}
          complaints={complaints}
          auditLogs={auditLogs}
          userProfile={userProfile}
          onReloadAll={reloadAll}
          onBackToStore={() => setWorkspace('customer')}
        />
      ) : workspace === 'kitchen' && (effectiveRole === 'owner' || effectiveRole === 'kitchen') ? (
        <KitchenPortal
          orders={orders}
          userProfile={userProfile}
          onBackToStore={() => setWorkspace('customer')}
        />
      ) : workspace === 'delivery' && (effectiveRole === 'owner' || effectiveRole === 'delivery') ? (
        <DeliveryPortal
          orders={orders}
          userProfile={userProfile}
          onBackToStore={() => setWorkspace('customer')}
        />
      ) : (
        <>
          {/* Clean 3-zone top bar */}
          <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-neutral-200/80 h-14 md:h-16">
            <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
              <button
                type="button"
                onClick={() => setCustomerTab('home')}
                className="font-display text-lg font-bold tracking-tight text-neutral-900 whitespace-nowrap shrink-0"
              >
                Shree Guru Jee
              </button>

              <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-neutral-600">
                {(
                  [
                    ['home', 'Home'],
                    ['categories', 'Categories'],
                    ['orders', 'Orders'],
                    ['account', 'Account'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setCustomerTab(key)}
                    className={`whitespace-nowrap shrink-0 transition-colors hover:text-neutral-900 ${
                      customerTab === key
                        ? 'text-neutral-900 font-semibold underline decoration-orange-600 decoration-2 underline-offset-8'
                        : ''
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </nav>

              <button
                type="button"
                onClick={() => setShowCartDrawer(true)}
                className="h-10 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors tabular-nums"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>{cartSummary.count > 0 ? `${cartSummary.count} · ${formatINR(cartSummary.total)}` : 'Cart'}</span>
              </button>
            </div>
          </header>

          <main className="flex-1 pb-20 md:pb-8">
            <CustomerPortal
              tab={customerTab}
              store={store}
              categories={categories}
              menuItems={menuItems}
              coupons={coupons}
              cart={cart}
              orders={orders}
              complaints={complaints}
              location={location}
              userProfile={userProfile}
              effectiveRole={effectiveRole}
              isSignedIn={Boolean(firebaseUser)}
              onChangeTab={setCustomerTab}
              onOpenLocation={() => setShowLocationModal(true)}
              onOpenProduct={(item) => setActiveProduct(item)}
              onQuickAdd={(item) => addToCart(item, 1, [])}
              onUpdateCartQty={updateCartQty}
              onToggleFavorite={(id) => void handleToggleFavorite(id)}
              onReorder={handleReorder}
              onSignIn={() => void handleSignIn()}
              onSignOut={() => void handleSignOut()}
              onOpenWorkspace={(mode) => {
                if (mode === 'owner') void loadOwnerCollections();
                setWorkspace(mode);
              }}
              onSaveProfilePhone={handleSaveProfilePhone}
              onDeleteAddress={handleDeleteAddress}
              onSaveCurrentLocation={handleSaveCurrentLocation}
            />
          </main>

          <footer className="border-t border-neutral-100 bg-neutral-50/70 py-8 px-4 sm:px-6 mb-16 md:mb-0">
            <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-neutral-500">
              <div>
                <p className="font-semibold text-neutral-900 text-sm">{store.name}</p>
                <p className="mt-0.5 flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-orange-600 shrink-0" />
                  {store.address}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <span>Delivery radius: {store.deliveryRadiusKm} km</span>
                <a
                  href={`https://www.openstreetmap.org/?mlat=${store.lat}&mlon=${store.lng}#map=15/${store.lat}/${store.lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-orange-700 hover:underline font-medium"
                >
                  View on OpenStreetMap
                </a>
                <a
                  href="/api/openapi.json"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-neutral-900"
                >
                  OpenAPI Spec
                </a>
                <a href={`tel:${store.phone}`} className="hover:text-neutral-900">
                  {store.phone}
                </a>
              </div>
            </div>
          </footer>

          {/* Mobile Bottom Navigation */}
          <nav
            aria-label="Mobile navigation"
            className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-neutral-200 grid grid-cols-4 h-16 pb-safe"
          >
            {(
              [
                ['home', 'Home', Home],
                ['categories', 'Categories', Grid2x2],
                ['orders', 'Orders', ReceiptText],
                ['account', 'Account', UserIcon],
              ] as const
            ).map(([key, label, Icon]) => {
              const active = customerTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setCustomerTab(key)}
                  className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] ${
                    active ? 'text-orange-600' : 'text-neutral-500'
                  }`}
                >
                  <Icon className="w-5 h-5" strokeWidth={active ? 2.2 : 1.8} />
                  <span className="text-[10px] font-medium">{label}</span>
                </button>
              );
            })}
          </nav>

          {showLocationModal && (
            <LocationPickerModal
              store={store}
              currentLocation={location}
              savedAddresses={userProfile?.savedAddresses || []}
              onSave={(loc) => setLocation(loc)}
              onClose={() => setShowLocationModal(false)}
            />
          )}

          {activeProduct && (
            <ProductDetailModal
              item={activeProduct}
              isFavorite={(userProfile?.favorites || []).includes(activeProduct.id)}
              onToggleFavorite={(id) => void handleToggleFavorite(id)}
              onAddToCart={addToCart}
              onClose={() => setActiveProduct(null)}
            />
          )}

          <CartCheckoutDrawer
            isOpen={showCartDrawer}
            store={store}
            cart={cart}
            coupons={coupons}
            menuItems={menuItems}
            location={location}
            userProfile={userProfile}
            isSignedIn={Boolean(firebaseUser)}
            onSignIn={() => void handleSignIn()}
            onOpenLocationPicker={() => {
              setShowCartDrawer(false);
              setShowLocationModal(true);
            }}
            onUpdateQty={updateCartQty}
            onRemoveItem={removeCartItem}
            onClearCart={() => setCart([])}
            onOrderPlaced={(ord) => {
              setShowCartDrawer(false);
              setConfirmedOrder(ord);
            }}
            onClose={() => setShowCartDrawer(false)}
          />

          {confirmedOrder && (
            <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
              <div className="bg-white rounded-2xl max-w-sm w-full p-6 text-center space-y-4 shadow-2xl">
                <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
                <div>
                  <h3 className="font-display text-xl font-bold text-neutral-900">
                    Order confirmed
                  </h3>
                  <p className="font-mono text-sm font-semibold text-orange-700 mt-1">
                    {confirmedOrder.orderNumber}
                  </p>
                  <p className="text-sm text-neutral-600 mt-2">
                    Estimated delivery in ~{confirmedOrder.estimatedMins} minutes · Total{' '}
                    <strong className="tabular-nums">{formatINR(confirmedOrder.totalAmount)}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmedOrder(null);
                    setCustomerTab('orders');
                  }}
                  className="w-full h-11 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold"
                >
                  Track live order
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
