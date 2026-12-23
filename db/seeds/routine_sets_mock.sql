WITH definitions (skin_type, set_price, discount_percent, start_at) AS (
  VALUES
    ('normal', 1790.00::numeric, 10.00::numeric, 0),
    ('dry', 1690.00::numeric, 15.00::numeric, 4),
    ('oily', 1290.00::numeric, 20.00::numeric, 8),
    ('combination', 1490.00::numeric, 12.00::numeric, 12),
    ('sensitive', 1590.00::numeric, 10.00::numeric, 16)
),
eligible_products AS (
  SELECT id, product_url, ROW_NUMBER() OVER (ORDER BY id) AS product_no,
         COUNT(*) OVER () AS total_products
  FROM products
  WHERE is_active = TRUE
),
product_total AS (
  SELECT COUNT(*)::integer AS total_products FROM eligible_products
),
inserted_sets AS (
  INSERT INTO routine_sets (skin_type, set_price, discount_percent, purchase_url, is_active)
  SELECT d.skin_type, d.set_price, d.discount_percent, first_product.product_url, TRUE
  FROM definitions d
  CROSS JOIN product_total t
  LEFT JOIN eligible_products first_product
    ON first_product.product_no = (d.start_at % NULLIF(t.total_products, 0)) + 1
  WHERE t.total_products > 0
    AND NOT EXISTS (
      SELECT 1
      FROM routine_sets existing
      WHERE existing.skin_type = d.skin_type
    )
  RETURNING id, skin_type
),
inserted_items AS (
  INSERT INTO routine_set_items (routine_set_id, product_id, position)
  SELECT created.id, products.id, positions.position::smallint
  FROM inserted_sets created
  JOIN definitions d USING (skin_type)
  CROSS JOIN product_total total
  CROSS JOIN LATERAL generate_series(1, LEAST(4, total.total_products)) AS positions(position)
  JOIN eligible_products products
    ON products.product_no = ((d.start_at + positions.position - 1) % total.total_products) + 1
  RETURNING routine_set_id
)
SELECT
  (SELECT COUNT(*) FROM inserted_sets) AS routine_sets_added,
  (SELECT COUNT(*) FROM inserted_items) AS product_links_added;
