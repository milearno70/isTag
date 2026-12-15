# IS-TAG product requirements

## Customer experience

- Customers can discover independent restaurants, venue groups, branches, halls, lounges, gardens, and event spaces.
- Customers can search by category, district, date, guest count, price, and other available catalog filters.
- Venue detail pages expose imagery, location, capacity, menu, halls, reviews, availability, and reservation entry points.
- Customers can compare up to three venues, configure menus where supported, and see pricing feedback from the existing quote logic.
- Customers can authenticate with the existing OTP flow, review active and past reservations, cancel where allowed, pay through the configured provider boundary, and download eligible receipts.

## Partner and admin experience

- Partners have a dedicated dashboard for venue operations, calendar blocks, menus, packages, and orders.
- Administrators have dedicated tools for venue verification, partner applications, commissions, payments, refunds, and platform oversight.
- Role-protected routes must continue to enforce access in the server-side handlers, not only in the UI.

## Product quality

- Preserve the existing working routes and tests; do not replace the application with a simplified demo.
- Keep the interface responsive, keyboard navigable, focus-visible, multilingual (AZ/EN/RU), and compatible with reduced motion.
- Use supplied venue photography and maintain a premium editorial hospitality identity.
- Do not claim live SMS, payment, or PostgreSQL persistence without configured providers and verified runtime behavior.
- Keep a route manifest, honest implementation docs, and reproducible project checks.
