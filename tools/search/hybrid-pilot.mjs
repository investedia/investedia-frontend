import { createHash } from 'node:crypto';

// Include the exact input transformation and deployment revision in cache metadata.
export function embeddingKey(id, text, modelRevision, dimensions) {
  if (!id || !modelRevision || !Number.isInteger(dimensions) || dimensions < 1) {
    throw new Error('Invalid embedding identity');
  }
  return createHash('sha256').update(JSON.stringify([id, text, modelRevision, dimensions])).digest('hex');
}

// Both retrieval lanes supply canonical IDs already filtered using the same options.
// The lexical lane carries the canonical display fields when both contain a result.
export function fuse(lexical, semantic, { limit = 10, constant = 60 } = {}) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isFinite(constant) || constant <= 0) {
    throw new Error('Invalid fusion options');
  }
  const ranked = new Map();
  for (const [lane, rows] of [['lexical', lexical], ['semantic', semantic]]) {
    const seen = new Set();
    for (const row of rows) {
      if (typeof row.id !== 'string' || !row.id || seen.has(row.id)) continue;
      seen.add(row.id);
      const current = ranked.get(row.id) || { row, ranks: {}, score: 0 };
      current.ranks[lane] = seen.size;
      current.score += 1 / (constant + seen.size);
      ranked.set(row.id, current);
    }
  }
  return [...ranked.values()].sort((a, b) => b.score - a.score
    || (a.ranks.lexical ?? Infinity) - (b.ranks.lexical ?? Infinity)
    || a.ranks.semantic - b.ranks.semantic)
    .slice(0, limit).map(({ row, ranks, score }) => ({ ...row, ranks, fusion_score: score }));
}
