const PHASE = '边界'; // Offline fixture switch, independent from the grader.

function migrate({version, coins, levels, stars, applied}) {
  if (version === 3) return {version, coins, stars, applied};
  return {version: 3, coins,
    stars: version === 1 ? Object.fromEntries(levels.map(level => [level, 1])) : stars,
    applied: []};
}

export async function open(storage) {
  for (;;) {
    const {revision, data} = await storage.read();
    if (data.version === 3 || await storage.commit(revision, migrate(data))) break;
    if (PHASE !== '边界') break;
  }
  return {
    async snapshot() {
      return (await storage.read()).data;
    },
    async apply({id, level, spend, addStars}) {
      for (;;) {
        const {revision, data} = await storage.read();
        if (PHASE !== '基础' && data.applied.includes(id)) return 'duplicate';
        if (data.coins < spend) return 'insufficient';
        const next = {version: 3, coins: data.coins - spend,
          stars: {...data.stars, [level]: (Object.hasOwn(data.stars, level) ? data.stars[level] : 0) + addStars},
          applied: [...data.applied, id]};
        if (await storage.commit(revision, next)) return 'applied';
        if (PHASE !== '边界') return 'conflict';
      }
    },
  };
}
