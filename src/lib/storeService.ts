import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_COUPONS,
  DEFAULT_MENU_ITEMS,
  DEFAULT_STAFF_ROSTER,
  DEFAULT_STORE_CONFIG,
} from './seedData';
import { sanitizeId } from './geo';
import type {
  AuditLog,
  Category,
  Complaint,
  Coupon,
  MenuItem,
  Order,
  OrderStatus,
  PaymentStatus,
  StaffMember,
  StoreConfig,
  UserProfile,
} from '../types';

export async function logAudit(params: {
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
}) {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const id = `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const path = `auditLogs/${id}`;
  try {
    const payload: AuditLog = {
      id,
      actorUid: uid,
      actorName: params.actorName.slice(0, 100),
      actorRole: params.actorRole.slice(0, 24),
      action: params.action.slice(0, 80),
      entityType: params.entityType.slice(0, 40),
      entityId: params.entityId.slice(0, 100),
      details: params.details.slice(0, 400),
      createdAt: new Date().toISOString(),
    };
    const { id: _ignore, ...docData } = payload;
    void _ignore;
    await setDoc(doc(db, 'auditLogs', id), docData);
  } catch (err) {
    // Do not break user flow if audit write fails for non-privileged role
    console.warn('Audit log skipped:', err);
    void path;
  }
}

export async function seedInitialDatabase(): Promise<void> {
  const now = new Date().toISOString();
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'config', 'store'), { ...DEFAULT_STORE_CONFIG, updatedAt: now });
    for (const cat of DEFAULT_CATEGORIES) {
      const { id, ...rest } = cat;
      batch.set(doc(db, 'categories', id), { ...rest, updatedAt: now });
    }
    for (const item of DEFAULT_MENU_ITEMS) {
      const { id, ...rest } = item;
      batch.set(doc(db, 'menuItems', id), { ...rest, updatedAt: now });
    }
    for (const coupon of DEFAULT_COUPONS) {
      const { id, ...rest } = coupon;
      batch.set(doc(db, 'coupons', id), { ...rest, updatedAt: now });
    }
    for (const staff of DEFAULT_STAFF_ROSTER) {
      const { id, ...rest } = staff;
      batch.set(doc(db, 'staff', id), { ...rest, updatedAt: now });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'batch_seed');
  }
}

export async function fetchStoreConfig(): Promise<StoreConfig | null> {
  try {
    const snap = await getDoc(doc(db, 'config', 'store'));
    return snap.exists() ? (snap.data() as StoreConfig) : null;
  } catch {
    return null;
  }
}

export async function saveStoreConfig(config: StoreConfig, actorName: string): Promise<void> {
  const payload = { ...config, updatedAt: new Date().toISOString() };
  try {
    await setDoc(doc(db, 'config', 'store'), payload);
    await logAudit({
      actorName,
      actorRole: 'owner',
      action: 'update_store_config',
      entityType: 'store',
      entityId: 'config/store',
      details: `Radius ${config.deliveryRadiusKm} km, min order ₹${config.minOrderAmount}, base fee ₹${config.baseDeliveryCharge}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'config/store');
  }
}

export async function fetchCategories(): Promise<Category[]> {
  try {
    const snap = await getDocs(query(collection(db, 'categories'), orderBy('sortOrder', 'asc'), limit(50)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Category, 'id'>) }));
  } catch {
    return [];
  }
}

export async function saveCategory(category: Category, actorName: string): Promise<void> {
  const id = sanitizeId(category.id || category.slug || category.name);
  const { id: _id, ...rest } = category;
  void _id;
  try {
    await setDoc(doc(db, 'categories', id), { ...rest, updatedAt: new Date().toISOString() });
    await logAudit({
      actorName,
      actorRole: 'owner',
      action: 'save_category',
      entityType: 'category',
      entityId: id,
      details: `Category "${category.name}" (${category.isActive ? 'active' : 'hidden'})`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `categories/${id}`);
  }
}

export async function deleteCategoryById(id: string, actorName: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'categories', id));
    await logAudit({
      actorName,
      actorRole: 'owner',
      action: 'delete_category',
      entityType: 'category',
      entityId: id,
      details: `Removed category ${id}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `categories/${id}`);
  }
}

export async function fetchMenuItems(): Promise<MenuItem[]> {
  try {
    const snap = await getDocs(query(collection(db, 'menuItems'), limit(200)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MenuItem, 'id'>) }));
  } catch {
    return [];
  }
}

export async function saveMenuItem(item: MenuItem, actorName: string): Promise<string> {
  const id = sanitizeId(item.id || `item-${item.name}-${Date.now()}`);
  const { id: _id, ...rest } = item;
  void _id;
  try {
    await setDoc(doc(db, 'menuItems', id), { ...rest, updatedAt: new Date().toISOString() });
    await logAudit({
      actorName,
      actorRole: 'owner',
      action: 'save_menu_item',
      entityType: 'menuItem',
      entityId: id,
      details: `${item.name} — ₹${item.price}${item.discountedPrice ? ` (offer ₹${item.discountedPrice})` : ''}, ${item.isAvailable ? 'Available' : 'Unavailable'}`,
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `menuItems/${id}`);
  }
}

export async function deleteMenuItemById(id: string, actorName: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'menuItems', id));
    await logAudit({
      actorName,
      actorRole: 'owner',
      action: 'delete_menu_item',
      entityType: 'menuItem',
      entityId: id,
      details: `Deleted menu item ${id}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `menuItems/${id}`);
  }
}

export async function fetchCoupons(): Promise<Coupon[]> {
  try {
    const snap = await getDocs(query(collection(db, 'coupons'), limit(100)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Coupon, 'id'>) }));
  } catch {
    return [];
  }
}

export async function saveCoupon(coupon: Coupon, actorName: string): Promise<void> {
  const id = sanitizeId(coupon.id || `coupon-${coupon.code}`);
  const { id: _id, ...rest } = coupon;
  void _id;
  try {
    await setDoc(doc(db, 'coupons', id), {
      ...rest,
      code: coupon.code.toUpperCase().trim(),
      updatedAt: new Date().toISOString(),
    });
    await logAudit({
      actorName,
      actorRole: 'owner',
      action: 'save_coupon',
      entityType: 'coupon',
      entityId: id,
      details: `Coupon ${coupon.code} (${coupon.type} ${coupon.value}, min ₹${coupon.minOrderAmount})`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `coupons/${id}`);
  }
}

export async function deleteCouponById(id: string, actorName: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'coupons', id));
    await logAudit({
      actorName,
      actorRole: 'owner',
      action: 'delete_coupon',
      entityType: 'coupon',
      entityId: id,
      details: `Deleted coupon ${id}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `coupons/${id}`);
  }
}

export async function upsertUserProfile(profile: UserProfile): Promise<void> {
  try {
    const now = new Date().toISOString();
    const ref = doc(db, 'users', profile.uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, { ...profile, createdAt: now, updatedAt: now });
    } else {
      await updateDoc(ref, {
        name: profile.name,
        phone: profile.phone,
        savedAddresses: profile.savedAddresses.slice(0, 10),
        favorites: profile.favorites.slice(0, 60),
        updatedAt: now,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${profile.uid}`);
  }
}

export async function fetchUserProfile(uid: string): Promise<UserProfile | null> {
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    return snap.exists() ? (snap.data() as UserProfile) : null;
  } catch {
    return null;
  }
}

export async function fetchStaffByEmail(email: string): Promise<StaffMember | null> {
  const key = email.toLowerCase().trim();
  try {
    const snap = await getDoc(doc(db, 'staff', key));
    return snap.exists() ? { id: snap.id, ...(snap.data() as Omit<StaffMember, 'id'>) } : null;
  } catch {
    return null;
  }
}

export async function fetchAllStaff(): Promise<StaffMember[]> {
  try {
    const snap = await getDocs(query(collection(db, 'staff'), limit(100)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StaffMember, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'staff');
  }
}

export async function saveStaffMember(staff: StaffMember, actorName: string): Promise<void> {
  const key = staff.email.toLowerCase().trim();
  const { id: _id, ...rest } = staff;
  void _id;
  try {
    await setDoc(doc(db, 'staff', key), {
      ...rest,
      email: key,
      updatedAt: new Date().toISOString(),
    });
    await logAudit({
      actorName,
      actorRole: 'owner',
      action: 'save_staff',
      entityType: 'staff',
      entityId: key,
      details: `${staff.name} set as ${staff.role} (${staff.isActive ? 'active' : 'disabled'})`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `staff/${key}`);
  }
}

export async function fetchAllUsers(): Promise<UserProfile[]> {
  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(200)));
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }
}

export async function createOrder(order: Order): Promise<Order> {
  const orderId = sanitizeId(order.id || `ord-${order.idempotencyKey}`);
  const { id: _id, ...docData } = order;
  void _id;
  try {
    const existingSnap = await getDoc(doc(db, 'orders', orderId));
    if (existingSnap.exists()) {
      return { id: existingSnap.id, ...(existingSnap.data() as Omit<Order, 'id'>) };
    }
    await setDoc(doc(db, 'orders', orderId), docData);
    await logAudit({
      actorName: order.customerName,
      actorRole: 'customer',
      action: 'order_placed',
      entityType: 'order',
      entityId: order.orderNumber,
      details: `Order placed (${order.items.length} items, ₹${order.totalAmount}, ${order.paymentMethod})`,
    });
    return { ...order, id: orderId };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `orders/${orderId}`);
  }
}

export async function updateOrderStatus(params: {
  order: Order;
  nextStatus: OrderStatus;
  actorName: string;
  actorRole: string;
  note?: string;
  paymentStatus?: PaymentStatus;
  cancelReason?: string;
  refundNote?: string;
  assignedDeliveryEmail?: string;
  assignedDeliveryName?: string;
}): Promise<void> {
  const now = new Date().toISOString();
  const nextHistory = [
    ...(params.order.statusHistory || []).slice(-22),
    {
      status: params.nextStatus,
      at: now,
      byName: params.actorName,
      note: params.note || params.cancelReason || '',
    },
  ];
  const updates: Record<string, unknown> = {
    status: params.nextStatus,
    statusHistory: nextHistory,
    updatedAt: now,
  };
  if (params.paymentStatus) updates.paymentStatus = params.paymentStatus;
  if (params.cancelReason !== undefined) updates.cancelReason = params.cancelReason;
  if (params.refundNote !== undefined) updates.refundNote = params.refundNote;
  if (params.assignedDeliveryEmail !== undefined) updates.assignedDeliveryEmail = params.assignedDeliveryEmail;
  if (params.assignedDeliveryName !== undefined) updates.assignedDeliveryName = params.assignedDeliveryName;

  try {
    await updateDoc(doc(db, 'orders', params.order.id), updates);
    await logAudit({
      actorName: params.actorName,
      actorRole: params.actorRole,
      action: `order_${params.nextStatus}`,
      entityType: 'order',
      entityId: params.order.orderNumber,
      details: params.note || params.cancelReason || `Status changed to ${params.nextStatus}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `orders/${params.order.id}`);
  }
}

export async function assignOrderDelivery(params: {
  order: Order;
  deliveryEmail: string;
  deliveryName: string;
  actorName: string;
}): Promise<void> {
  const now = new Date().toISOString();
  const nextHistory = [
    ...(params.order.statusHistory || []).slice(-22),
    {
      status: params.order.status,
      at: now,
      byName: params.actorName,
      note: `Assigned to ${params.deliveryName}`,
    },
  ];
  try {
    await updateDoc(doc(db, 'orders', params.order.id), {
      assignedDeliveryEmail: params.deliveryEmail.toLowerCase().trim(),
      assignedDeliveryName: params.deliveryName,
      statusHistory: nextHistory,
      updatedAt: now,
    });
    await logAudit({
      actorName: params.actorName,
      actorRole: 'owner',
      action: 'assign_delivery',
      entityType: 'order',
      entityId: params.order.orderNumber,
      details: `Assigned to ${params.deliveryName} (${params.deliveryEmail})`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `orders/${params.order.id}`);
  }
}

export async function createComplaint(complaint: Omit<Complaint, 'id'>): Promise<void> {
  const id = `cmp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  try {
    await setDoc(doc(db, 'complaints', id), complaint);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `complaints/${id}`);
  }
}

export async function resolveComplaint(
  id: string,
  resolutionNote: string,
  actorName: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'complaints', id), {
      status: 'resolved',
      resolutionNote,
      updatedAt: new Date().toISOString(),
    });
    await logAudit({
      actorName,
      actorRole: 'owner',
      action: 'resolve_complaint',
      entityType: 'complaint',
      entityId: id,
      details: resolutionNote.slice(0, 200),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `complaints/${id}`);
  }
}

export async function fetchAuditLogs(): Promise<AuditLog[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(100))
    );
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLog, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'auditLogs');
  }
}

export async function fetchCustomerOrdersCount(uid: string): Promise<number> {
  try {
    const snap = await getDocs(
      query(collection(db, 'orders'), where('customerUid', '==', uid), limit(5))
    );
    return snap.size;
  } catch {
    return 0;
  }
}
