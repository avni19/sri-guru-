import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  MapPin,
  Navigation,
  Phone,
  Truck,
} from 'lucide-react';
import type { Order, UserProfile } from '../types';
import { formatDateTime, formatINR } from '../lib/geo';
import { updateOrderStatus } from '../lib/storeService';

export function DeliveryPortal({
  orders,
  userProfile,
  onBackToStore,
}: {
  orders: Order[];
  userProfile: UserProfile | null;
  onBackToStore: () => void;
}) {
  const [tab, setTab] = useState<'active' | 'history'>('active');
  const [busyId, setBusyId] = useState<string | null>(null);

  const activeOrders = useMemo(
    () => orders.filter((o) => ['ready', 'out_for_delivery', 'accepted', 'preparing'].includes(o.status)),
    [orders]
  );

  const historyOrders = useMemo(
    () => orders.filter((o) => ['delivered', 'cancelled'].includes(o.status)),
    [orders]
  );

  const shown = tab === 'active' ? activeOrders : historyOrders;

  const handleAction = async (order: Order, nextStatus: 'out_for_delivery' | 'delivered') => {
    setBusyId(order.id);
    try {
      await updateOrderStatus({
        order,
        nextStatus,
        actorName: userProfile?.name || 'Delivery Partner',
        actorRole: 'delivery',
        paymentStatus:
          nextStatus === 'delivered' && order.paymentMethod === 'COD'
            ? 'paid'
            : undefined,
        note:
          nextStatus === 'out_for_delivery'
            ? 'Picked up from kitchen and out for delivery'
            : order.paymentMethod === 'COD'
            ? 'Delivered and cash collected'
            : 'Delivered to customer',
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="min-h-screen bg-neutral-50">
      <header className="bg-white border-b border-neutral-200 px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackToStore}
            className="h-9 px-3 rounded-lg border border-neutral-200 hover:bg-neutral-50 text-xs font-medium text-neutral-700 flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Store
          </button>
          <h1 className="font-display text-lg font-bold text-neutral-900">Delivery App</h1>
        </div>
        <span className="text-xs text-neutral-500 whitespace-nowrap">
          {activeOrders.length} active
        </span>
      </header>

      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-6 space-y-5">
        <div className="flex items-center gap-1 p-1 bg-white border border-neutral-200 rounded-xl w-fit">
          <button
            type="button"
            onClick={() => setTab('active')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-lg ${
              tab === 'active' ? 'bg-neutral-900 text-white' : 'text-neutral-600'
            }`}
          >
            Assigned ({activeOrders.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-lg ${
              tab === 'history' ? 'bg-neutral-900 text-white' : 'text-neutral-600'
            }`}
          >
            History ({historyOrders.length})
          </button>
        </div>

        {shown.length === 0 ? (
          <div className="bg-white border border-neutral-200 rounded-2xl p-12 text-center">
            <Truck className="w-9 h-9 text-neutral-300 mx-auto mb-3" />
            <p className="font-semibold text-neutral-800">
              {tab === 'active' ? 'No active deliveries assigned' : 'No completed deliveries yet'}
            </p>
            <p className="text-xs text-neutral-500 mt-1">
              You only see orders specifically assigned to your staff email.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {shown.map((order) => (
              <article
                key={order.id}
                className="bg-white border border-neutral-200 rounded-2xl p-5 space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-mono text-sm font-bold text-neutral-900">
                      {order.orderNumber}
                    </p>
                    <p className="text-xs text-neutral-500 mt-0.5 tabular-nums">
                      {formatDateTime(order.createdAt)} · {order.distanceKm.toFixed(1)} km
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold text-neutral-900 tabular-nums">
                      {order.paymentMethod === 'COD' && order.paymentStatus !== 'paid'
                        ? `Collect ${formatINR(order.totalAmount)}`
                        : 'Prepaid'}
                    </p>
                    <p className="text-xs text-neutral-500 capitalize">
                      {order.status.replace(/_/g, ' ')}
                    </p>
                  </div>
                </div>

                <div className="space-y-2 text-sm border-t border-neutral-100 pt-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-semibold text-neutral-900">{order.customerName}</span>
                    <a
                      href={`tel:${order.customerPhone}`}
                      className="h-9 px-3 rounded-lg bg-neutral-100 hover:bg-neutral-200 text-neutral-800 text-xs font-semibold flex items-center gap-1.5"
                    >
                      <Phone className="w-3.5 h-3.5" /> Call
                    </a>
                  </div>
                  <div className="flex items-start gap-2 text-xs text-neutral-700">
                    <MapPin className="w-4 h-4 text-orange-600 shrink-0 mt-0.5" />
                    <div>
                      <p>{order.address}</p>
                      {order.landmark && <p className="text-neutral-500 mt-0.5">Landmark: {order.landmark}</p>}
                    </div>
                  </div>
                  {order.instructions && (
                    <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                      Instructions: {order.instructions}
                    </p>
                  )}
                </div>

                {tab === 'active' && (
                  <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                    <a
                      href={`https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=24.924465,84.985776;${order.deliveryLat},${order.deliveryLng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-11 px-4 rounded-xl border border-neutral-300 hover:bg-neutral-50 text-sm font-semibold text-neutral-900 flex items-center justify-center gap-2"
                    >
                      <Navigation className="w-4 h-4 text-orange-600" /> Navigate
                    </a>
                    {order.status === 'ready' && (
                      <button
                        type="button"
                        disabled={busyId === order.id}
                        onClick={() => void handleAction(order, 'out_for_delivery')}
                        className="flex-1 h-11 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold flex items-center justify-center gap-2"
                      >
                        <Truck className="w-4 h-4" />
                        {busyId === order.id ? 'Updating…' : 'Mark picked up'}
                      </button>
                    )}
                    {order.status === 'out_for_delivery' && (
                      <button
                        type="button"
                        disabled={busyId === order.id}
                        onClick={() => void handleAction(order, 'delivered')}
                        className="flex-1 h-11 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold flex items-center justify-center gap-2"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        {busyId === order.id ? 'Updating…' : 'Mark delivered'}
                      </button>
                    )}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
