/**
 * TRIVENA Boutique Business Management Platform — Core TypeScript Type Definitions
 * 
 * Standalone Backend API Models for Single-Table DynamoDB Schema (trivena_master)
 * and Ecosystem Shared Services (Website & Admin)
 */

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  role: 'admin' | 'staff' | 'viewer';
  created_at: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  user: UserProfile;
}

export interface ExpenseItem {
  id: string;
  name: string;
  value: number;
}

export interface MasterDefaults {
  id?: string;
  user_id?: string;
  brandCode: string;
  codePrefix: string;
  defaultMargin: number;
  defaultExpenses: number;
  defaultDiscount: number;
  lowStockAlert: number;
  created_at?: string;
  updated_at?: string;
}

export interface MasterItem {
  id: string;
  name: string;
  code?: string;
  color_hex?: string;
  created_at?: string;
  usage_count?: number;
}

export interface MasterVendor {
  id: string;
  name: string;
  contact_number?: string;
  address?: string;
  city?: string;
  gst_number?: string;
  created_at?: string;
  usage_count?: number;
}

export interface Product {
  id: string;
  sku: string;
  code: string;
  product: string;
  product_type: string;
  pattern: string;
  color: string;
  vendor: string;
  city: string;
  purchase_price: number;
  expense_snapshot: number;
  expense_breakdown?: ExpenseItem[];
  created_at: string;
  updated_at?: string;
  is_sold?: boolean;
  // Shared Media References
  image_url?: string;
  images?: string[];
  media_ids?: string[];
  primary_media_id?: string;
  description?: string;
  tag_price?: number;
  selling_price?: number;
  is_featured?: boolean;
  is_published?: boolean;
}

/**
 * Public Sanitized Product for Website Consumers (Zero sensitive mill wholesale costs exposed)
 */
export interface PublicProduct {
  id: string;
  code: string;
  sku: string;
  name: string;
  product_type: string;
  pattern: string;
  color: string;
  price: number;
  tag_price?: number;
  in_stock: boolean;
  images: string[];
  primary_image_url: string;
  description?: string;
  is_featured?: boolean;
  created_at: string;
}

export interface SellingRecord {
  id: string;
  product_id?: string;
  code: string;
  product_type: string;
  pattern: string;
  color: string;
  vendor: string;
  purchase_price: number;
  purchase_expenses: number;
  landing_cost: number;
  margin_percent: number;
  extra_expenses?: number;
  calculated_price?: number;
  tag_price: number;
  selling_price: number;
  discount_amount: number;
  discount_percent: number;
  profit: number;
  sale_date: string;
  customer_name?: string;
  customer_phone?: string;
  payment_method?: string;
  created_at: string;
}

export interface ExpenseRecord {
  id: string;
  expense_date: string;
  vendor: string;
  description: string;
  quantity: number;
  per_qty_cost: number;
  discount_percent: number;
  gst_percent: number;
  subtotal: number;
  discount_amount?: number;
  gst_amount?: number;
  total_expense: number;
  paid_by?: string;
  created_at: string;
}

export interface Invoice {
  id: string;
  invoice_number?: string;
  invoice_date: string;
  vendor: string;
  description?: string;
  hsn_number?: string;
  product_type?: string;
  buying_quantity: number;
  per_qty_cost: number;
  discount_percent: number;
  gst_percent: number;
  delivery_charges: number;
  total_amount: number;
  payment_status: 'Paid' | 'Unpaid' | 'Partial';
  paid_by?: string;
  attachment_url?: string;
  attachment_type?: string;
  source_file?: string;
  source_sheet?: string;
  created_at: string;
}

// ============================================================================
// SHARED MEDIA & WEBSITE CONTENT MODELS
// ============================================================================

export interface MediaItem {
  id: string;
  key: string;
  bucket: string;
  url: string;
  original_name: string;
  content_type: string;
  size: number;
  code?: string;
  product_id?: string;
  category?: string;
  banner_id?: string;
  alt_text?: string;
  title?: string;
  is_primary?: boolean;
  is_published?: boolean;
  created_at: string;
  updated_at?: string;
}

export interface UploadUrlRequest {
  fileName: string;
  fileType: string;
  fileSize: number;
  purpose?: 'product' | 'banner' | 'category' | 'gallery';
  entityId?: string;
  code?: string;
}

export interface UploadUrlResponse {
  uploadUrl: string;
  publicUrl: string;
  key: string;
  mediaId: string;
}

export interface BannerItem {
  id: string;
  title: string;
  subtitle?: string;
  image_url: string;
  mobile_image_url?: string;
  link_url?: string;
  badge?: string;
  is_active: boolean;
  display_order: number;
  created_at: string;
  updated_at?: string;
}

export interface WebsiteContentItem {
  id: string;
  slug: string;
  title: string;
  content: string;
  meta_description?: string;
  sections?: Record<string, any>;
  updated_at: string;
}

export interface InitialTenantData {
  products: Product[];
  sellingRecords: SellingRecord[];
  expenseRecords: ExpenseRecord[];
  invoices: Invoice[];
  masterDefaults: MasterDefaults | null;
  patterns: MasterItem[];
  colors: MasterItem[];
  productTypes: MasterItem[];
  vendors: MasterVendor[];
  media?: MediaItem[];
  banners?: BannerItem[];
}

export interface SingleTableItem {
  PK: string;
  SK: string;
  GSI1PK?: string;
  GSI1SK?: string;
  GSI2PK?: string;
  GSI2SK?: string;
  entityType?: string;
  [key: string]: any;
}
