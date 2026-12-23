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

## Docker deployment

The production Compose setup runs Next.js and PostgreSQL 16. PostgreSQL data is kept in a named volume, and Docker restarts both services after a server reboot. The web app is exposed only on `127.0.0.1:3002`, for a Cloudflare Tunnel running on the same host.

1. On the server, clone this repository and create `.env` from `.env.example`. Set unique values for the database password, admin password, and admin session secret. Keep the database password URL-safe (letters and numbers) because Compose uses it in `DATABASE_URL`.
2. Configure a Cloudflare Tunnel public hostname for `dev-wela.xobazjr.com` with service URL `http://localhost:3002`.
3. Start the stack with `docker compose up -d --build --remove-orphans`.
4. Check it with `docker compose ps` and `curl -i -H 'Host: dev-wela.xobazjr.com' http://localhost:3002/`.

The schema is applied automatically only when PostgreSQL initializes an empty data volume. Existing databases need the schema applied separately. This setup does not import or seed product records; the catalog needs to be populated after startup. To make containers start after reboot, enable Docker at the OS level (`sudo systemctl enable --now docker`) if it is not already enabled. Do not publish port 5432; the database is reachable only on the Compose network. Port 3002 is bound to loopback and should be reached through the Cloudflare Tunnel.

## Importing the legacy MariaDB backup

`localhost.sql` is a MariaDB dump and cannot be loaded directly into PostgreSQL. To migrate it, copy the importer and backup into the running web container, then run the importer. It adds products, categories, customers, and analysis sessions to the current application tables, and archives every source row as JSON in `legacy_backup_records`. Existing products and sessions with matching slugs or UUIDs are kept; existing customer fields are retained when present.

```sh
sudo docker cp scripts/import-legacy-mysql-dump.mjs welaskincare-web-1:/app/import-legacy-mysql-dump.mjs
sudo docker cp localhost.sql welaskincare-web-1:/tmp/localhost.sql
sudo docker compose exec -T web node /app/import-legacy-mysql-dump.mjs /tmp/localhost.sql
```

The importer uses one PostgreSQL transaction. It prints source and destination row counts without printing customer data. It is safe to rerun against the same backup.

## Email sign-in

Email sign-in is available from the existing login screen. There is no registration page yet. New databases create the `email_accounts` table and seed the guest account during first initialization. For an existing database, apply the migration once after deploying the updated files:

```sh
sudo docker cp db/migrations/20261224_email_login.sql welaskincare-db-1:/tmp/20261224_email_login.sql
sudo docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -f /tmp/20261224_email_login.sql'
sudo docker compose up -d --build web
```

The seeded sign-in is `guest@gmail.com` with password `guest1234`. Passwords are stored as scrypt hashes. Set a separate random `EMAIL_AUTH_SECRET` in `.env` for signed email-login tokens; if it is omitted, Compose uses `ADMIN_SESSION_SECRET`.

## Admin routine sets

Open `/admin/routine-sets` to manage skincare routine sets. The admin can create at most one set for each of the app's five skin types. Each set contains one to four products, a set price, a discount percentage, and an optional purchase URL. These records are managed in admin and shown on the recommendations page for the matching skin type.

For an existing database, apply the routine-set migration after deploying:

```sh
sudo docker cp db/migrations/20261224_routine_sets.sql welaskincare-db-1:/tmp/20261224_routine_sets.sql
sudo docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -f /tmp/20261224_routine_sets.sql'
sudo docker compose up -d --build web
```

To add the five sample sets (one per skin type), run the mock seed once after the routine-set migration. It picks up to four active products from the catalog and reuses the first product's purchase URL when available:

```sh
sudo docker cp db/seeds/routine_sets_mock.sql welaskincare-db-1:/tmp/routine_sets_mock.sql
sudo docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -f /tmp/routine_sets_mock.sql'
```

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
