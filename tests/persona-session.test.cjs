const test = require('node:test');
const assert = require('node:assert/strict');
const { harness } = require('./helpers/canonical-harness.cjs');

test('a pinned retired version keeps the same prompt while new sessions read the active version', async () => {
  const { load } = harness();
  const { loadPersonaPrompt } = load('lib/persona/persona-store.ts');
  let active = 'v1';
  let fail = false;
  const versions = new Set(['v1', 'v2']);
  const database = {
    from(table) {
      const filters = {};
      const query = {
        select: () => query, order: () => query, limit: () => query,
        eq(key, value) { filters[key] = value; return query; },
        then(resolve) {
          if (fail) return resolve({ error: new Error('database unavailable') });
          if (table === 'misaki_persona_versions') {
            const version = filters.version_code ?? active;
            return resolve({ data: versions.has(version) ? [{ id: version, version_code: version }] : [] });
          }
          if (table === 'misaki_prompt_modules') return resolve({ data: [{ content: '美咲 ' + filters.version_id }] });
          return resolve({ data: [] });
        },
      };
      return query;
    },
  };
  const prompt = versionCode => loadPersonaPrompt(database, 'user', 'chat', null, [], { database, versionCode });

  const original = await prompt(null);
  assert.equal(original.text, '美咲 v1');
  active = 'v2';
  assert.equal((await prompt('v1')).text, original.text);
  assert.equal((await prompt(null)).text, '美咲 v2');
  assert.equal((await prompt('missing')).versionCode, 'v2');

  fail = true;
  const fallback = await prompt(null);
  assert.equal(fallback.source, 'fallback');
  assert.equal(fallback.versionCode, null);
  assert.ok(fallback.text);
});

test('anonymous pins use their signed state and expire at the three-hour boundary', () => {
  const { load } = harness();
  const { activeTemporaryPersonaVersion } = load('lib/persona/persona-session.ts');
  const lastTurn = 100_000;
  const limit = 3 * 60 * 60 * 1000;
  const state = { personaLastTurnAt: lastTurn, personaVersionCode: 'v1' };
  assert.equal(activeTemporaryPersonaVersion(state, lastTurn + limit - 1), 'v1');
  assert.equal(activeTemporaryPersonaVersion(state, lastTurn + limit), null);
  assert.equal(activeTemporaryPersonaVersion(state, lastTurn - 1), null);
  assert.equal(activeTemporaryPersonaVersion({}, lastTurn), null);
});
