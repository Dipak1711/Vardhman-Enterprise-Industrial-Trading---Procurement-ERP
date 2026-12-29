# Vardhman Enterprise — Industrial Trading & Procurement ERP (demo)

```bash
npm install
npm run dev        # open http://localhost:5173
npm run build      # type check + production build in dist/
```

Pick a role on the sign-in page; its demo email and password are filled in and shown there.
Roles: Owner, Sales, Purchase, Accounts, Operations.

## Where things are
- Sidebar groups: Dashboard, Sales & CRM, Procurement, Products & Inventory, Operations & Delivery, Finance, Reports, Settings.
- Quotations are made directly for a customer (Customer page → New quotation), then turned into a sales order.
- Supplier prices are kept under Procurement → Supplier Quotations; a new quotation line starts from the last one.
- A sales order's page holds purchase, material receipt, job work, dispatch, invoice and payments.
- Customer, supplier and product pages keep their history in tabs.

## Structure
- `src/data` — types, storage adapter/repository, demo data
- `src/domain` — calculations, workflow rules, role permissions
- `src/ui` — forms, tables, line items, printable documents
- `src/pages` — one file per business area

## Moving to a backend
Screens read data through `Repository` (`src/data/storage.ts`) and change it through the functions in
`src/domain/actions.ts`. A server version needs an asynchronous repository and must repeat the rules and
role checks on the server.

## Demo limits
- Data lives in this browser's LocalStorage (about 5 MB). Use Settings → Backup & Restore.
- Role restrictions are demonstration-level only, not real security.
- Prices are in INR only. PDFs write "Rs." because the built-in PDF fonts have no ₹ sign.
- Attachments are limited to 300 KB each. No email or WhatsApp messages are sent.
