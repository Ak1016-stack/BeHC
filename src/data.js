// Loading the frozen data file and turning one set into the slides a participant sees.

export const CONDITIONS = ['full', 'news_only'];
export const ORDERS = ['news_first', 'market_first'];

// Resolve a path inside public/ against the deploy base (works on GitHub Pages and Vercel).
export function asset(path) {
  if (!path) return '';
  if (/^https?:\/\//.test(path)) return path;
  return import.meta.env.BASE_URL + path.replace(/^\/+/, '');
}

export async function loadStories() {
  const res = await fetch(asset('data/stories-v1.json'), { cache: 'no-store' });
  if (!res.ok) throw new Error(`Could not load data file (${res.status})`);
  return res.json();
}

// Split a set's slides into its news block and market block, each in slide_order.
// The first market slide by slide_order is the main market the question refers to.
export function splitSlides(set) {
  const sorted = [...set.slides].sort((a, b) => a.slide_order - b.slide_order);
  return {
    news: sorted.filter((s) => !s.is_market),
    markets: sorted.filter((s) => s.is_market),
  };
}

export function mainMarket(set) {
  return splitSlides(set).markets[0] || null;
}

// Build the carousel for one set under one condition.
// The intro card always comes first; only the order of the two blocks changes.
export function buildSlides(set, condition, order = 'news_first') {
  const { news, markets } = splitSlides(set);
  const intro = { slide_id: `${set.set_id}-intro`, kind: 'intro', body_text: set.intro_text };
  let body;
  if (condition === 'news_only') body = news;
  // Saved sessions retain their original assignment and must still be renderable.
  else if (condition === 'market_only') body = markets;
  else body = order === 'market_first' ? [...markets, ...news] : [...news, ...markets];
  return [intro, ...body.map((s) => ({ ...s, kind: s.is_market ? 'market' : 'post' }))];
}

// ---- Seeded randomization (used for participant sessions) ----

// mulberry32: small, fast, reproducible pseudo-random generator.
export function rng(seed) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(list, rand) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Each participant sees every set once, in a shuffled order.
// Conditions rotate across sets so everyone gets a mix; the starting point comes from
// participantIndex (from the response store, for balance) or from the seed if absent.
export function assign(sets, seed, participantIndex) {
  const rand = rng(seed);
  const order = shuffle(sets, rand);
  const start = Number.isInteger(participantIndex)
    ? participantIndex % CONDITIONS.length
    : Math.floor(rand() * CONDITIONS.length);
  return order.map((set, i) => ({
    set_id: set.set_id,
    condition: CONDITIONS[(start + i) % CONDITIONS.length],
    order: rand() < 0.5 ? 'news_first' : 'market_first',
  }));
}
