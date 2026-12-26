import { useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle2, Clock, Flame, PackageCheck } from 'lucide-react';
import type { Order, UserProfile } from '../types';
import { formatDateTime } from '../lib/geo';
import { updateOrderStatus } from '../lib/storeService';
import { VegMark } from './DishVisual';

export function KitchenPortal({
  orders,
  userProfile,
  onBackToStore,
}: {
  orders: Order[];
  userProfile: UserProfile | null;
  onBackToStore: () => void;
}) {
  const [filter, setFilter] = useState<'all' | 'accepted' | 'preparing' | 'ready'>('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  const kitchenQueue = useMemo(() => {
    return orders.filter((o) => {
      if (!['accepted', 'preparing', 'ready'].includes(o.status)) return false;
      if (filter !== 'all' && o.status !== filter) return false;
      return true;
    });
  }, [orders, filter]);

  const counts = useMemo(
    () => ({
      accepted: orders.filter((o) => o.status === 'accepted').length,
      preparing: orders.filter((o) => o.status === 'preparing').length,
      ready: orders.filter((o) => o.status === 'ready').length,
    }),
    [orders]
  );

  const handleAdvance = async (order: Order, nextStatus: 'preparing' | 'ready') => {
    setBusyId(order.id);
    try {
      await updateOrderStatus({
        order,
        nextStatus,
        actorName: userProfile?.name || 'Kitchen Staff',
        actorRole: 'kitchen',
        note:
          nextStatus === 'preparing'
            ? 'Kitchen started preparing this order'
            : 'Order packed and ready for dispatch',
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
          <h1 className="font-display text-lg font-bold text-neutral-900">Kitchen Display</h1>
        </div>
        <span className="text-xs text-neutral-500 whitespace-nowrap">
          {counts.accepted} waiting · {counts.preparing} cooking · {counts.ready} ready
        </span>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-5">
        <div className="flex items-center gap-1 p-1 bg-white border border-neutral-200 rounded-xl w-fit">
          {(
            [
              ['all', `All (${counts.accepted + counts.preparing + counts.ready})`],
              ['accepted', `Accepted (${counts.accepted})`],
              ['preparing', `Preparing (${counts.preparing})`],
              ['ready', `Ready (${counts.ready})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap transition-colors ${
                filter === key
                  ? 'bg-neutral-900 text-white'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {kitchenQueue.length === 0 ? (
          <div className="bg-white border border-neutral-200 rounded-2xl p-12 text-center">
            <CheckCircle2 className="w-9 h-9 text-neutral-300 mx-auto mb-3" />
            <p className="font-semibold text-neutral-800">Kitchen queue is clear</p>
            <p className="text-xs text-neutral-500 mt-1">
              Accepted orders assigned by the owner will appear here automatically.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {kitchenQueue.map((order) => (
              <article
                key={order.id}
                className="bg-white border border-neutral-200 rounded-2xl p-5 flex flex-col justify-between space-y-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-sm font-bold text-neutral-900">
                        {order.orderNumber}
                      </p>
                      <p className="text-xs text-neutral-500 flex items-center gap-1 mt-0.5 tabular-nums">
                        <Clock className="w-3 h-3" /> {formatDateTime(order.createdAt)}
                      </p>
                    </div>
                    <span
                      className={`text-xs font-semibold capitalize ${
                        order.status === 'ready'
                          ? 'text-emerald-700'
                          : order.status === 'preparing'
                          ? 'text-orange-700'
                          : 'text-neutral-700'
                      }`}
                    >
                      {order.status.replace(/_/g, ' ')}
                    </span>
                  </div>

                  <ul className="divide-y divide-neutral-100 text-sm">
                    {order.items.map((item, idx) => (
                      <li key={`${item.itemId}-${idx}`} className="py-2 flex items-start gap-2">
                        <span className="font-mono font-bold text-orange-700 w-7 shrink-0">
                          {item.qty}×
                        </span>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5">
                            <VegMark isVeg={item.isVeg} />
                            <span className="font-medium text-neutral-900">{item.name}</span>
                          </div>
                          {item.selectedOptions?.length > 0 && (
                            <p className="text-xs text-neutral-500 mt-0.5">
                              {item.selectedOptions.join(', ')}
                            </p>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>

                  {order.instructions && (
                    <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-xs text-amber-900">
                      Note: {order.instructions}
                    </div>
                  )}
                </div>

                <div>
                  {order.status === 'accepted' && (
                    <button
                      type="button"
                      disabled={busyId === order.id}
                      onClick={() => void handleAdvance(order, 'preparing')}
                      className="w-full h-11 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                    >
                      <Flame className="w-4 h-4" />
                      {busyId === order.id ? 'Updating…' : 'Start preparing'}
                    </button>
                  )}
                  {order.status === 'preparing' && (
                    <button
                      type="button"
                      disabled={busyId === order.id}
                      onClick={() => void handleAdvance(order, 'ready')}
                      className="w-full h-11 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                    >
                      <PackageCheck className="w-4 h-4" />
                      {busyId === order.id ? 'Updating…' : 'Mark ready for dispatch'}
                    </button>
                  )}
                  {order.status === 'ready' && (
                    <div className="h-11 rounded-xl bg-neutral-100 text-neutral-600 text-xs font-medium flex items-center justify-center">
                      Waiting for delivery pickup
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
