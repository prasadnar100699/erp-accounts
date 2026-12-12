INSERT INTO payment_mode
  (name, code, category, auto_post, allow_cash_client, allow_credit_client,
   show_in_cashier, description, is_active)
SELECT
  'IBB M PLUS', 'IBB_MPLUS', 'WALLET', 1, 1, 0,
  1, 'IBB M Plus payment recorded as cash for cash sales', 1
WHERE NOT EXISTS (
  SELECT 1
  FROM payment_mode
  WHERE UPPER(TRIM(name)) = 'IBB M PLUS'
     OR UPPER(TRIM(code)) = 'IBB_MPLUS'
);

UPDATE payment_mode
SET name = 'IBB M PLUS',
    code = 'IBB_MPLUS',
    category = 'WALLET',
    auto_post = 1,
    allow_cash_client = 1,
    allow_credit_client = 0,
    show_in_cashier = 1,
    is_active = 1
WHERE UPPER(TRIM(name)) = 'IBB M PLUS'
   OR UPPER(TRIM(code)) = 'IBB_MPLUS';
