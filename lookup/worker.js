// Standalone HanziLookupJS worker. GPL-3.0, see GPL.txt.
// Input: {id, strokes} with each [x, y] in a unit square. Output: {id, candidates}.
importScripts('./hanzi.js');

const ready = fetch('./mmah.json').then(async response => {
  if (!response.ok) throw new Error('Missing dictionary');
  const data = await response.json();
  data.substrokes = HanziLookup.decodeCompact(data.substrokes);
  HanziLookup.data.mmah = data;
  return new HanziLookup.Matcher('mmah');
}).catch(() => null);

self.onmessage = async ({data: {id, strokes}}) => {
  const matcher = await ready;
  if (!matcher) return postMessage({id, unavailable: true});
  const candidates = [];
  try {
    const input = new HanziLookup.AnalyzedCharacter(strokes.map(s => s.map(([x,y]) => [256*x, 256*y])));
    if (input.analyzedStrokes.length && input.subStrokeCount > 0 &&
        input.subStrokeCount <= HanziLookup.MAX_CHARACTER_SUB_STROKE_COUNT) {
      matcher.match(input, 5, matches => {
        for (const hit of matches) {
          if (Number.isFinite(hit.score) && hit.score > 0) candidates.push(hit.character);
        }
      });
    }
  } catch {
    // Unusable strokes provide no supporting evidence.
  }
  postMessage({id, candidates});
};
