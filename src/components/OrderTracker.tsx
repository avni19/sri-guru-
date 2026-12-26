import { Check, Clock, MapPin, PackageCheck, Printer, Truck, UtensilsCrossed, XCircle } from 'lucide-react';
import type { Order, OrderStatus, StoreConfig } from '../types';
import { formatDateTime, formatINR } from '../lib/geo';

const STEPS: { key: OrderStatus; label: string; Icon: typeof Check }[] = [
  { key: 'received', label: 'Received', Icon: Clock },
  { key: 'accepted', label: 'Accepted', Icon: Check },
  { key: 'preparing', label: 'Preparing', Icon: UtensilsCrossed },
  { key: 'ready', label: 'Ready', Icon: PackageCheck },
  { key: 'out_for_delivery', label: 'On the way', Icon: Truck },
  { key: 'delivered', label: 'Delivered', Icon: Check },
];

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  received: 'Order received',
  accepted: 'Order accepted',
  preparing: 'Preparing food',
  ready: 'Ready for dispatch',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

export function OrderTimeline({ status }: { status: OrderStatus }) {
  if (status === 'cancelled') {
    return (
      <div className="flex items-center gap-2.5 text-sm text-red-700 bg-red-50 border border-red-100 rounded-xl px-4 py-3">
        <XCircle className="w-4 h-4 shrink-0" />
        <span className="font-medium">Order cancelled</span>
      </div>
    );
  }

  const activeIdx = Math.max(0, STEPS.findIndex((s) => s.key === status));

  return (
    <div className="overflow-x-auto no-scrollbar py-2">
      <div className="flex items-center justify-between min-w-[460px] gap-1">
        {STEPS.map((step, idx) => {
          const done = idx <= activeIdx;
          const isCurrent = idx === activeIdx;
          const Icon = step.Icon;
          return (
            <div key={step.key} className="flex-1 flex flex-col items-center relative">
              {idx > 0 && (
                <div
                  className={`absolute top-4 right-1/2 w-full h-[2px] -z-0 ${
                    idx <= activeIdx ? 'bg-orange-600' : 'bg-neutral-200'
                  }`}
                />
              )}
              <div
                className={`relative z-10 w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
                  done
                    ? isCurrent
                      ? 'bg-orange-600 text-white ring-4 ring-orange-100'
                      : 'bg-orange-600 text-white'
                    : 'bg-neutral-100 text-neutral-400 border border-neutral-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
              </div>
              <span
                className={`mt-2 text-[11px] font-medium whitespace-nowrap ${
                  done ? 'text-neutral-900' : 'text-neutral-400'
                }`}
              >
                {step.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function OrderReceiptModal({
  order,
  store,
  onClose,
}: {
  order: Order;
  store: StoreConfig;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full max-h-[90vh] overflow-y-auto shadow-2xl">
        <div id="printable-receipt" className="p-6">
          <div className="text-center pb-4 border-b border-dashed border-neutral-300">
            <h3 className="font-display text-lg font-bold text-neutral-900">{store.name}</h3>
            <p className="text-xs text-neutral-600 mt-0.5">{store.address}</p>
            <p className="text-xs text-neutral-500 mt-0.5">{store.phone}</p>
          </div>

          <div className="py-3 border-b border-dashed border-neutral-300 text-xs space-y-1">
            <div className="flex justify-between">
              <span className="text-neutral-500">Order ID</span>
              <span className="font-mono font-semibold text-neutral-900">{order.orderNumber}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-neutral-500">Date</span>
              <span className="tabular-nums text-neutral-800">{formatDateTime(order.createdAt)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-neutral-500">Customer</span>
              <span className="text-neutral-800">{order.customerName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-neutral-500">Phone</span>
              <span className="tabular-nums text-neutral-800">{order.customerPhone}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-neutral-500 shrink-0">Address</span>
              <span className="text-right text-neutral-800">{order.address}</span>
            </div>
          </div>

          <div className="py-3 border-b border-dashed border-neutral-300">
            <div className="space-y-2 text-xs">
              {order.items.map((item, idx) => (
                <div key={`${item.itemId}-${idx}`} className="flex justify-between gap-3">
                  <div>
                    <p className="font-medium text-neutral-900">
                      {item.qty} × {item.name}
                    </p>
                    {item.selectedOptions?.length > 0 && (
                      <p className="text-[11px] text-neutral-500">{item.selectedOptions.join(', ')}</p>
                    )}
                  </div>
                  <span className="tabular-nums font-medium text-neutral-900">
                    {formatINR(item.price * item.qty)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="py-3 text-xs space-y-1.5 border-b border-dashed border-neutral-300">
            <div className="flex justify-between text-neutral-600">
              <span>Subtotal</span>
              <span className="tabular-nums">{formatINR(order.subtotal)}</span>
            </div>
            {order.discountAmount > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Discount ({order.couponCode})</span>
                <span className="tabular-nums">-{formatINR(order.discountAmount)}</span>
              </div>
            )}
            <div className="flex justify-between text-neutral-600">
              <span>Delivery ({order.distanceKm.toFixed(1)} km)</span>
              <span className="tabular-nums">
                {order.deliveryCharge === 0 ? 'Free' : formatINR(order.deliveryCharge)}
              </span>
            </div>
            <div className="flex justify-between text-neutral-600">
              <span>GST ({store.taxPercent}%)</span>
              <span className="tabular-nums">{formatINR(order.taxAmount)}</span>
            </div>
            <div className="flex justify-between text-sm font-bold text-neutral-900 pt-1.5 border-t border-neutral-200">
              <span>Total payable</span>
              <span className="tabular-nums">{formatINR(order.totalAmount)}</span>
            </div>
          </div>

          <div className="pt-3 text-xs text-neutral-600 flex justify-between">
            <span>Payment: {order.paymentMethod}</span>
            <span className="capitalize font-medium text-neutral-900">
              {order.paymentStatus.replace(/_/g, ' ')}
            </span>
          </div>
          <p className="text-[11px] text-center text-neutral-500 mt-4 flex items-center justify-center gap-1">
            <MapPin className="w-3 h-3" /> Thank you for ordering from {store.name}
          </p>
        </div>

        <div className="px-6 pb-5 flex items-center gap-3 print:hidden">
          <button
            type="button"
            onClick={() => window.print()}
            className="flex-1 h-11 bg-neutral-900 hover:bg-neutral-800 text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors"
          >
            <Printer className="w-4 h-4" /> Print receipt
          </button>
          <button
            type="button"
            onClick={onClose}
            className="h-11 px-5 border border-neutral-200 hover:bg-neutral-50 text-sm font-medium rounded-xl text-neutral-700 transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
