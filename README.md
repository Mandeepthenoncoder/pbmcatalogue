# Pearls by Mangatrai: catalogue

Catalogue, stock and QR tags. Works on phone, iPad and computer.

**How pieces are organised**

1. **Design**: what it looks like, such as Butterfly 3. The app gives the number.
2. **Type**: pearl, colour, shape and size under a design. Each type has one QR code, such as `B3-A`.
3. **Bag**: which vendor sent it and how many. The same piece from another vendor only adds stock.

**Who does what**

- **Cataloger**: photo, "do we have this?", how many, tag.
- **Approver**: compares with the closest old piece, fixes, joins duplicates, sets the price. Nothing reaches stock or billing before this.
- **Admin**: also lists, vendors, people, stock corrections and the billing connection.

## Run it on a computer

Needs Docker, Node.js 24+ and the latest AWS CLI v2.

```bash
npm install
aws amplifygen3 local run
```

Photos go to `.photos/` locally, and matching uses a simple outline method.

## Deploy

```bash
aws amplifygen3 deploy                    # test link
aws amplifygen3 deploy --env production   # live link
```

The deployed app needs a private S3 bucket integration (`BUCKET_NAME`, `BUCKET_REGION`) for photos.
A Bedrock integration (`BEDROCK_REGION`) turns on stronger photo matching. Photos saved with one method
are not compared with photos saved with the other, so connect Bedrock before real cataloguing starts.

## Where things are

- `migrations/`: tables, access rules and the stock logic. Never edit an applied file; add a new one.
- `app/(app)/`: the screens. `lib/words.ts`: the words on the cataloger and approver screens, in plain English.
- `lib/fingerprint.ts`: photo matching. `lib/storage.ts`: photo files.
- `app/api/billing/`: what the billing software calls. Instructions are on the Billing screen.
