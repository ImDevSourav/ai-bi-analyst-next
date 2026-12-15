/** What the model is told about the data. Kept next to the allow-list it must agree with. */
export const SCHEMA_DOC = `Tables (PostgreSQL, read-only):
- customers(customer_id, name, email, city, signup_date)
- products(product_id, name, category, price)
- orders(order_id, customer_id, order_date, status)  -- status: completed | cancelled | returned
- order_items(order_item_id, order_id, product_id, quantity, unit_price)
Join on the *_id columns. Revenue = sum(quantity * unit_price) from order_items joined to orders with status = 'completed'.
Do not filter by workspace; the data is already limited to this workspace.`;
