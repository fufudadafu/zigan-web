// Standalone offline recognition worker. GPL-3.0, see GPL.txt.
// Input contains ink only. No prompt, expected character or prior answers.
importScripts('./hanzi.js', './shape.js?v=3');

const ready = fetch('./mmah.json').then(async response => {
  if (!response.ok) throw new Error('Missing dictionary');
  const data = await response.json();
  if (data.chars.length !== 9507) throw new Error('Incomplete dictionary');
  data.substrokes = HanziLookup.decodeCompact(data.substrokes);
  return makeReader(data);
}).catch(() => null);

self.onmessage = async ({ data: { id, strokes, mode } }) => {
  const reader = await ready;
  if (!reader) return postMessage({ id, unavailable: true });
  try {
    if (mode === 'inventory') return postMessage({ id, inventory: reader.inventory });
    const result = reader.read(strokes, mode === 'recheck');
    postMessage({ id, ...result });
  } catch {
    postMessage({ id, unavailable: true });
  }
};
