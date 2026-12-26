export type UserRole = 'customer' | 'owner' | 'kitchen' | 'delivery';

export type OrderStatus =
  | 'received'
  | 'accepted'
  | 'preparing'
  | 'ready'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled';

export type PaymentMethod = 'UPI' | 'COD' | 'ONLINE' | 'CARD';

export type PaymentStatus =
  | 'pending'
  | 'paid'
  | 'failed'
  | 'refund_pending'
  | 'refunded';

export interface DeliveryZone {
  id: string;
  label: string;
  minKm: number;
  maxKm: number;
  charge: number;
}

export interface PromoBanner {
  id: string;
  title: string;
  subtitle: string;
  couponCode?: string;
  ctaLabel: string;
  targetCategory?: string;
}

export interface StoreConfig {
  name: string;
  tagline: string;
  address: string;
  phone: string;
  mapsLink: string;
  lat: number;
  lng: number;
  deliveryRadiusKm: number;
  maxDeliveryKm: number;
  minOrderAmount: number;
  freeDeliveryThreshold: number;
  baseDeliveryCharge: number;
  perKmCharge: number;
  taxPercent: number;
  isAcceptingOrders: boolean;
  openTime: string;
  closeTime: string;
  avgPrepMins: number;
  paymentMethods: PaymentMethod[];
  zones: DeliveryZone[];
  banners: PromoBanner[];
  updatedAt?: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  sortOrder: number;
  isActive: boolean;
  updatedAt?: string;
}

export interface CustomizationOption {
  id: string;
  name: string;
  price: number;
}

export interface MenuItem {
  id: string;
  name: string;
  description: string;
  categoryId: string;
  categoryName: string;
  price: number;
  discountedPrice?: number;
  isVeg: boolean;
  isAvailable: boolean;
  prepTimeMins: number;
  unitLabel: string;
  imageUrl?: string;
  visualTheme: 'mithai' | 'samosa' | 'curry' | 'breakfast' | 'beverage' | 'combo' | 'fastfood' | 'dessert';
  isPopular: boolean;
  isRecommended: boolean;
  isTodaySpecial: boolean;
  isBestSeller: boolean;
  customizations: CustomizationOption[];
  updatedAt?: string;
}

export interface CartItem {
  key: string;
  itemId: string;
  name: string;
  unitPrice: number;
  basePrice: number;
  qty: number;
  isVeg: boolean;
  imageUrl?: string;
  visualTheme: MenuItem['visualTheme'];
  prepTimeMins: number;
  selectedOptions: CustomizationOption[];
}

export interface Coupon {
  id: string;
  code: string;
  description: string;
  type: 'percent' | 'fixed';
  value: number;
  minOrderAmount: number;
  maxDiscount?: number;
  usageLimit?: number;
  usedCount: number;
  firstOrderOnly: boolean;
  expiresAt?: string;
  isActive: boolean;
  updatedAt?: string;
}

export interface SavedAddress {
  id: string;
  label: string;
  address: string;
  landmark: string;
  lat: number;
  lng: number;
}

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  savedAddresses: SavedAddress[];
  favorites: string[];
  createdAt?: string;
  updatedAt?: string;
}

export interface StaffMember {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: 'owner' | 'kitchen' | 'delivery';
  vehicleInfo?: string;
  isActive: boolean;
  updatedAt?: string;
}

export interface OrderItemSnapshot {
  itemId: string;
  name: string;
  price: number;
  qty: number;
  isVeg: boolean;
  selectedOptions: string[];
}

export interface OrderStatusEvent {
  status: OrderStatus;
  at: string;
  byName: string;
  note?: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  idempotencyKey: string;
  customerUid: string;
  customerName: string;
  customerPhone: string;
  address: string;
  landmark: string;
  deliveryLat: number;
  deliveryLng: number;
  distanceKm: number;
  estimatedMins: number;
  instructions: string;
  items: OrderItemSnapshot[];
  subtotal: number;
  discountAmount: number;
  couponCode: string;
  deliveryCharge: number;
  taxAmount: number;
  totalAmount: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentRef: string;
  status: OrderStatus;
  assignedDeliveryEmail: string;
  assignedDeliveryName: string;
  cancelReason: string;
  refundNote: string;
  statusHistory: OrderStatusEvent[];
  createdAt: string;
  updatedAt: string;
}

export interface Complaint {
  id: string;
  orderNumber: string;
  customerUid: string;
  customerName: string;
  customerPhone: string;
  subject: string;
  message: string;
  status: 'open' | 'resolved';
  resolutionNote: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  createdAt: string;
}

export interface DeliveryLocation {
  address: string;
  landmark: string;
  lat: number;
  lng: number;
  label?: string;
}
