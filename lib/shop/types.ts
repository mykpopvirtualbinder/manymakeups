export type ShopAddress = {
  street: string;
  extra: string;
  postalCode: string;
  city: string;
  province: string;
};

export type Customer = ShopAddress & {
  id: string;
  email: string;
  passwordHash: string;
  phone: string;
  firstName: string;
  lastName: string;
  dni: string;
  createdAt: string;
  /** Cuentas antiguas sin este campo se consideran ya confirmadas. */
  emailVerifiedAt?: string;
  emailConfirmTokenHash?: string;
  emailConfirmSentAt?: string;
};

export type PublicCustomer = Omit<Customer, "passwordHash" | "emailConfirmTokenHash" | "emailConfirmSentAt"> & {
  emailVerified: boolean;
};

export type LineStock = "pending" | "yes" | "no" | "reserved";

export type OrderLine = {
  productId: string;
  name: string;
  color: string;
  qty: number;
  unitGrossCents: number;
  unitChargeCents: number;
  lineChargeCents: number;
  stock?: LineStock;
  reservePayUrl?: string;
  reservePaymentIntentId?: string;
};

export type OrderStatus =
  | "pending_payment"
  | "authorized"
  | "confirmed"
  | "shipped"
  | "cancelled"
  | "refunded";

export type Order = {
  id: string;
  number: string;
  customerId: string;
  email: string;
  phone: string;
  firstName: string;
  lastName: string;
  dni: string;
  address: ShopAddress;
  lines: OrderLine[];
  exempt: boolean;
  wantsInvoice: boolean;
  goodsGrossCents: number;
  goodsChargeCents: number;
  shippingGrossCents: number;
  shippingChargeCents: number;
  ivaCents: number;
  totalCents: number;
  /** Recargo de pasarela (Klarna, Sequra, Revolut Pay, PayPal). */
  paymentFeeCents?: number;
  paymentMethod?: string;
  status: OrderStatus;
  paymentMode: "stripe" | "local" | "bizum";
  stripePaymentIntentId: string;
  invoiceNumber: string;
  invoiceIssuedAt: string;
  creditNumber: string;
  creditIssuedAt: string;
  tracking: string;
  /** Enlace público de seguimiento (opcional; si falta y es Correos se genera uno). */
  trackingUrl?: string;
  carrier: string;
  /** Bizum manual: momento en que el estudio confirma haber cobrado. */
  paymentConfirmedAt?: string;
  /** Cambio de forma de pago pedido por el estudio, pendiente de que la clienta lo confirme. */
  paymentChangeTo?: string;
  paymentChangeToken?: string;
  paymentChangeRequestedAt?: string;
  paymentChangeConfirmedAt?: string;
  /** Pedido ya enviado a Eventae (solo tras cobro confirmado). */
  eventaeSyncedAt?: string;
  createdAt: string;
  authorizedAt: string;
  confirmedAt: string;
  shippedAt: string;
  cancelledAt: string;
  refundedAt: string;
  archivedAt?: string;
  /** Evita repetir la misma carta si el webhook y la página coinciden. */
  mailed?: Partial<Record<"authorized" | "confirmed" | "bizum-paid" | "cancelled" | "shipped" | "refunded", string>>;
};

export type ShopDb = {
  customers: Customer[];
  orders: Order[];
  orderSeq: number;
  invoiceSeq: number;
};

export function emptyShopDb(): ShopDb {
  return { customers: [], orders: [], orderSeq: 0, invoiceSeq: 0 };
}

export function customerEmailConfirmed(customer: Pick<Customer, "emailVerifiedAt" | "emailConfirmTokenHash">) {
  if (customer.emailVerifiedAt) return true;
  return !customer.emailConfirmTokenHash;
}

export function toPublicCustomer(customer: Customer): PublicCustomer {
  return {
    id: customer.id,
    email: customer.email,
    phone: customer.phone,
    firstName: customer.firstName,
    lastName: customer.lastName,
    dni: customer.dni,
    street: customer.street,
    extra: customer.extra,
    postalCode: customer.postalCode,
    city: customer.city,
    province: customer.province,
    createdAt: customer.createdAt,
    emailVerifiedAt: customer.emailVerifiedAt,
    emailVerified: customerEmailConfirmed(customer),
  };
}
