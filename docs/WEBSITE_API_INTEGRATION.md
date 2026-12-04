# TRIVENA ECOSYSTEM — WEBSITE API INTEGRATION GUIDE

## 1. Overview for Website Developers

**Trivena Website** (`trivena_website`) is the customer-facing storefront. It consumes the **Centralized Backend API** (`/api/v1/*`) to display live boutique inventory, marketing banners, and categories without needing private authentication credentials.

---

## 2. Base Configuration

In `trivena_website/.env`:
```env
VITE_API_BASE_URL=http://localhost:3000/api/v1
# In production:
# VITE_API_BASE_URL=https://api.trivena.in/api/v1
```

---

## 3. Public Endpoints Specification

### 3.1 Product Catalogue (`GET /api/v1/products`)
Fetches all active sarees available for retail purchase.

- **Query Parameters**:
  - `category` *(optional)*: Filter by product type (e.g. `organza`, `silk`, `tissue`).
  - `in_stock` *(optional)*: `true` to display only available stock (`is_sold !== true`).
  - `search` *(optional)*: Fuzzy search across Saree Code, category, weave, and color.
  - `page` / `limit` *(optional)*: Pagination controls.
- **Example Response (200 OK)**:
  ```json
  {
    "success": true,
    "count": 28,
    "data": [
      {
        "id": "prod-eco-101",
        "code": "TRIS01",
        "sku": "TRSATIPEC01",
        "name": "Morani Sequence Saree - Tissue",
        "product_type": "Morani Sequence",
        "pattern": "Tissue",
        "color": "Peach",
        "price": 1729,
        "tag_price": 1988,
        "in_stock": true,
        "images": [
          "https://trivena-media-production.s3.ap-south-1.amazonaws.com/images/2026/11/media-01-tris01.jpg"
        ],
        "primary_image_url": "https://trivena-media-production.s3.ap-south-1.amazonaws.com/images/2026/11/media-01-tris01.jpg",
        "description": "Handcrafted Morani Sequence featuring exquisite Tissue in shade of Peach.",
        "is_featured": true,
        "created_at": "2026-11-25T10:00:00.000Z"
      }
    ]
  }
  ```

> [!IMPORTANT]
> **Data Sanitation**: Notice that wholesale mill costs (`purchase_price`), textile vendor names (`vendor`, `city`), and internal margin calculations are **never transmitted** in public responses.

---

### 3.2 Single Product Details (`GET /api/v1/products/:id`)
Fetches detailed saree information by Product ID or unique Saree Code (`TRIS01`).

- **Example**: `GET /api/v1/products/TRIS01`
- **Response (200 OK)**:
  ```json
  {
    "success": true,
    "data": {
      "id": "prod-eco-101",
      "code": "TRIS01",
      "name": "Morani Sequence Saree - Tissue",
      "price": 1729,
      "in_stock": true,
      "images": [
        "https://trivena-media-production.s3.ap-south-1.amazonaws.com/images/2026/11/media-01-tris01.jpg",
        "https://trivena-media-production.s3.ap-south-1.amazonaws.com/images/2026/11/media-01-pallu.jpg"
      ],
      "primary_image_url": "https://trivena-media-production.s3.ap-south-1.amazonaws.com/images/2026/11/media-01-tris01.jpg"
    }
  }
  ```

---

### 3.3 Category Filter Data (`GET /api/v1/categories`)
Provides categories and swatches to render navigation filters:
```json
{
  "success": true,
  "data": {
    "productTypes": [{ "id": "t-01", "name": "Morani Sequence", "code": "MS" }],
    "fabrics": [{ "id": "p-01", "name": "Tissue", "code": "TIS" }],
    "colors": [{ "id": "c-01", "name": "Peach", "color_hex": "#FFDAB9" }]
  }
}
```

---

### 3.4 Marketing Banners (`GET /api/v1/banners`)
Fetches active hero carousel items for the homepage:
```json
{
  "success": true,
  "data": [
    {
      "id": "banner-01",
      "title": "Timeless Handwoven Silks",
      "subtitle": "Discover our Festive 2026 Collection",
      "image_url": "https://trivena-media-production.s3.ap-south-1.amazonaws.com/images/banners/festive-hero.jpg",
      "link_url": "/sarees?category=silk",
      "badge": "Festive Edit"
    }
  ]
}
```

---

## 4. Frontend Integration Example (`StoreContext.tsx`)

To connect `trivena_website` to the backend:

```typescript
// src/services/apiService.ts
const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1';

export const fetchCatalogueSarees = async () => {
  const res = await fetch(`${API_BASE}/products?in_stock=true`);
  const json = await res.json();
  return json.data || [];
};

export const fetchHomepageBanners = async () => {
  const res = await fetch(`${API_BASE}/banners`);
  const json = await res.json();
  return json.data || [];
};
```
