# TRIVENA ECOSYSTEM — SHARED IMAGE MANAGEMENT SYSTEM

## 1. Executive Summary

Images uploaded through **Trivena Admin** automatically become available to **Trivena Website** through the Common Backend.

- **Storage Engine**: Amazon Web Services Simple Storage Service (**AWS S3**).
- **Metadata Ledger**: **AWS DynamoDB** (`PK: USER#<uid>`, `SK: MEDIA#<mediaId>`).
- **CDN Edge Acceleration**: **Amazon CloudFront** (`cdn.trivena.in`).
- **Upload Mechanism**: Secure **S3 Presigned URLs** (Zero AWS credentials exposed to frontends).

---

## 2. End-to-End Image Upload Workflow

```mermaid
sequenceDiagram
    autonumber
    participant Admin as Trivena Admin (Browser)
    participant Backend as Common Backend (/api/v1/media)
    participant S3 as Amazon S3 Bucket
    participant DDB as Amazon DynamoDB
    participant Website as Trivena Website (Customer)

    Admin->>Backend: POST /api/v1/media/upload-url { fileName: "TRIS01.jpg", fileType: "image/jpeg", fileSize: 524288 }
    Backend->>Backend: 1. Validate JWT Auth (Admin/Staff)<br/>2. Validate Format (JPEG/PNG/WebP/GIF)<br/>3. Validate Size (<= 10MB)
    Backend->>S3: Generate PutObject presigned URL (TTL: 900s)
    Backend-->>Admin: Return { uploadUrl, publicUrl, key, mediaId }
    
    Admin->>S3: PUT direct binary image stream to uploadUrl
    S3-->>Admin: 200 OK (Asset stored in S3)

    Admin->>Backend: POST /api/v1/media/confirm { mediaId, key, url, code: "TRIS01", isPrimary: true }
    Backend->>DDB: 1. Put MEDIA#mediaId item<br/>2. Update PROD#prodId { images: [...url], image_url: url }
    Backend-->>Admin: 201 Created

    Website->>Backend: GET /api/v1/products/TRIS01
    Backend-->>Website: Return public product with S3/CloudFront image URL
    Website->>S3: Fetch and render image from S3 / CloudFront CDN
```

---

## 3. Presigned URL Request Specification

### Step 1: Request S3 Presigned URL
- **Endpoint**: `POST /api/v1/media/upload-url`
- **Headers**:
  ```http
  Authorization: Bearer <adminToken>
  Content-Type: application/json
  ```
- **Request Body**:
  ```json
  {
    "fileName": "TRIS102.jpg",
    "fileType": "image/jpeg",
    "fileSize": 1048576,
    "code": "TRIS102",
    "purpose": "product",
    "entityId": "prod-102"
  }
  ```
- **Response (200 OK)**:
  ```json
  {
    "success": true,
    "mediaId": "media-1795582556383-r618t6",
    "key": "images/2026/11/media-1795582556383-r618t6-tris102.jpg",
    "uploadUrl": "https://trivena-media-production.s3.ap-south-1.amazonaws.com/images/2026/11/media-1795582556383-r618t6-tris102.jpg?X-Amz-Algorithm=AWS4-HMAC-SHA256&...",
    "publicUrl": "https://cdn.trivena.in/images/2026/11/media-1795582556383-r618t6-tris102.jpg",
    "expiresInSeconds": 900
  }
  ```

---

### Step 2: Upload Binary to S3
The frontend executes an HTTP `PUT` directly to `uploadUrl`:
```javascript
const uploadResponse = await fetch(uploadUrl, {
  method: 'PUT',
  headers: {
    'Content-Type': file.type, // Must match the fileType requested in Step 1
  },
  body: file, // File or Blob object
});
```

---

### Step 3: Confirm Upload & Save Metadata
- **Endpoint**: `POST /api/v1/media/confirm`
- **Request Body**:
  ```json
  {
    "mediaId": "media-1795582556383-r618t6",
    "key": "images/2026/11/media-1795582556383-r618t6-tris102.jpg",
    "url": "https://cdn.trivena.in/images/2026/11/media-1795582556383-r618t6-tris102.jpg",
    "fileName": "TRIS102.jpg",
    "fileType": "image/jpeg",
    "size": 1048576,
    "code": "TRIS102",
    "productId": "prod-102",
    "isPrimary": true,
    "altText": "Zari Check Red Saree"
  }
  ```
- **Response (201 Created)**:
  ```json
  {
    "success": true,
    "data": {
      "id": "media-1795582556383-r618t6",
      "url": "https://cdn.trivena.in/images/2026/11/media-1795582556383-r618t6-tris102.jpg",
      "code": "TRIS102",
      "product_id": "prod-102"
    }
  }
  ```

---

## 4. Automatic Saree Code Matching Rule

When bulk uploading photos in Admin using the file pattern:
`TRIS01.jpg`, `TRIS02.png`, `TRIS102.webp`
1. The backend automatically extracts the code prefix (`TRIS01`, `TRIS102`).
2. Matches the code against the inventory register (`GSI1SK = CODE#TRIS102`).
3. Automatically attaches the image to the saree record.
4. When customers view `TRIS102` on Trivena Website, the photo immediately displays without manual manual tagging.

---

## 5. Security & Reference Protection

1. **Format Validation**: Only `image/jpeg`, `image/png`, `image/webp`, and `image/gif` are accepted.
2. **Payload Protection**: File sizes exceeding 10MB are rejected with `FILE_TOO_LARGE`.
3. **Deletion Reference Check**:
   Attempting to delete an image currently assigned to an active product or banner triggers **HTTP 409 Conflict**:
   ```json
   {
     "error": "Cannot delete image: It is currently active and Assigned to Product ID prod-102. Use ?force=true to override.",
     "code": "REFERENCED_MEDIA_CONFLICT"
   }
   ```
4. **Role Enforcement**: Deleting images requires the `admin` role. Staff members receive `403 Forbidden`.
