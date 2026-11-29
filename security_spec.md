# CARDAPP Firestore Security Specification

## 1. Data Invariants
1. **Store Ownership & Write Proof Integrity**: A store root document (`/stores/{storeId}`) must always bind `id == storeId`, non-empty `storeName`, server timestamp `updatedAt == request.time`, and at least one verified authority (`ownerUid == request.auth.uid`, `isAdmin()`, or an immutable 64-char SHA-256 `writeKeyHash` backed by an atomic `_writeAuth/proof` write matching `request.time`).
2. **Immutable Write Keys**: Once `writeKeyHash` is set on `/stores/{storeId}`, it cannot be modified or removed on subsequent updates, and unauthenticated updates require proving possession of the raw secret in `/stores/{storeId}/_writeAuth/proof` committed in the exact same atomic batch (`updatedAt == request.time`).
3. **Write-Only Secret Proof**: `/stores/{storeId}/_writeAuth/{docId}` is write-only (`allow read: if false`) and strictly enforces `docId == 'proof'`, allowed keys `['proof', 'updatedAt']`, `updatedAt == request.time`, and SHA-256 hash match against `getAfter(/stores/{storeId}).data.writeKeyHash`.
4. **Slug Hijack Prevention**: `/storeSlugs/{slug}` creation requires valid store ownership or atomic store write proof for `incoming().storeId`; updates forbid reassigning `storeId` (`existing().storeId == incoming().storeId`) unless performed by `isAdmin()`.
5. **PII Isolation**: Accounts (`/accounts/{accountId}`), full orders (`/stores/{storeId}/orders/{orderId}`), access requests (`/accessRequests/{requestId}`), and password resets (`/passwordResets/{emailKey}`) prohibit public reads and public list queries; public order tracking uses only the non-PII `/stores/{storeId}/orderStatus/{orderId}` mirror.
6. **Strict Schema & Bounds Enforcement**: All encrypted documents enforce `isValidEncryptedDoc(data, maxSize)` with exact key allowlists and payload bounds (`<= 500000` bytes). All path IDs pass `isValidId()` (`1..140` chars, no path traversal).

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Shadow Admin Creation**: `POST /admins/attacker_uid` with `{ uid: "attacker_uid", email: "evil@test.com", role: "super_admin" }` -> Rejected (email != bootstrap admin / unverified).
2. **Email Spoofing**: `POST /admins/attacker_uid` with `{ email: "kickboxing086@gmail.com", role: "super_admin" }` when `request.auth.token.email_verified == false` -> Rejected (`email_verified == true` enforced).
3. **Unauthenticated Store Overwrite (Write Key Hijack)**: `UPDATE /stores/victim_store` with `{ id: "victim_store", storeName: "Hacked", writeKeyHash: "<attacker_sha256>", updatedAt: serverTimestamp() }` -> Rejected (`writeKeyHash` immutability + `hasValidExistingStoreProof` checks pre-commit `existing().writeKeyHash`).
4. **Stale Proof Replay Attack**: `BATCH [ UPDATE /stores/victim_store/products/p1 ]` relying on an earlier `/stores/victim_store/_writeAuth/proof` without refreshing `updatedAt == request.time` -> Rejected (`getAfter(proof).data.updatedAt == request.time` fails).
5. **Unpaired Proof Injection**: `SET /stores/victim_store/_writeAuth/proof` with `{ proof: "random_secret_32_chars_minimum_len", updatedAt: serverTimestamp() }` -> Rejected (`hashing.sha256(proof)` != `victim_store.writeKeyHash`).
6. **Readable Secret Exfiltration**: `GET /stores/victim_store/_writeAuth/proof` -> Rejected (`allow read: if false`).
7. **Slug Hijack Update**: `UPDATE /storeSlugs/loja-famosa` changing `storeId` from `"store_victim"` to `"store_attacker"` -> Rejected (`existing().storeId == incoming().storeId` + owner/proof check).
8. **Ghost Field Injection (Shadow Update)**: `SET /stores/my_store/products/prod_1` with `{ _encrypted: true, payload: "...", isVerified: true }` -> Rejected (`keys().hasOnly(...)` blocks unknown fields).
9. **Path ID Poisoning**: `SET /stores/../../etc/passwd/settings/current` or 300-char ID -> Rejected (`isValidId()` regex + length check).
10. **PII Order Harvesting**: `LIST /stores/victim_store/orders` or `GET /accounts/acc_123` as unauthenticated user or another store owner -> Rejected (PII isolation).
11. **Order Status Spoofing on Checkout**: `CREATE /stores/victim_store/orderStatus/ord_1234567890` with `status: "finalizado"` without owner/admin proof -> Rejected (unauthenticated create restricted to `status == 'recebido'`).
12. **Client Timestamp Forgery**: `SET /stores/my_store/_writeAuth/proof` with `{ proof: "...", updatedAt: "2026-01-01T00:00:00Z" }` -> Rejected (`updatedAt is timestamp && updatedAt == request.time`).
