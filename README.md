# Wela Skincare

Next.js application for skincare products and AI skin analysis. Product catalog, product recommendations, customers, and analysis history are stored in PostgreSQL. The skin condition inference service remains an external ML API.

## Local setup

1. Install dependencies with `npm install`.
2. Configure `DATABASE_URL` in `.env.local` (see `.env.example`). This workspace uses a local PostgreSQL 16 Docker container on port `5434`, with persistent volume `welaskincare-pgdata-v1`.
3. Apply the schema to a fresh database:

   ```sh
   docker cp db/schema.sql welaskincare-postgres:/tmp/wela-schema.sql
   docker exec welaskincare-postgres psql -U welaskincare -d welaskincare -v ON_ERROR_STOP=1 -f /tmp/wela-schema.sql
   ```

4. Add product categories and products to the `product_categories` and `products` tables. Product images should use paths under `/images/products/` and product links go in `product_url`.
5. Configure `SKIN_CONDITION_API_URL`, `LINE_CHANNEL_ID`, and `NEXT_PUBLIC_LIFF_ID` as needed.
6. Run `npm run dev`.

`products` is intentionally not seeded by the schema. Import the existing catalog into PostgreSQL before deployment; otherwise product pages and recommendations return no products. `db/schema.sql` is an initial PostgreSQL schema and is not a data migration from the previous PHP/MySQL database.

## Data routes

- `GET /api/products`: active products from PostgreSQL.
- `POST /api/products/recommend`: ranks active PostgreSQL products by matching the supplied skin type, concerns, and goal against product details.
- `POST /api/skin-analysis/create`: verifies the signed-in LINE or Google identity and saves the customer and analysis JSON in PostgreSQL.
- `POST /api/skin-analysis/customer`: returns the signed-in customer's saved analysis history from PostgreSQL.
- `POST /api/skin-condition/predict`: forwards image inference to the configured ML service.

Google and LINE identity verification still use their provider endpoints. `DATABASE_URL` is server-only and must not use a `NEXT_PUBLIC_` prefix.

## Admin console

Open `/admin/login` to access the private admin console. There is no admin signup route. Set `ADMIN_USERNAME`, `ADMIN_PASSWORD`, and a unique random `ADMIN_SESSION_SECRET` in `.env.local` for local development and in the deployment environment for production. The login uses an HTTP-only, same-site signed session cookie with a 12-hour lifetime.

The admin console includes an overview of customers, products, and skin-analysis activity; product create, edit, hide, and delete actions; and searchable customer records with account details and analysis history. Product images can be uploaded from the device; optimized image bytes are stored in PostgreSQL so they persist across serverless deployments. All `/api/admin/*` data routes require a valid admin session.
