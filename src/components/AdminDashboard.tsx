import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Check,
  Database,
  Download,
  LayoutDashboard,
  MapPin,
  Menu,
  Plus,
  Printer,
  ShoppingBag,
  Tag,
  Trash2,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import * as XLSX from 'xlsx';
import type {
  AuditLog,
  Category,
  Complaint,
  Coupon,
  MenuItem,
  Order,
  OrderStatus,
  StaffMember,
  StoreConfig,
  UserProfile,
} from '../types';
import { formatDateTime, formatINR, formatShortDate, sanitizeId } from '../lib/geo';
import {
  assignOrderDelivery,
  deleteCategoryById,
  deleteCouponById,
  deleteMenuItemById,
  resolveComplaint,
  saveCategory,
  saveCoupon,
  saveMenuItem,
  saveStaffMember,
  saveStoreConfig,
  seedInitialDatabase,
  updateOrderStatus,
} from '../lib/storeService';
import { DeliveryMap } from './DeliveryMap';
import { ORDER_STATUS_LABEL, OrderReceiptModal } from './OrderTracker';
import { VegMark } from './DishVisual';

type AdminSection =
  | 'overview'
  | 'orders'
  | 'menu'
  | 'delivery'
  | 'coupons'
  | 'customers'
  | 'staff'
  | 'reports';

const NAV_ITEMS: { key: AdminSection; label: string; Icon: typeof LayoutDashboard }[] = [
  { key: 'overview', label: 'Overview', Icon: LayoutDashboard },
  { key: 'orders', label: 'Orders', Icon: ShoppingBag },
  { key: 'menu', label: 'Menu & Categories', Icon: UtensilsCrossed },
  { key: 'delivery', label: 'Delivery & Map', Icon: MapPin },
  { key: 'coupons', label: 'Coupons & Offers', Icon: Tag },
  { key: 'customers', label: 'Customers', Icon: Users },
  { key: 'staff', label: 'Staff & Roles', Icon: Users },
  { key: 'reports', label: 'Reports & Audit', Icon: BarChart3 },
];

export function AdminDashboard({
  store,
  categories,
  menuItems,
  coupons,
  orders,
  customers,
  staff,
  complaints,
  auditLogs,
  userProfile,
  onReloadAll,
  onBackToStore,
}: {
  store: StoreConfig;
  categories: Category[];
  menuItems: MenuItem[];
  coupons: Coupon[];
  orders: Order[];
  customers: UserProfile[];
  staff: StaffMember[];
  complaints: Complaint[];
  auditLogs: AuditLog[];
  userProfile: UserProfile | null;
  onReloadAll: () => Promise<void>;
  onBackToStore: () => void;
}) {
  const [section, setSection] = useState<AdminSection>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [receiptOrder, setReceiptOrder] = useState<Order | null>(null);
  const [orderFilter, setOrderFilter] = useState<'all' | OrderStatus>('all');
  const [reportRange, setReportRange] = useState<'daily' | 'weekly' | 'monthly'>('weekly');
  const [seeding, setSeeding] = useState(false);

  // Store settings draft
  const [storeDraft, setStoreDraft] = useState<StoreConfig>(store);
  const [mapLinkInput, setMapLinkInput] = useState(store.mapsLink);

  // Menu form state
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');

  // Coupon form state
  const [couponForm, setCouponForm] = useState<Partial<Coupon>>({
    code: '',
    description: '',
    type: 'percent',
    value: 10,
    minOrderAmount: 299,
    maxDiscount: 100,
    usageLimit: 100,
    firstOrderOnly: false,
    expiresAt: '2027-12-31',
    isActive: true,
  });

  // Staff form state
  const [staffForm, setStaffForm] = useState<Partial<StaffMember>>({
    name: '',
    email: '',
    phone: '',
    role: 'delivery',
    vehicleInfo: '',
    isActive: true,
  });

  const actorName = userProfile?.name || 'Owner';
  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3000);
  };

  const todayStr = new Date().toISOString().slice(0, 10);
  const todayOrders = orders.filter((o) => (o.createdAt || '').slice(0, 10) === todayStr);
  const todayRevenue = todayOrders
    .filter((o) => o.status !== 'cancelled')
    .reduce((sum, o) => sum + o.totalAmount, 0);
  const pendingCount = orders.filter((o) => ['received', 'accepted', 'preparing', 'ready', 'out_for_delivery'].includes(o.status)).length;
  const completedOrders = orders.filter((o) => o.status === 'delivered');
  const cancelledOrders = orders.filter((o) => o.status === 'cancelled');
  const nonCancelled = orders.filter((o) => o.status !== 'cancelled');
  const avgOrderValue =
    nonCancelled.length > 0
      ? Math.round(nonCancelled.reduce((s, o) => s + o.totalAmount, 0) / nonCancelled.length)
      : 0;
  const avgEta =
    completedOrders.length > 0
      ? Math.round(completedOrders.reduce((s, o) => s + (o.estimatedMins || 25), 0) / completedOrders.length)
      : store.avgPrepMins;

  const bestSellers = useMemo(() => {
    const counts: Record<string, { name: string; qty: number; revenue: number }> = {};
    for (const o of nonCancelled) {
      for (const it of o.items) {
        if (!counts[it.name]) counts[it.name] = { name: it.name, qty: 0, revenue: 0 };
        counts[it.name].qty += it.qty;
        counts[it.name].revenue += it.price * it.qty;
      }
    }
    return Object.values(counts)
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 8);
  }, [nonCancelled]);

  const dailyChartData = useMemo(() => {
    const buckets: Record<string, { date: string; revenue: number; orders: number }> = {};
    const days = reportRange === 'daily' ? 1 : reportRange === 'weekly' ? 7 : 30;
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
      buckets[key] = { date: label, revenue: 0, orders: 0 };
    }
    for (const o of nonCancelled) {
      const key = (o.createdAt || '').slice(0, 10);
      if (buckets[key]) {
        buckets[key].revenue += o.totalAmount;
        buckets[key].orders += 1;
      }
    }
    return Object.values(buckets);
  }, [nonCancelled, reportRange]);

  const reportStats = useMemo(() => {
    const cutoffDays = reportRange === 'daily' ? 1 : reportRange === 'weekly' ? 7 : 30;
    const cutoffMs = Date.now() - cutoffDays * 86400000;
    const scoped = orders.filter((o) => new Date(o.createdAt).getTime() >= cutoffMs);
    const valid = scoped.filter((o) => o.status !== 'cancelled');
    const byPayment: Record<string, number> = {};
    for (const o of valid) {
      byPayment[o.paymentMethod] = (byPayment[o.paymentMethod] || 0) + o.totalAmount;
    }
    return {
      scoped,
      grossRevenue: valid.reduce((s, o) => s + o.totalAmount, 0),
      deliveryFees: valid.reduce((s, o) => s + o.deliveryCharge, 0),
      discounts: valid.reduce((s, o) => s + o.discountAmount, 0),
      refunds: scoped
        .filter((o) => o.paymentStatus === 'refunded' || o.paymentStatus === 'refund_pending')
        .reduce((s, o) => s + o.totalAmount, 0),
      byPayment,
    };
  }, [orders, reportRange]);

  const deliveryStaffList = staff.filter((s) => s.role === 'delivery' && s.isActive);

  const exportExcelReport = () => {
    const rows = reportStats.scoped.map((o) => ({
      OrderID: o.orderNumber,
      Date: formatDateTime(o.createdAt),
      Customer: o.customerName,
      Phone: o.customerPhone,
      Status: o.status,
      PaymentMethod: o.paymentMethod,
      PaymentStatus: o.paymentStatus,
      DistanceKm: o.distanceKm,
      Subtotal: o.subtotal,
      Discount: o.discountAmount,
      DeliveryFee: o.deliveryCharge,
      Tax: o.taxAmount,
      Total: o.totalAmount,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Orders Report');
    XLSX.writeFile(wb, `shree-guru-jee-${reportRange}-report.xlsx`);
    showToast('Excel report downloaded.');
  };

  const handleResolveMapLink = async () => {
    if (!mapLinkInput.trim()) return;
    try {
      const resp = await fetch('/api/resolve-map-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: mapLinkInput.trim() }),
      });
      const data = await resp.json();
      if (data.found) {
        setStoreDraft((prev) => ({
          ...prev,
          mapsLink: mapLinkInput.trim(),
          lat: data.lat,
          lng: data.lng,
        }));
        showToast(`Resolved coordinates: ${data.lat.toFixed(5)}, ${data.lng.toFixed(5)}`);
      } else {
        showToast(data.error || 'Could not extract coordinates from that link.');
      }
    } catch {
      showToast('Could not resolve link right now.');
    }
  };

  const filteredOrders = orders.filter((o) =>
    orderFilter === 'all' ? true : o.status === orderFilter
  );

  return (
    <div className="min-h-screen bg-neutral-50 flex">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-60 bg-white border-r border-neutral-200 flex flex-col transition-transform lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 border-b border-neutral-100 flex items-center justify-between">
          <div>
            <p className="font-display text-sm font-bold text-neutral-900">Owner Console</p>
            <p className="text-[11px] text-neutral-500 truncate max-w-[160px]">{store.name}</p>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1 text-neutral-500"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map(({ key, label, Icon }) => {
            const active = section === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setSection(key);
                  setSidebarOpen(false);
                }}
                className={`w-full h-10 px-3 rounded-xl text-sm font-medium flex items-center gap-2.5 transition-colors ${
                  active
                    ? 'bg-orange-50 text-orange-700 font-semibold'
                    : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-neutral-100">
          <button
            type="button"
            onClick={onBackToStore}
            className="w-full h-10 px-3 rounded-xl border border-neutral-200 hover:bg-neutral-50 text-xs font-semibold text-neutral-700 flex items-center justify-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to storefront
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-neutral-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg hover:bg-neutral-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="font-display text-lg font-semibold text-neutral-900">
              {NAV_ITEMS.find((n) => n.key === section)?.label}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            {toast && (
              <span className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-lg">
                {toast}
              </span>
            )}
            <button
              type="button"
              disabled={seeding}
              onClick={async () => {
                setSeeding(true);
                try {
                  await seedInitialDatabase();
                  await onReloadAll();
                  showToast('Store catalog & settings synced to database.');
                } finally {
                  setSeeding(false);
                }
              }}
              className="h-9 px-3 rounded-lg border border-neutral-200 hover:bg-neutral-50 text-xs font-medium text-neutral-700 flex items-center gap-1.5 whitespace-nowrap"
            >
              <Database className="w-3.5 h-3.5" />
              {seeding ? 'Syncing…' : 'Seed defaults'}
            </button>
          </div>
        </header>

        <main className="p-4 sm:p-6 space-y-6 max-w-6xl w-full">
          {section === 'overview' && (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[
                  { label: "Today's orders", value: todayOrders.length },
                  { label: "Today's revenue", value: formatINR(todayRevenue) },
                  { label: 'Active / pending', value: pendingCount },
                  { label: 'Completed orders', value: completedOrders.length },
                  { label: 'Cancelled orders', value: cancelledOrders.length },
                  { label: 'Avg order value', value: formatINR(avgOrderValue) },
                  { label: 'Total customers', value: customers.length },
                  { label: 'Avg delivery ETA', value: `${avgEta} min` },
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    className="bg-white border border-neutral-200 rounded-2xl p-4"
                  >
                    <p className="text-xs text-neutral-500">{kpi.label}</p>
                    <p className="text-2xl font-bold text-neutral-900 mt-1 tabular-nums">
                      {kpi.value}
                    </p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 bg-white border border-neutral-200 rounded-2xl p-5">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="font-semibold text-neutral-900">Revenue trend</h2>
                    <div className="flex gap-1 bg-neutral-100 p-1 rounded-lg">
                      {(['daily', 'weekly', 'monthly'] as const).map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setReportRange(r)}
                          className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize ${
                            reportRange === r ? 'bg-white text-neutral-900 shadow-xs' : 'text-neutral-600'
                          }`}
                        >
                          {r}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="h-[260px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={dailyChartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
                        <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#6b7280' }} />
                        <YAxis tick={{ fontSize: 11, fill: '#6b7280' }} />
                        <Tooltip formatter={(val: unknown) => [formatINR(Number(val)), 'Revenue']} />
                        <Bar dataKey="revenue" fill="#d9480f" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="bg-white border border-neutral-200 rounded-2xl p-5">
                  <h2 className="font-semibold text-neutral-900 mb-3">Best-selling dishes</h2>
                  {bestSellers.length === 0 ? (
                    <p className="text-xs text-neutral-500">No sales recorded yet.</p>
                  ) : (
                    <ul className="divide-y divide-neutral-100 text-sm">
                      {bestSellers.map((bs) => (
                        <li key={bs.name} className="py-2.5 flex justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-medium text-neutral-900 truncate">{bs.name}</p>
                            <p className="text-xs text-neutral-500 tabular-nums">{bs.qty} sold</p>
                          </div>
                          <span className="font-semibold tabular-nums text-neutral-900 shrink-0">
                            {formatINR(bs.revenue)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </>
          )}

          {section === 'orders' && (
            <div className="space-y-4">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                {(['all', 'received', 'accepted', 'preparing', 'ready', 'out_for_delivery', 'delivered', 'cancelled'] as const).map(
                  (st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setOrderFilter(st)}
                      className={`px-3 h-9 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 capitalize ${
                        orderFilter === st
                          ? 'bg-neutral-900 text-white'
                          : 'bg-white border border-neutral-200 text-neutral-700'
                      }`}
                    >
                      {st.replace(/_/g, ' ')}
                    </button>
                  )
                )}
              </div>

              <div className="space-y-3">
                {filteredOrders.length === 0 ? (
                  <div className="bg-white border border-neutral-200 rounded-2xl p-10 text-center text-sm text-neutral-500">
                    No orders in this status.
                  </div>
                ) : (
                  filteredOrders.map((order) => (
                    <div
                      key={order.id}
                      className="bg-white border border-neutral-200 rounded-2xl p-5 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2 text-xs text-neutral-500">
                            <span className="font-mono font-bold text-neutral-900">
                              {order.orderNumber}
                            </span>
                            <span>·</span>
                            <span className="tabular-nums">{formatDateTime(order.createdAt)}</span>
                            <span>·</span>
                            <span className="tabular-nums">{order.distanceKm.toFixed(1)} km</span>
                          </div>
                          <p className="text-sm font-semibold text-neutral-900 mt-1">
                            {order.customerName} · {order.customerPhone}
                          </p>
                          <p className="text-xs text-neutral-500">{order.address}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-base font-bold text-neutral-900 tabular-nums">
                            {formatINR(order.totalAmount)}
                          </p>
                          <p className="text-xs text-neutral-500 capitalize">
                            {ORDER_STATUS_LABEL[order.status]} · {order.paymentMethod} ({order.paymentStatus.replace(/_/g, ' ')})
                          </p>
                        </div>
                      </div>

                      <div className="text-xs text-neutral-600 border-y border-neutral-100 py-2">
                        {order.items.map((it) => `${it.qty}× ${it.name}`).join(', ')}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {order.status === 'received' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await updateOrderStatus({
                                order,
                                nextStatus: 'accepted',
                                actorName,
                                actorRole: 'owner',
                                note: 'Order accepted by owner',
                              });
                              showToast(`Accepted ${order.orderNumber}`);
                            }}
                            className="h-9 px-3.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold"
                          >
                            Accept
                          </button>
                        )}
                        {order.status === 'accepted' && (
                          <button
                            type="button"
                            onClick={() =>
                              void updateOrderStatus({
                                order,
                                nextStatus: 'preparing',
                                actorName,
                                actorRole: 'owner',
                              })
                            }
                            className="h-9 px-3.5 rounded-lg bg-neutral-900 text-white text-xs font-semibold"
                          >
                            Start prep
                          </button>
                        )}
                        {order.status === 'preparing' && (
                          <button
                            type="button"
                            onClick={() =>
                              void updateOrderStatus({
                                order,
                                nextStatus: 'ready',
                                actorName,
                                actorRole: 'owner',
                              })
                            }
                            className="h-9 px-3.5 rounded-lg bg-neutral-900 text-white text-xs font-semibold"
                          >
                            Mark ready
                          </button>
                        )}
                        {order.status === 'ready' && (
                          <button
                            type="button"
                            onClick={() =>
                              void updateOrderStatus({
                                order,
                                nextStatus: 'out_for_delivery',
                                actorName,
                                actorRole: 'owner',
                              })
                            }
                            className="h-9 px-3.5 rounded-lg bg-neutral-900 text-white text-xs font-semibold"
                          >
                            Out for delivery
                          </button>
                        )}
                        {order.status === 'out_for_delivery' && (
                          <button
                            type="button"
                            onClick={() =>
                              void updateOrderStatus({
                                order,
                                nextStatus: 'delivered',
                                actorName,
                                actorRole: 'owner',
                                paymentStatus: 'paid',
                              })
                            }
                            className="h-9 px-3.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold"
                          >
                            Mark delivered
                          </button>
                        )}

                        {order.status !== 'cancelled' && order.status !== 'delivered' && (
                          <select
                            value={order.assignedDeliveryEmail || ''}
                            onChange={async (e) => {
                              const email = e.target.value;
                              const person = deliveryStaffList.find((s) => s.email === email);
                              if (!person) return;
                              await assignOrderDelivery({
                                order,
                                deliveryEmail: person.email,
                                deliveryName: person.name,
                                actorName,
                              });
                              showToast(`Assigned to ${person.name}`);
                            }}
                            className="h-9 px-2.5 text-xs border border-neutral-200 rounded-lg bg-white"
                          >
                            <option value="">Assign delivery staff</option>
                            {deliveryStaffList.map((s) => (
                              <option key={s.email} value={s.email}>
                                {s.name}
                              </option>
                            ))}
                          </select>
                        )}

                        <button
                          type="button"
                          onClick={() => setReceiptOrder(order)}
                          className="h-9 px-3 rounded-lg border border-neutral-200 text-xs font-medium text-neutral-700 flex items-center gap-1"
                        >
                          <Printer className="w-3.5 h-3.5" /> Receipt
                        </button>

                        {order.status === 'cancelled' && order.paymentStatus === 'refund_pending' && (
                          <button
                            type="button"
                            onClick={() =>
                              void updateOrderStatus({
                                order,
                                nextStatus: 'cancelled',
                                actorName,
                                actorRole: 'owner',
                                paymentStatus: 'refunded',
                                refundNote: 'Refund processed by owner',
                              })
                            }
                            className="h-9 px-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold"
                          >
                            Mark refunded
                          </button>
                        )}

                        {order.status !== 'cancelled' && order.status !== 'delivered' && (
                          <button
                            type="button"
                            onClick={() =>
                              void updateOrderStatus({
                                order,
                                nextStatus: 'cancelled',
                                actorName,
                                actorRole: 'owner',
                                cancelReason: 'Cancelled by business owner',
                                paymentStatus:
                                  order.paymentStatus === 'paid' ? 'refund_pending' : order.paymentStatus,
                              })
                            }
                            className="h-9 px-3 rounded-lg border border-red-200 text-red-700 text-xs font-medium ml-auto"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {section === 'menu' && (
            <div className="space-y-6">
              {/* Categories editor */}
              <div className="bg-white border border-neutral-200 rounded-2xl p-5 space-y-4">
                <h2 className="font-semibold text-neutral-900">Food categories</h2>
                <div className="flex flex-wrap gap-2">
                  {categories.map((cat) => (
                    <div
                      key={cat.id}
                      className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-neutral-200 bg-neutral-50 text-xs"
                    >
                      <span className="font-medium text-neutral-800">{cat.name}</span>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteCategoryById(cat.id, actorName);
                          await onReloadAll();
                          showToast(`Removed category ${cat.name}`);
                        }}
                        className="text-neutral-400 hover:text-red-600"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    placeholder="New category name"
                    className="h-10 px-3 text-sm border border-neutral-200 rounded-xl"
                  />
                  <input
                    type="text"
                    value={newCatDesc}
                    onChange={(e) => setNewCatDesc(e.target.value)}
                    placeholder="Short description"
                    className="flex-1 h-10 px-3 text-sm border border-neutral-200 rounded-xl"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      if (!newCatName.trim()) return;
                      const slug = sanitizeId(newCatName);
                      await saveCategory(
                        {
                          id: slug,
                          name: newCatName.trim(),
                          slug,
                          description: newCatDesc.trim(),
                          sortOrder: categories.length + 1,
                          isActive: true,
                        },
                        actorName
                      );
                      setNewCatName('');
                      setNewCatDesc('');
                      await onReloadAll();
                      showToast('Category added.');
                    }}
                    className="h-10 px-4 rounded-xl bg-neutral-900 text-white text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add category
                  </button>
                </div>
              </div>

              {/* Menu items list + create/edit */}
              <div className="bg-white border border-neutral-200 rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-semibold text-neutral-900">
                    Menu items ({menuItems.length})
                  </h2>
                  <button
                    type="button"
                    onClick={() =>
                      setEditingItem({
                        id: '',
                        name: '',
                        description: '',
                        categoryId: categories[0]?.id || 'snacks',
                        categoryName: categories[0]?.name || 'Snacks',
                        price: 100,
                        isVeg: true,
                        isAvailable: true,
                        prepTimeMins: 15,
                        unitLabel: '1 plate',
                        visualTheme: 'samosa',
                        isPopular: false,
                        isRecommended: false,
                        isTodaySpecial: false,
                        isBestSeller: false,
                        customizations: [],
                      })
                    }
                    className="h-9 px-3.5 rounded-lg bg-orange-600 text-white text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add dish
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead>
                      <tr className="border-b border-neutral-200 text-xs text-neutral-500">
                        <th className="py-2.5 pr-4 font-medium">Dish</th>
                        <th className="py-2.5 pr-4 font-medium">Category</th>
                        <th className="py-2.5 pr-4 font-medium text-right">Price</th>
                        <th className="py-2.5 pr-4 font-medium">Status</th>
                        <th className="py-2.5 font-medium text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100">
                      {menuItems.map((item) => (
                        <tr key={item.id} className="hover:bg-neutral-50/70">
                          <td className="py-3 pr-4">
                            <div className="flex items-center gap-2">
                              <VegMark isVeg={item.isVeg} />
                              <span className="font-medium text-neutral-900">{item.name}</span>
                            </div>
                          </td>
                          <td className="py-3 pr-4 text-xs text-neutral-600">{item.categoryName}</td>
                          <td className="py-3 pr-4 text-right tabular-nums">
                            <span className="font-semibold text-neutral-900">
                              {formatINR(item.discountedPrice || item.price)}
                            </span>
                            {item.discountedPrice && item.discountedPrice < item.price && (
                              <span className="text-xs text-neutral-400 line-through ml-1">
                                {formatINR(item.price)}
                              </span>
                            )}
                          </td>
                          <td className="py-3 pr-4">
                            <button
                              type="button"
                              onClick={async () => {
                                await saveMenuItem({ ...item, isAvailable: !item.isAvailable }, actorName);
                                await onReloadAll();
                              }}
                              className={`text-xs font-medium ${
                                item.isAvailable ? 'text-emerald-700' : 'text-red-600'
                              }`}
                            >
                              {item.isAvailable ? 'Available' : 'Unavailable'}
                            </button>
                          </td>
                          <td className="py-3 text-right space-x-2 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setEditingItem(item)}
                              className="text-xs font-medium text-orange-700 hover:underline"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await deleteMenuItemById(item.id, actorName);
                                await onReloadAll();
                                showToast(`Deleted ${item.name}`);
                              }}
                              className="text-xs text-neutral-400 hover:text-red-600"
                            >
                              <Trash2 className="w-3.5 h-3.5 inline" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {section === 'delivery' && (
            <div className="space-y-6">
              <div className="bg-white border border-neutral-200 rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-semibold text-neutral-900">
                    Live delivery radius &amp; active drops
                  </h2>
                  <span className="text-xs text-neutral-500 tabular-nums">
                    {orders.filter((o) => !['delivered', 'cancelled'].includes(o.status)).length} active orders
                  </span>
                </div>
                <DeliveryMap
                  store={storeDraft}
                  activeOrders={orders.filter((o) => !['delivered', 'cancelled'].includes(o.status))}
                  showSearch={false}
                  showRoute={false}
                  interactivePin={false}
                  heightClass="h-[360px]"
                />
              </div>

              <div className="bg-white border border-neutral-200 rounded-2xl p-5 space-y-4">
                <h2 className="font-semibold text-neutral-900">Store location &amp; delivery rules</h2>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="url"
                    value={mapLinkInput}
                    onChange={(e) => setMapLinkInput(e.target.value)}
                    placeholder="Google Maps link (https://maps.app.goo.gl/...)"
                    className="flex-1 h-10 px-3 text-sm border border-neutral-200 rounded-xl"
                  />
                  <button
                    type="button"
                    onClick={() => void handleResolveMapLink()}
                    className="h-10 px-4 rounded-xl bg-neutral-900 text-white text-xs font-semibold whitespace-nowrap"
                  >
                    Resolve coordinates
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-neutral-600 mb-1">Shop name</label>
                    <input
                      type="text"
                      value={storeDraft.name}
                      onChange={(e) => setStoreDraft({ ...storeDraft, name: e.target.value })}
                      className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-xl"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-neutral-600 mb-1">Shop address</label>
                    <input
                      type="text"
                      value={storeDraft.address}
                      onChange={(e) => setStoreDraft({ ...storeDraft, address: e.target.value })}
                      className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-neutral-600 mb-1">Latitude</label>
                    <input
                      type="number"
                      step="0.000001"
                      value={storeDraft.lat}
                      onChange={(e) => setStoreDraft({ ...storeDraft, lat: Number(e.target.value) })}
                      className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-xl tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-neutral-600 mb-1">Longitude</label>
                    <input
                      type="number"
                      step="0.000001"
                      value={storeDraft.lng}
                      onChange={(e) => setStoreDraft({ ...storeDraft, lng: Number(e.target.value) })}
                      className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-xl tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-neutral-600 mb-1">
                      Delivery radius (km)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={storeDraft.deliveryRadiusKm}
                      onChange={(e) =>
                        setStoreDraft({
                          ...storeDraft,
                          deliveryRadiusKm: Number(e.target.value),
                          maxDeliveryKm: Number(e.target.value),
                        })
                      }
                      className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-xl tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-neutral-600 mb-1">
                      Minimum order (₹)
                    </label>
                    <input
                      type="number"
                      value={storeDraft.minOrderAmount}
                      onChange={(e) =>
                        setStoreDraft({ ...storeDraft, minOrderAmount: Number(e.target.value) })
                      }
                      className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-xl tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-neutral-600 mb-1">
                      Free delivery above (₹)
                    </label>
                    <input
                      type="number"
                      value={storeDraft.freeDeliveryThreshold}
                      onChange={(e) =>
                        setStoreDraft({
                          ...storeDraft,
                          freeDeliveryThreshold: Number(e.target.value),
                        })
                      }
                      className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-xl tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-neutral-600 mb-1">
                      Base delivery fee (₹)
                    </label>
                    <input
                      type="number"
                      value={storeDraft.baseDeliveryCharge}
                      onChange={(e) =>
                        setStoreDraft({ ...storeDraft, baseDeliveryCharge: Number(e.target.value) })
                      }
                      className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-xl tabular-nums"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-sm text-neutral-800 pt-1">
                  <input
                    type="checkbox"
                    checked={storeDraft.isAcceptingOrders}
                    onChange={(e) =>
                      setStoreDraft({ ...storeDraft, isAcceptingOrders: e.target.checked })
                    }
                    className="accent-orange-600 w-4 h-4"
                  />
                  Currently accepting online delivery orders
                </label>

                <button
                  type="button"
                  onClick={async () => {
                    await saveStoreConfig(storeDraft, actorName);
                    await onReloadAll();
                    showToast('Delivery settings saved.');
                  }}
                  className="h-10 px-5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold"
                >
                  Save delivery settings
                </button>
              </div>
            </div>
          )}

          {section === 'coupons' && (
            <div className="space-y-6">
              <div className="bg-white border border-neutral-200 rounded-2xl p-5 space-y-4">
                <h2 className="font-semibold text-neutral-900">Create coupon</h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    placeholder="Code (e.g. DIWALI20)"
                    value={couponForm.code || ''}
                    onChange={(e) =>
                      setCouponForm({ ...couponForm, code: e.target.value.toUpperCase() })
                    }
                    className="h-10 px-3 text-sm border border-neutral-200 rounded-xl"
                  />
                  <select
                    value={couponForm.type}
                    onChange={(e) =>
                      setCouponForm({ ...couponForm, type: e.target.value as 'percent' | 'fixed' })
                    }
                    className="h-10 px-3 text-sm border border-neutral-200 rounded-xl bg-white"
                  >
                    <option value="percent">Percentage (%)</option>
                    <option value="fixed">Fixed amount (₹)</option>
                  </select>
                  <input
                    type="number"
                    placeholder="Discount value"
                    value={couponForm.value || 0}
                    onChange={(e) => setCouponForm({ ...couponForm, value: Number(e.target.value) })}
                    className="h-10 px-3 text-sm border border-neutral-200 rounded-xl tabular-nums"
                  />
                  <input
                    type="number"
                    placeholder="Min order ₹"
                    value={couponForm.minOrderAmount || 0}
                    onChange={(e) =>
                      setCouponForm({ ...couponForm, minOrderAmount: Number(e.target.value) })
                    }
                    className="h-10 px-3 text-sm border border-neutral-200 rounded-xl tabular-nums"
                  />
                  <input
                    type="date"
                    value={couponForm.expiresAt || ''}
                    onChange={(e) => setCouponForm({ ...couponForm, expiresAt: e.target.value })}
                    className="h-10 px-3 text-sm border border-neutral-200 rounded-xl"
                  />
                  <input
                    type="text"
                    placeholder="Description"
                    value={couponForm.description || ''}
                    onChange={(e) => setCouponForm({ ...couponForm, description: e.target.value })}
                    className="h-10 px-3 text-sm border border-neutral-200 rounded-xl"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs text-neutral-700">
                  <input
                    type="checkbox"
                    checked={Boolean(couponForm.firstOrderOnly)}
                    onChange={(e) =>
                      setCouponForm({ ...couponForm, firstOrderOnly: e.target.checked })
                    }
                    className="accent-orange-600"
                  />
                  First order only
                </label>
                <button
                  type="button"
                  onClick={async () => {
                    if (!couponForm.code) return;
                    await saveCoupon(
                      {
                        id: sanitizeId(`coupon-${couponForm.code}`),
                        code: couponForm.code,
                        description: couponForm.description || '',
                        type: couponForm.type || 'percent',
                        value: Number(couponForm.value || 10),
                        minOrderAmount: Number(couponForm.minOrderAmount || 0),
                        maxDiscount: Number(couponForm.maxDiscount || 150),
                        usageLimit: Number(couponForm.usageLimit || 200),
                        usedCount: 0,
                        firstOrderOnly: Boolean(couponForm.firstOrderOnly),
                        expiresAt: couponForm.expiresAt,
                        isActive: true,
                      },
                      actorName
                    );
                    await onReloadAll();
                    showToast(`Saved coupon ${couponForm.code}`);
                  }}
                  className="h-10 px-5 rounded-xl bg-orange-600 text-white text-xs font-semibold"
                >
                  Save coupon
                </button>
              </div>

              <div className="bg-white border border-neutral-200 rounded-2xl p-5 divide-y divide-neutral-100">
                {coupons.map((c) => (
                  <div key={c.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-mono text-sm font-bold text-neutral-900">
                        {c.code}{' '}
                        <span className="font-sans text-xs font-normal text-neutral-500">
                          · {c.type === 'percent' ? `${c.value}% off` : `${formatINR(c.value)} off`} · Min {formatINR(c.minOrderAmount)}
                        </span>
                      </p>
                      <p className="text-xs text-neutral-500">{c.description}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={async () => {
                          await saveCoupon({ ...c, isActive: !c.isActive }, actorName);
                          await onReloadAll();
                        }}
                        className={`text-xs font-semibold ${c.isActive ? 'text-emerald-700' : 'text-neutral-400'}`}
                      >
                        {c.isActive ? 'Active' : 'Paused'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteCouponById(c.id, actorName);
                          await onReloadAll();
                        }}
                        className="text-neutral-400 hover:text-red-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {section === 'customers' && (
            <div className="space-y-6">
              <div className="bg-white border border-neutral-200 rounded-2xl p-5 overflow-x-auto">
                <h2 className="font-semibold text-neutral-900 mb-3">
                  Customers ({customers.length})
                </h2>
                <table className="w-full text-sm text-left">
                  <thead>
                    <tr className="border-b border-neutral-200 text-xs text-neutral-500">
                      <th className="py-2 pr-4 font-medium">Customer</th>
                      <th className="py-2 pr-4 font-medium">Phone</th>
                      <th className="py-2 pr-4 font-medium text-right">Orders</th>
                      <th className="py-2 font-medium text-right">Total Spent</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {customers.map((c) => {
                      const cOrders = orders.filter((o) => o.customerUid === c.uid && o.status !== 'cancelled');
                      const spent = cOrders.reduce((s, o) => s + o.totalAmount, 0);
                      return (
                        <tr key={c.uid}>
                          <td className="py-2.5 pr-4">
                            <p className="font-medium text-neutral-900">{c.name}</p>
                            <p className="text-xs text-neutral-500">{c.email}</p>
                          </td>
                          <td className="py-2.5 pr-4 text-xs tabular-nums text-neutral-600">
                            {c.phone || '—'}
                          </td>
                          <td className="py-2.5 pr-4 text-right tabular-nums">{cOrders.length}</td>
                          <td className="py-2.5 text-right font-semibold tabular-nums">
                            {formatINR(spent)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="bg-white border border-neutral-200 rounded-2xl p-5 space-y-3">
                <h2 className="font-semibold text-neutral-900">
                  Customer complaints ({complaints.length})
                </h2>
                {complaints.length === 0 ? (
                  <p className="text-xs text-neutral-500">No complaints submitted.</p>
                ) : (
                  complaints.map((cmp) => (
                    <div key={cmp.id} className="border border-neutral-200 rounded-xl p-4 space-y-2">
                      <div className="flex justify-between text-sm">
                        <span className="font-semibold text-neutral-900">{cmp.subject}</span>
                        <span className="text-xs capitalize text-neutral-500">{cmp.status}</span>
                      </div>
                      <p className="text-xs text-neutral-600">
                        {cmp.orderNumber} · {cmp.customerName} ({cmp.customerPhone})
                      </p>
                      <p className="text-xs text-neutral-700">{cmp.message}</p>
                      {cmp.status === 'open' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await resolveComplaint(cmp.id, 'Issue acknowledged and resolved by owner.', actorName);
                            await onReloadAll();
                            showToast('Complaint marked resolved.');
                          }}
                          className="h-8 px-3 rounded-lg bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" /> Mark resolved
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {section === 'staff' && (
            <div className="space-y-6">
              <div className="bg-white border border-neutral-200 rounded-2xl p-5 space-y-4">
                <h2 className="font-semibold text-neutral-900">Add or update staff member</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <input
                    type="text"
                    placeholder="Full name"
                    value={staffForm.name || ''}
                    onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })}
                    className="h-10 px-3 text-sm border border-neutral-200 rounded-xl"
                  />
                  <input
                    type="email"
                    placeholder="Google sign-in email"
                    value={staffForm.email || ''}
                    onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })}
                    className="h-10 px-3 text-sm border border-neutral-200 rounded-xl"
                  />
                  <input
                    type="tel"
                    placeholder="Mobile number"
                    value={staffForm.phone || ''}
                    onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })}
                    className="h-10 px-3 text-sm border border-neutral-200 rounded-xl"
                  />
                  <select
                    value={staffForm.role}
                    onChange={(e) =>
                      setStaffForm({
                        ...staffForm,
                        role: e.target.value as StaffMember['role'],
                      })
                    }
                    className="h-10 px-3 text-sm border border-neutral-200 rounded-xl bg-white"
                  >
                    <option value="delivery">Delivery staff</option>
                    <option value="kitchen">Kitchen staff</option>
                    <option value="owner">Owner / Admin</option>
                  </select>
                  <input
                    type="text"
                    placeholder="Vehicle info (optional)"
                    value={staffForm.vehicleInfo || ''}
                    onChange={(e) => setStaffForm({ ...staffForm, vehicleInfo: e.target.value })}
                    className="h-10 px-3 text-sm border border-neutral-200 rounded-xl"
                  />
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    if (!staffForm.email || !staffForm.name) return;
                    await saveStaffMember(
                      {
                        id: staffForm.email.toLowerCase().trim(),
                        name: staffForm.name.trim(),
                        email: staffForm.email.toLowerCase().trim(),
                        phone: staffForm.phone || '',
                        role: staffForm.role || 'delivery',
                        vehicleInfo: staffForm.vehicleInfo || '',
                        isActive: true,
                      },
                      actorName
                    );
                    setStaffForm({ name: '', email: '', phone: '', role: 'delivery', vehicleInfo: '', isActive: true });
                    await onReloadAll();
                    showToast('Staff access saved.');
                  }}
                  className="h-10 px-5 rounded-xl bg-orange-600 text-white text-xs font-semibold"
                >
                  Save staff member
                </button>
              </div>

              <div className="bg-white border border-neutral-200 rounded-2xl p-5 divide-y divide-neutral-100">
                {staff.map((m) => (
                  <div key={m.email} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-medium text-neutral-900 text-sm">
                        {m.name} · <span className="capitalize text-orange-700">{m.role}</span>
                      </p>
                      <p className="text-xs text-neutral-500">
                        {m.email} · {m.phone} {m.vehicleInfo ? `· ${m.vehicleInfo}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await saveStaffMember({ ...m, isActive: !m.isActive }, actorName);
                        await onReloadAll();
                      }}
                      className={`text-xs font-semibold ${m.isActive ? 'text-emerald-700' : 'text-red-600'}`}
                    >
                      {m.isActive ? 'Active' : 'Disabled'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {section === 'reports' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex gap-1 bg-white border border-neutral-200 p-1 rounded-xl">
                  {(['daily', 'weekly', 'monthly'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setReportRange(r)}
                      className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg capitalize ${
                        reportRange === r ? 'bg-neutral-900 text-white' : 'text-neutral-600'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={exportExcelReport}
                    className="h-9 px-3.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" /> Export Excel
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="h-9 px-3.5 rounded-lg border border-neutral-300 bg-white text-neutral-800 text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Printer className="w-3.5 h-3.5" /> Print / PDF
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="bg-white border border-neutral-200 rounded-2xl p-4">
                  <p className="text-xs text-neutral-500">Gross revenue</p>
                  <p className="text-xl font-bold tabular-nums mt-1">{formatINR(reportStats.grossRevenue)}</p>
                </div>
                <div className="bg-white border border-neutral-200 rounded-2xl p-4">
                  <p className="text-xs text-neutral-500">Delivery charges</p>
                  <p className="text-xl font-bold tabular-nums mt-1">{formatINR(reportStats.deliveryFees)}</p>
                </div>
                <div className="bg-white border border-neutral-200 rounded-2xl p-4">
                  <p className="text-xs text-neutral-500">Discounts given</p>
                  <p className="text-xl font-bold tabular-nums mt-1">{formatINR(reportStats.discounts)}</p>
                </div>
                <div className="bg-white border border-neutral-200 rounded-2xl p-4">
                  <p className="text-xs text-neutral-500">Refunds</p>
                  <p className="text-xl font-bold tabular-nums mt-1">{formatINR(reportStats.refunds)}</p>
                </div>
              </div>

              <div className="bg-white border border-neutral-200 rounded-2xl p-5">
                <h2 className="font-semibold text-neutral-900 mb-3">Payment mode breakdown</h2>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
                  {Object.entries(reportStats.byPayment).map(([mode, amt]) => (
                    <div key={mode} className="p-3 rounded-xl bg-neutral-50 border border-neutral-100">
                      <p className="text-xs text-neutral-500">{mode}</p>
                      <p className="text-base font-bold tabular-nums text-neutral-900 mt-0.5">
                        {formatINR(amt)}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white border border-neutral-200 rounded-2xl p-5">
                <h2 className="font-semibold text-neutral-900 mb-3">Audit log</h2>
                <div className="divide-y divide-neutral-100 max-h-80 overflow-y-auto text-xs">
                  {auditLogs.length === 0 ? (
                    <p className="text-neutral-500 py-4">No audit entries yet.</p>
                  ) : (
                    auditLogs.map((log) => (
                      <div key={log.id} className="py-2.5 flex justify-between gap-4">
                        <div>
                          <p className="font-medium text-neutral-900">
                            {log.action.replace(/_/g, ' ')} · {log.entityId}
                          </p>
                          <p className="text-neutral-500 mt-0.5">{log.details}</p>
                        </div>
                        <div className="text-right shrink-0 text-neutral-500">
                          <p>{log.actorName} ({log.actorRole})</p>
                          <p className="tabular-nums">{formatShortDate(log.createdAt)}</p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Add/Edit Dish Modal */}
      {editingItem && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="font-display text-lg font-semibold text-neutral-900">
                {editingItem.id ? 'Edit dish' : 'Add new dish'}
              </h3>
              <button type="button" onClick={() => setEditingItem(null)}>
                <X className="w-5 h-5 text-neutral-500" />
              </button>
            </div>
            <div className="space-y-3">
              <input
                type="text"
                placeholder="Dish name"
                value={editingItem.name}
                onChange={(e) => setEditingItem({ ...editingItem, name: e.target.value })}
                className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-xl"
              />
              <textarea
                rows={2}
                placeholder="Description"
                value={editingItem.description}
                onChange={(e) => setEditingItem({ ...editingItem, description: e.target.value })}
                className="w-full p-3 text-sm border border-neutral-200 rounded-xl"
              />
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={editingItem.categoryId}
                  onChange={(e) => {
                    const cat = categories.find((c) => c.id === e.target.value);
                    setEditingItem({
                      ...editingItem,
                      categoryId: e.target.value,
                      categoryName: cat?.name || e.target.value,
                    });
                  }}
                  className="h-10 px-3 text-sm border border-neutral-200 rounded-xl bg-white"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  placeholder="Unit (e.g. 500 g box)"
                  value={editingItem.unitLabel}
                  onChange={(e) => setEditingItem({ ...editingItem, unitLabel: e.target.value })}
                  className="h-10 px-3 text-sm border border-neutral-200 rounded-xl"
                />
                <input
                  type="number"
                  placeholder="Price ₹"
                  value={editingItem.price}
                  onChange={(e) => setEditingItem({ ...editingItem, price: Number(e.target.value) })}
                  className="h-10 px-3 text-sm border border-neutral-200 rounded-xl tabular-nums"
                />
                <input
                  type="number"
                  placeholder="Offer price ₹ (optional)"
                  value={editingItem.discountedPrice || ''}
                  onChange={(e) =>
                    setEditingItem({
                      ...editingItem,
                      discountedPrice: e.target.value ? Number(e.target.value) : undefined,
                    })
                  }
                  className="h-10 px-3 text-sm border border-neutral-200 rounded-xl tabular-nums"
                />
                <input
                  type="number"
                  placeholder="Prep mins"
                  value={editingItem.prepTimeMins}
                  onChange={(e) =>
                    setEditingItem({ ...editingItem, prepTimeMins: Number(e.target.value) })
                  }
                  className="h-10 px-3 text-sm border border-neutral-200 rounded-xl tabular-nums"
                />
                <input
                  type="url"
                  placeholder="Image URL (optional)"
                  value={editingItem.imageUrl || ''}
                  onChange={(e) => setEditingItem({ ...editingItem, imageUrl: e.target.value })}
                  className="h-10 px-3 text-sm border border-neutral-200 rounded-xl"
                />
              </div>
              <div className="flex flex-wrap gap-4 text-xs pt-1">
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={editingItem.isVeg}
                    onChange={(e) => setEditingItem({ ...editingItem, isVeg: e.target.checked })}
                    className="accent-emerald-700"
                  />{' '}
                  Vegetarian
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={editingItem.isTodaySpecial}
                    onChange={(e) =>
                      setEditingItem({ ...editingItem, isTodaySpecial: e.target.checked })
                    }
                    className="accent-orange-600"
                  />{" "}
                  Today&apos;s special
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={editingItem.isBestSeller}
                    onChange={(e) =>
                      setEditingItem({ ...editingItem, isBestSeller: e.target.checked })
                    }
                    className="accent-orange-600"
                  />{' '}
                  Best seller
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={editingItem.isAvailable}
                    onChange={(e) =>
                      setEditingItem({ ...editingItem, isAvailable: e.target.checked })
                    }
                    className="accent-orange-600"
                  />{' '}
                  Available
                </label>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="h-10 px-4 rounded-xl border border-neutral-200 text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!editingItem.name.trim()) return;
                  await saveMenuItem(editingItem, actorName);
                  setEditingItem(null);
                  await onReloadAll();
                  showToast('Menu item saved.');
                }}
                className="h-10 px-5 rounded-xl bg-orange-600 text-white text-sm font-semibold"
              >
                Save dish
              </button>
            </div>
          </div>
        </div>
      )}

      {receiptOrder && (
        <OrderReceiptModal
          order={receiptOrder}
          store={store}
          onClose={() => setReceiptOrder(null)}
        />
      )}
    </div>
  );
}
