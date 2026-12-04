'use strict';
// Optional banner pictures for the Brands and Innovation heroes (same shape as contactHero).
// Live content saved before these keys existed must gain them from defaults and still validate.
const test = require('node:test');
const assert = require('node:assert/strict');
const schema = require('../public/admin/content-schema.json');
const defaults = require('../public/content/default.json');
const { validate } = require('../lib/content/validate');
const { fillDefaults } = require('../lib/content/fill');

const clone = (v) => JSON.parse(JSON.stringify(v));
const EMPTY = { image: '', imageMobile: '', imagePos: '', imagePosMobile: '', alt: '' };
const NEW_KEYS = ['brandsHero', 'innovationHero'];

test('defaults: brandsHero and innovationHero exist and are empty (no banner picture)', () => {
  for (const k of NEW_KEYS) assert.deepEqual(defaults.banners[k], EMPTY, k);
});

test('schema: new banner entries have the same fields as contactHero', () => {
  const sec = schema.sections.find((s) => s.key === 'banners');
  const fieldsOf = (key) => sec.fields.find((f) => f.key === key).fields.map((f) => f.key);
  const ref = fieldsOf('contactHero');
  for (const k of NEW_KEYS) assert.deepEqual(fieldsOf(k), ref, k);
  const img = sec.fields.find((f) => f.key === 'brandsHero').fields.find((f) => f.key === 'image');
  assert.match(img.help, /Leave empty for no banner picture/);
});

test('legacy content without the new keys is filled from defaults and validates', () => {
  const legacy = clone(defaults);
  for (const k of NEW_KEYS) delete legacy.banners[k];
  assert.equal(validate(legacy, schema).ok, true, 'legacy document (no keys) is not rejected by fill-less validation');
  const out = fillDefaults(legacy, schema, defaults);
  for (const k of NEW_KEYS) assert.deepEqual(out.banners[k], EMPTY, k);
  const r = validate(out, schema);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
});

test('a banner picture and focus points are accepted on the new entries', () => {
  const doc = clone(defaults);
  doc.banners.brandsHero.image = '/assets/img/story/springfit-life.jpg';
  doc.banners.brandsHero.imagePos = '30% 50%';
  doc.banners.innovationHero.image = '/assets/img/factory.jpg';
  doc.banners.innovationHero.imagePosMobile = '60% 40%';
  const r = validate(doc, schema);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
});
