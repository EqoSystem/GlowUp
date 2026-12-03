# Review queues: layout, "Added by", date and time (approved by the owner 3 December 2026)

- Curator queue: no search box. One row: filter chips, By product / By ingredient, Fill missing details at the right end; groups wrap on narrow screens.
- Both queues show who added the item (first and last name, marked User or Admin) and the date and time in Philippine time.
- Names are read live from `admins`, `adminRequests` and `users`; they are never copied into the public catalogue. Never an e-mail.
- The website now saves `addedBy` on the products and ingredients an admin adds. Nothing saved: "Not recorded".
- By ingredient: the entry's adder; a name with no entry yet shows the earliest product that uses it.
- Approach not taken: storing the name on each product (products are publicly readable).
