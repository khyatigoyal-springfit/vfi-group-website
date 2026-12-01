'use strict';
// fillDefaults(content, schema, defaults): returns a NEW content document in which everything the schema describes but the
// stored content lacks is added (CMS-IMAGES.md section 1.4). Pure and idempotent; existing values are never overwritten;
// unknown keys are kept untouched (validation reports them). Used on every read of draft/published content so documents saved
// before a schema addition (new section, new field) still validate and render.
//  - missing section / object key  -> copied from `defaults` when present there, else built empty from the schema
//  - missing field inside a list item -> field.default, else "" (text-like, select, focus), 0 (number), [] (stringList/list)
//  - missing top-level section absent from `defaults` too is left missing (validation decides whether it is required)

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype']);

function optionValues(field) {
  return (Array.isArray(field.options) ? field.options : []).map((o) => (o && typeof o === 'object' ? o.value : o));
}

/** The "empty" value for a schema field (its `default`, else by type). */
function emptyFor(field) {
  if (field.default !== undefined) return clone(field.default);
  switch (field.type) {
    case 'number': return typeof field.min === 'number' && field.min > 0 ? field.min : 0;
    case 'stringList': case 'list': return [];
    case 'object': return fillObject({}, field.fields || [], undefined);
    case 'select': { const o = optionValues(field); return o.includes('') || !o.length ? '' : o[0]; }
    default: return '';
  }
}

function fillField(field, value, def) {
  if (value === undefined || value === null) {
    if (def !== undefined && def !== null) return fillField(field, clone(def), undefined); // defaults may themselves predate the schema
    return emptyFor(field);
  }
  if (field.type === 'object' && isObj(value)) return fillObject(value, field.fields || [], isObj(def) ? def : undefined);
  if (field.type === 'list' && Array.isArray(value)) {
    return value.map((item) => (isObj(item) ? fillObject(item, field.fields || [], undefined) : item));
  }
  return value;
}

function fillObject(obj, fields, defs) {
  const out = {};
  for (const k of Object.keys(obj)) if (!FORBIDDEN.has(k)) out[k] = obj[k];
  for (const f of fields) {
    out[f.key] = fillField(f, obj[f.key], defs ? defs[f.key] : undefined);
  }
  // existing nested values were passed through fillField above; keep unknown keys as they were
  return out;
}

// Legacy upgrade: hotels used to be { names: [string] }; it is now { items: [{ name, logo }] }. Logos come from the default
// item with the same name (exact match), else "". The old `names` key is dropped.
function upgradeHotels(out, defs) {
  const h = out.hotels;
  if (!isObj(h) || Array.isArray(h.items) || !Array.isArray(h.names)) return;
  const dItems = isObj(defs.hotels) && Array.isArray(defs.hotels.items) ? defs.hotels.items : [];
  const logoOf = new Map();
  for (const d of dItems) if (isObj(d) && typeof d.name === 'string' && !logoOf.has(d.name)) logoOf.set(d.name, typeof d.logo === 'string' ? d.logo : '');
  const items = h.names.filter((n) => typeof n === 'string').map((n) => ({ name: n, logo: logoOf.get(n) || '' }));
  const next = {};
  for (const k of Object.keys(h)) if (k !== 'names') next[k] = h[k];
  next.items = items;
  out.hotels = next;
}

function fillDefaults(content, schema, defaults) {
  if (!isObj(content)) return content;
  const sections = schema && Array.isArray(schema.sections) ? schema.sections : [];
  const defs = isObj(defaults) ? defaults : {};
  const out = {};
  for (const k of Object.keys(content)) if (!FORBIDDEN.has(k)) out[k] = clone(content[k]);
  upgradeHotels(out, defs);
  for (const s of sections) {
    const field = { ...s, type: s.type || 'object' };
    const cur = out[s.key];
    if ((cur === undefined || cur === null) && (defs[s.key] === undefined || defs[s.key] === null)) continue;
    out[s.key] = fillField(field, cur, defs[s.key]);
  }
  return out;
}

module.exports = { fillDefaults, emptyFor };
