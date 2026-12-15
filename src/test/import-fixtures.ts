import type { ImportMapping } from "@/modules/ingestion/mapping";

/** Small CSVs with "real world" headers that do not match our field names. */
export const MESSY_FILES = {
  customers: `Cust No,Full Name,E-mail,Town,Joined
1,Asha Rao,ASHA@Example.com,Pune,2025-01-10
2,Ben Kim,,Delhi,2025-02-11
2,Ben Kim,,Delhi,2025-02-11
3,Cara Lee,cara@example.com,,not-a-date
`,
  products: `SKU,Product,Dept,List Price
10,Notebook,Stationery,5.00
11,Pen,Stationery,
12,Lamp,Home,30.00
`,
  orders: `Order No,Customer,Placed On,State
100,1,2026-01-05,Completed
101,2,2026-01-06,completed
102,99,2026-01-07,completed
103,1,2026-01-08,shipped
`,
  order_items: `Line,Order No,SKU,Qty,Price
1,100,10,2,5.00
2,100,12,1,30.00
3,101,11,3,
4,101,10,0,5.00
5,555,10,1,5.00
`,
};

export const MESSY_MAPPING: ImportMapping = {
  customers: { customer_id: "Cust No", name: "Full Name", email: "E-mail", city: "Town", signup_date: "Joined" },
  products: { product_id: "SKU", name: "Product", category: "Dept", price: "List Price" },
  orders: { order_id: "Order No", customer_id: "Customer", order_date: "Placed On", status: "State" },
  order_items: { order_item_id: "Line", order_id: "Order No", product_id: "SKU", quantity: "Qty", unit_price: "Price" },
};
