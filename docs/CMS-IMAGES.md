# CMS images: editable banners + desktop/mobile focal points (lead engineer spec)

Owner request: "some banners can't be changed from the admin panel — add them; some pictures look fine on
desktop but can't be aligned on mobile — fix it."

## 1. Contract (shared by Site, Backend and Admin engineers)

### 1.1 New schema field type `focus`
- Value: string `"X% Y%"` with integers 0–100 (e.g. `"50% 50%"`, `"30% 70%"`), or `""` = "not set / use default".
- Schema props: `{ "key", "label", "type": "focus", "image": "<sibling image field key>", "device": "desktop"|"mobile", "help" }`.
- It always sits in the same object as the image field it belongs to.
- Naming: for an image field with key `K`, the focus fields are `KPos` (desktop + fallback) and `KPosMobile` (≤ 720 px).
  Example: `image` → `imagePos`, `imagePosMobile`.
- Validator: optional; `""` or `/^(100|[1-9]?\d)% (100|[1-9]?\d)%$/`.

### 1.2 New section `banners` ("Page banners & images")
Object with one entry per hard-coded image placement. Each entry is an object
`{ image, imagePos, imagePosMobile, alt }` (`alt`: text, optional, ≤ 160; empty = decorative).
Entries (keys): `aboutHero, manufacturingHero, productsHero, partnershipsHero, sustainabilityHero, careersHero,
conductHero, contactHero (optional, empty = no photo), homeStory, homeCta, aboutMission, foamImage, brandArchitecture`.
Defaults = the current images and current CSS positions (so nothing changes visually until an editor edits).
Site logos stay in code (brand identity; not a banner).

### 1.3 Focus fields added to existing image fields
`hero.slides[]` (image → imagePos/imagePosMobile; when set they override the old `imageFocus` select),
`brands.items[]` (image only, not logo), `capabilities.items[]`, `technologies.items[]`.
Not for logos/icons/menu previews.

### 1.4 Backward compatibility (live database already holds published content without these keys)
Backend `fillDefaults(content, schema, defaults)` runs on every read of draft and published content
(admin GET content, /api/content, revision view, publish/rollback validation):
- missing object keys → copied from `defaults` (public/content/default.json);
- missing fields inside list items → schema `default` if given, else `""` (text/url/image/focus/select),
  `0` (number), `[]` (stringList/list).
Never overwrites existing values. Result must validate against the schema.

## 2. Rendering (public site)
- Background images: element gets `style="--pos:<imagePos or default>; --pos-m:<imagePosMobile or imagePos or default>"`
  and the image URL as today (quoted + encoded via cssUrl). CSS: `background-position: var(--pos, center)` and
  under `@media (max-width:720px)` `background-position: var(--pos-m, var(--pos, center))`.
- `<img>` elements: same variables via `object-position`.
- An explicit editor value always wins over the built-in mobile rules (e.g. partnerships map band, soft-left-crop);
  built-in rules apply only when the field is empty.
- Values are validated server-side and must still be sanitised client-side (`/^\d{1,3}% \d{1,3}%$/` else ignore).

## 3. Admin UX
Image field with focus siblings shows, under the thumbnail, a "Position" panel:
- a larger preview of the image with a draggable/clickable focal point (crosshair) — tap/click sets X/Y;
- tabs or toggle "Desktop" / "Phone" choosing which field is being set;
- live crop previews: desktop banner (~16:6) and phone (~9:16) frames showing exactly what will be visible;
- "Reset" (sets field to "") and numeric readout; keyboard: arrow keys move the point by 1% (Shift = 10%).
- Works on touch (pointer events). Focus fields are NOT rendered as separate text inputs.

## 4. Separate phone picture (v2 — owner request: "upload 2 pictures, one for desktop, one for mobile")

### 4.1 Contract
- Every image field `K` that has focus siblings (§1.3 and all `banners` entries) also gets a sibling field
  `KMobile` of type `image`, `required: false`, schema prop `"mobileFor": "K"`, default `""`.
  Example: `image` → `imageMobile`. Label "Phone picture (optional)", help "Upload a portrait/tall version for
  phones. Leave empty to use the desktop picture."
- `imagePosMobile` now positions the phone picture when `imageMobile` is set, otherwise it positions the desktop
  picture on phones (unchanged behaviour). `imagePos` always applies to the desktop picture.
- No backend change is needed: `image` validation and `fillDefaults` already cover new optional fields.

### 4.2 Rendering (≤ 720 px uses the phone picture when set)
- Background elements: set `--img: url("…desktop…")` and, when present, `--img-m: url("…phone…")` plus `data-img-m`;
  CSS `background-image: var(--img)` and `@media (max-width:720px) { [data-img-m] { background-image: var(--img-m) } }`.
  URLs quoted + encoded via `cssUrl`, sanitised with `im()`.
- `<img>` elements: render a `<picture>` with `<source media="(max-width:720px)" srcset="…phone…">` when set.
- When a phone picture is set, built-in phone crop rules (map band, soft-left-crop) do not apply.

### 4.3 Admin UX
- The image field shows two picture slots side by side (stacked on phones): **Desktop picture** (required as today)
  and **Phone picture (optional)**, each with thumbnail, Choose from media library, Upload new, Clear.
- The Position panel's **Phone** tab positions the phone picture when set (its preview and the "Phone" crop frame use
  the phone picture), otherwise the desktop picture (as today). The Desktop tab is unchanged.
- Upload hint for the phone slot: "Best size: 1080 × 1920 (portrait) or 1080 × 1350".
