export type EditableProduct = {
  id: string;
  name: string;
  sku: string;
  categorySlug: string;
  subcategory: string | null;
  brand: string | null;
  tags: string[];
  shortDescription: string;
  description: string;
  price: number;
  compareAtPrice: number | null;
  image: string;
  gallery: string[];
  variants: Array<{
    id: string;
    name: string;
    sku: string;
    price: number | null;
    stock: number;
    active: boolean;
  }>;
  stock: number;
  featured: boolean;
  published: boolean;
};

export type AdminProduct = Omit<EditableProduct, 'categorySlug'> & {
  category: { name: string; slug: string };
};

export type AdminOrder = {
  id: string;
  status: string;
  deliveryDeadlineAt: string | null;
  total: number;
  createdAt: string;
  customerName: string | null;
  customerEmail: string | null;
  deliveryMethod: string | null;
  deliveryFee: number;
  deliveryZoneName: string | null;
  deliveryAddress: string | null;
  estimatedDeliveryMinBusinessDays: number | null;
  estimatedDeliveryMaxBusinessDays: number | null;
  estimatedDeliveryStartDate: string | null;
  estimatedDeliveryEndDate: string | null;
  pickupLocationSnapshot: Omit<AdminPickupLocation, 'id' | 'latitude' | 'longitude' | 'active'> | null;
  dispatchProvider: string | null;
  dispatchReference: string | null;
  cancellationReason: string | null;
  payment: {
    status: string;
    method?: string | null;
    provider?: string | null;
    amount?: number;
    reference?: string;
    bankTransferReference?: string | null;
    refundReference?: string | null;
    attempts?: Array<{
      reference: string;
      providerTransactionId: string | null;
      status: string;
      amount: number;
      receivedAmount: number | null;
      receivedCurrency: string | null;
      providerPaidAt: string | null;
      lastVerifiedAt: string | null;
    }>;
    refunds?: Array<{
      reference: string;
      amount: number;
      status: string;
      providerStatus: string | null;
      createdAt: string;
      completedAt: string | null;
    }>;
  } | null;
  items: Array<{
    id: string;
    name: string;
    variantName: string | null;
    quantity: number;
    unitPrice: number;
  }>;
};

export type AdminCustomer = {
  id: string;
  name: string | null;
  email: string;
  createdAt: string;
  disabledAt: string | null;
  orderCount: number;
  spend: number;
};

export type AdminDeliveryZone = {
  id: string;
  name: string;
  deliveryFee: number;
  active: boolean;
  estimatedDeliveryEnabled: boolean;
  estimatedDeliveryMinBusinessDays: number;
  estimatedDeliveryMaxBusinessDays: number;
};

export type AdminPickupLocation = {
  id: string;
  name: string;
  address: string;
  phone: string;
  email: string | null;
  instructions: string | null;
  openingHours: string;
  latitude: number | null;
  longitude: number | null;
  active: boolean;
};

export type AdminShippingSettings = {
  freeShippingEnabled: boolean;
  pickupStationsEnabled: boolean;
  freeShippingThreshold: number;
  deliveryDeadlineDays: number;
};

export type AdminAuditEvent = {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  actorLabel: string;
  createdAt: string;
};

export type AdminSectionId =
  | 'catalog'
  | 'orders'
  | 'customers'
  | 'delivery'
  | 'notifications'
  | 'fulfillment'
  | 'campaigns'
  | 'operations'
  | 'banners'
  | 'staff'
  | 'security'
  | 'audit';

export type AdminDashboardData = {
  products: AdminProduct[];
  orders: AdminOrder[];
  customers: AdminCustomer[];
  deliveryZones: AdminDeliveryZone[];
  shippingSettings: AdminShippingSettings;
  pickupLocations: AdminPickupLocation[];
  auditEvents: AdminAuditEvent[];
  permissions: Record<AdminSectionId, boolean>;
  canManageCampaigns: boolean;
  canPublishCampaigns: boolean;
  canManageBanners: boolean;
  canPublishBanners: boolean;
  canManagePackaging: boolean;
  canAssignPackaging: boolean;
  canManageDispatch: boolean;
  canUpdateRider: boolean;
  canManageCatalog: boolean;
  canAdjustInventory: boolean;
  canFulfill: boolean;
  canCancel: boolean;
  canManagePayments: boolean;
  canViewOrderValues: boolean;
  canViewDeliveryAddress: boolean;
  canManageCustomers: boolean;
  demoMode: boolean;
};
