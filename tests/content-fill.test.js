'use strict';
// focus field validation, fillDefaults, and the backward-compatibility read paths (CMS-IMAGES.md 1.1, 1.4).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { setupEnv, boot, client, makeUser } = require('./_helpers');
setupEnv();
const { getStore } = require('../lib/store');
const defaults = require('../lib/content/defaults');
const { validate } = require('../lib/content/validate');
const { fillDefaults } = require('../lib/content/fill');

const FX = path.join(__dirname, 'fixtures');
const oldContent = require('./fixtures/content.json'); // pre-banners / pre-focus documents (what the live database holds)
const newSchema = require('./fixtures/schema-focus.json');
const newDefaults = require('./fixtures/content-focus.json');
const clone = (v) => JSON.parse(JSON.stringify(v));

// ---------------------------------------------------------------- focus field type
const fs1 = { sections: [{ key: 's', label: 'S', fields: [{ key: 'p', label: 'P', type: 'focus', image: 'img', device: 'desktop', default: '' }] }] };
const vf = (p) => validate({ s: p === undefined ? {} : { p } }, fs1);

test('focus: valid positions, empty and omitted are accepted', () => {
  for (const ok of ['50% 50%', '0% 0%', '100% 100%', '30% 70%', '5% 99%', '']) {
    const r = vf(ok); assert.equal(r.ok, true, ok); assert.equal(r.value.s.p, ok);
  }
  assert.equal(vf(undefined).ok, true);
  assert.equal(vf(' 10% 20% ').value.s.p, '10% 20%', 'trimmed');
});

test('focus: invalid values are rejected with the standard message', () => {
  for (const bad of ['50%', '50 50', '101% 0%', '0% 101%', '-1% 5%', '50%  50%', '50%,50%', 'left top', '5.5% 5%', '050% 5%', '5% 5% 5%', 5, null, {}, []]) {
    const r = vf(bad);
    if (bad === null) { assert.equal(r.ok, true, 'null = missing'); continue; }
    assert.equal(r.ok, false, JSON.stringify(bad));
    assert.ok(['Use a position like 50% 50%', 'Must be text'].includes(r.errors['s.p']), JSON.stringify(bad));
  }
  assert.equal(vf('150% 5%').errors['s.p'], 'Use a position like 50% 50%');
});

test('schema props image, device and default are accepted and ignored', () => {
  assert.equal(validate({ s: { p: '1% 2%' } }, fs1).ok, true);
});

// ---------------------------------------------------------------- fillDefaults unit tests
test('fillDefaults: missing section is copied from defaults; input is not mutated', () => {
  const input = clone(oldContent); const snap = clone(input);
  const out = fillDefaults(input, newSchema, newDefaults);
  assert.deepEqual(out.banners, newDefaults.banners);
  assert.notEqual(out.banners, newDefaults.banners, 'deep copy');
  assert.deepEqual(input, snap, 'pure');
  assert.ok(!('banners' in input));
});

test('fillDefaults: missing fields in list items get "" (or schema default), nested objects are filled too', () => {
  const out = fillDefaults(oldContent, newSchema, newDefaults);
  for (const h of out.hero) { assert.equal(h.imagePos, ''); assert.equal(h.imagePosMobile, ''); }
  for (const b of out.brands) { assert.equal(b.photo, ''); assert.equal(b.photoPosMobile, ''); }
  const schema = { sections: [{ key: 'l', type: 'list', fields: [
    { key: 't', type: 'text' }, { key: 'n', type: 'number' }, { key: 'tags', type: 'stringList' }, { key: 'sub', type: 'list', fields: [] },
    { key: 'sel', type: 'select', options: ['', 'a'] }, { key: 'd', type: 'text', default: 'dflt' }, { key: 'o', type: 'object', fields: [{ key: 'f', type: 'focus' }] }] }] };
  const f = fillDefaults({ l: [{}, { t: 'keep' }] }, schema, {});
  assert.deepEqual(f.l[0], { t: '', n: 0, tags: [], sub: [], sel: '', d: 'dflt', o: { f: '' } });
  assert.equal(f.l[1].t, 'keep');
  // missing object key inside an existing object comes from defaults
  const g = fillDefaults({ banners: { aboutHero: newDefaults.banners.aboutHero } }, newSchema, newDefaults);
  assert.deepEqual(g.banners.homeCta, newDefaults.banners.homeCta);
});

test('fillDefaults: never overwrites existing values (even empty ones), keeps unknown keys, is idempotent', () => {
  const c = clone(newDefaults);
  c.banners.aboutHero.image = ''; c.banners.aboutHero.imagePos = '1% 2%'; c.hero[0].imagePos = '9% 9%'; c.extra = { x: 1 }; c.settings.tagline = '';
  const out = fillDefaults(c, newSchema, newDefaults);
  assert.deepEqual(out, c);
  const once = fillDefaults(oldContent, newSchema, newDefaults);
  assert.deepEqual(fillDefaults(once, newSchema, newDefaults), once);
  assert.equal(validate(once, newSchema).ok, true, JSON.stringify(validate(once, newSchema).errors));
});

// ---------------------------------------------------------------- API: stored content predates the schema
let srv; let store; let ed; let admin;
test.before(async () => {
  defaults.setPaths({ content: path.join(FX, 'content.json'), schema: path.join(FX, 'schema.json') });
  srv = await boot(); store = getStore();
  await store.getContentState(); // seeds revision #1 from the OLD fixture (no banners, no focus fields)
  defaults.setPaths({ content: path.join(FX, 'content-focus.json'), schema: path.join(FX, 'schema-focus.json') });
  const mk = async (role, name) => { const u = await makeUser(store, { email: `${name}@example.com`, role, name }); const c = client(srv.base); assert.equal((await c.login(u.email)).status, 200); return c; };
  ed = await mk('editor', 'Eve'); admin = await mk('admin', 'Ann');
});
test.after(async () => { await srv.close(); defaults.setPaths(null); });

test('stored content really lacks banners (sanity)', async () => {
  const st = await store.getContentState();
  assert.ok(!('banners' in st.draft) && !('imagePos' in st.draft.hero[0]));
});

test('GET /api/content returns published content filled; ETag is computed on the filled output', async () => {
  const r = await fetch(srv.base + '/api/content');
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.deepEqual(j.banners, newDefaults.banners);
  assert.equal(j.hero[0].imagePos, ''); assert.equal(j.hero[0].imagePosMobile, '');
  assert.equal(validate(j, newSchema).ok, true);
  const etag = r.headers.get('etag');
  assert.equal((await fetch(srv.base + '/api/content', { headers: { 'if-none-match': etag } })).status, 304);
});

test('admin GET content: filled draft that validates, with nothing flagged as changed', async () => {
  const j = await (await ed.get('/api/admin/content')).json();
  assert.deepEqual(j.draft.banners, newDefaults.banners);
  assert.equal(validate(j.draft, newSchema).ok, true);
  assert.equal(j.hasUnpublished, false);
  assert.deepEqual(j.changed_sections, []);
  const d = await (await ed.get('/api/content?draft=1')).json();
  assert.deepEqual(d.banners, newDefaults.banners);
});

test('an untouched legacy draft is not publishable (filling alone is not a change)', async () => {
  const pb = await ed.post('/api/admin/publish', { note: 'again' });
  assert.equal(pb.status, 409);
  assert.equal((await pb.json()).code, 'nothing_to_publish');
});

test('saving the filled draft is accepted; editing a banner publishes and stores the filled version', async () => {
  const cur = await (await ed.get('/api/admin/content')).json();
  const draft = clone(cur.draft);
  draft.banners.aboutHero.imagePosMobile = '20% 80%';
  const put = await ed.put('/api/admin/content', { draft, base_updated_at: cur.draft_updated_at });
  assert.equal(put.status, 200);
  const pj = await put.json();
  assert.deepEqual(pj.changed_sections, ['banners']);
  const pb = await ed.post('/api/admin/publish', { note: 'banner', base_updated_at: pj.draft_updated_at });
  assert.equal(pb.status, 200, await pb.clone().text());
  const live = await (await fetch(srv.base + '/api/content')).json();
  assert.equal(live.banners.aboutHero.imagePosMobile, '20% 80%');
  const stored = (await store.getPublished()).data;
  assert.ok(stored.banners && 'imagePos' in stored.hero[0], 'stored revision is the filled version');
});

test('revision view is filled; rollback to the old revision without banners works and publishes a valid filled revision', async () => {
  const r = await (await ed.get('/api/admin/revision?id=1')).json();
  assert.equal(r.ok, true);
  assert.deepEqual(r.revision.data.banners, newDefaults.banners);
  assert.deepEqual(r.changed_sections, ['banners'], 'only the real difference, not the missing keys');
  const rb = await admin.post('/api/admin/rollback', { id: 1 });
  assert.equal(rb.status, 200, await rb.clone().text());
  const live = await (await fetch(srv.base + '/api/content')).json();
  assert.deepEqual(live.banners, newDefaults.banners);
  assert.equal(validate(live, newSchema).ok, true);
  const st = await store.getContentState();
  assert.deepEqual(st.draft, live);
  assert.ok('banners' in (await store.getPublished()).data, 'new revision stored filled');
});

// ---------------------------------------------------------------- hotels legacy upgrade (names -> items)
const realContent = require('../public/content/default.json');
const realSchema = require('../public/admin/content-schema.json');
test('fillDefaults: legacy hotels.names upgrades to items (default logo by exact name, "" for custom)', () => {
  const content = clone(realContent);
  content.hotels = { names: ['Taj Coromandel', 'My Custom Inn', 'The Lalit'] };
  const out = fillDefaults(content, realSchema, realContent);
  assert.equal('names' in out.hotels, false);
  assert.deepEqual(out.hotels.items, [
    { name: 'Taj Coromandel', logo: '/assets/img/hotels/taj.png', logoDark: '' },
    { name: 'My Custom Inn', logo: '', logoDark: '' },
    { name: 'The Lalit', logo: '/assets/img/hotels/lalit.png', logoDark: '' },
  ]);
  const v = validate(out, realSchema);
  assert.equal(v.ok, true, JSON.stringify(v.errors));
  assert.deepEqual(fillDefaults(out, realSchema, realContent).hotels, out.hotels, 'idempotent');
});

test('fillDefaults: existing hotels.items are left untouched', () => {
  const content = clone(realContent);
  content.hotels = { items: [{ name: 'Only One', logo: '' }] };
  const out = fillDefaults(content, realSchema, realContent);
  assert.deepEqual(out.hotels.items, [{ name: 'Only One', logo: '', logoDark: '' }]); // only the new optional field is added
});

test('logoDark: real schema has it on brands and hotels items; defaults carry ""; old items without it are filled and validate', () => {
  const schema = require('../public/admin/content-schema.json');
  const real = require('../public/content/default.json');
  for (const sec of ['brands', 'hotels']) {
    const items = schema.sections.find((s) => s.key === sec).fields.find((f) => f.key === 'items');
    const ld = items.fields.find((f) => f.key === 'logoDark');
    assert.ok(ld && ld.type === 'image' && !ld.required, sec);
    assert.equal(ld.default, '');
    for (const it of real[sec].items) assert.equal(it.logoDark, '', sec);
  }
  const old = clone(real);
  for (const sec of ['brands', 'hotels']) for (const it of old[sec].items) delete it.logoDark;
  const filled = fillDefaults(old, schema, real);
  for (const sec of ['brands', 'hotels']) for (const it of filled[sec].items) assert.equal(it.logoDark, '');
  assert.equal(validate(filled, schema).ok, true);
  const set = clone(real); set.brands.items[0].logoDark = '/assets/img/logo-ivory.png';
  assert.equal(validate(set, schema).ok, true);
  set.brands.items[0].logoDark = 'https://evil.example/x.png';
  assert.equal(validate(set, schema).ok, false);
});
