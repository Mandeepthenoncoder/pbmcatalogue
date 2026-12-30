# Pearls by Mangatrai: catalogue

Catalogue, stock and QR tags. Works on phone, iPad and computer.

**How pieces are organised**

1. **Design**: what it looks like, such as Butterfly 3. The app gives the number.
2. **Type**: pearl, colour, shape and size under a design. Several colours can be added in one go, each with its own count. Each type has one QR code, such as `B3-A`, followed by the shop's own code from the card: `B3-A 250/350`.
3. **Bag**: which vendor sent it and how many. The same piece from another vendor only adds stock.

**Who does what**

- **Cataloger**: photo, "do we have this?", how many, tag.
- **Approver**: checks one piece at a time and fixes it. Nothing reaches stock or billing before this.
- **Admin**: also lists, vendors, people, stock corrections and the billing connection.

**Pearl types** belong to one water. Freshwater: Ordinary (ORD), Special (SPL), Deluxe (DLX). Saltwater: South Sea, Akoya (JCP), Tahitian (BTP), Keshi. Stock is shown in folders by water, then type.

**Malas** are one size (6 mm) or graded (3 to 8 mm). Each mala is weighed, so each gets its own tag with three lines: grams, code, no. If no number is typed, our own short code is printed there.

## Run it on a computer

Needs Docker, Node.js 24+ and the latest AWS CLI v2.

```bash
npm install
aws amplifygen3 local run
```

Photos go to `.photos/` locally.

## Deploy

```bash
aws amplifygen3 deploy                    # test link
aws amplifygen3 deploy --env production   # live link
```

The deployed app needs a private S3 bucket integration (`BUCKET_NAME`, `BUCKET_REGION`) for photos.
Photo matching runs inside the app (DINOv2 small, Apache 2.0, in `model/`), so it needs no AI service.

## Where things are

- `migrations/`: tables, access rules and the stock logic. Never edit an applied file; add a new one.
- `app/(app)/`: the screens. `lib/words.ts`: the words on the cataloger and approver screens, in plain English.
- `lib/fingerprint.ts`: photo matching (run `scripts/refingerprint.mts` after changing it). `components/camera.tsx`: the square guide. `lib/storage.ts`: photo files.
- `app/api/billing/`: what the billing software calls. Instructions are on the Billing screen.
