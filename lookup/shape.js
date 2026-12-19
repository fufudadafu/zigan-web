// ZIGAN offline recognizer. GPL-3.0, see GPL.txt.
// Additional hand-authored centre lines on a 100 x 100 square.
const extraInk = {
  '琺': [
    [[6,22],[29,21]], [[18,22],[18,74]], [[6,47],[29,45]], [[4,79],[31,70]],
    [[36,12],[46,21]], [[32,37],[43,44]], [[33,86],[46,59]],
    [[54,29],[89,27]], [[71,7],[71,52]], [[48,54],[96,52]],
    [[69,54],[51,86],[88,81]], [[77,68],[94,91]]
  ],
  '釐': [
    [[15,15],[48,14]], [[8,24],[51,23]], [[32,4],[31,43]], [[28,25],[10,40]], [[37,28],[48,36]],
    [[63,4],[52,25]], [[61,14],[94,12]], [[81,14],[72,29],[51,43]], [[60,20],[74,32],[94,41]],
    [[23,48],[90,47]], [[23,48],[21,77],[10,96]],
    [[33,55],[34,77]], [[33,55],[81,54],[80,76]], [[35,65],[79,64]], [[34,75],[80,74]],
    [[56,55],[56,93]], [[29,84],[86,83]], [[21,94],[95,93]]
  ],
  '櫺': [
    [[4,33],[29,31]], [[18,6],[17,96]], [[16,37],[4,69]], [[19,42],[29,56]],
    [[36,11],[89,10]], [[34,23],[30,36]], [[34,23],[96,21],[91,34]], [[63,12],[63,59]],
    [[39,33],[52,39]], [[38,46],[52,52]], [[71,33],[84,39]], [[71,46],[84,52]],
    ...[30,53,76].flatMap(x => [[[x,65],[x+1,91]],[[x,65],[x+17,64],[x+16,90]],[[x+1,89],[x+16,88]]])
  ],
  '蹟': [
    [[9,16],[10,40]], [[9,16],[33,15],[32,39]], [[10,38],[32,37]], [[23,38],[22,80]],
    [[23,56],[36,54]], [[9,52],[10,85]], [[4,88],[37,75]],
    [[44,15],[91,14]], [[48,26],[87,25]], [[66,5],[66,36]], [[38,37],[97,35]],
    [[48,45],[49,80]], [[48,45],[86,44],[85,78]], [[49,56],[85,55]], [[49,67],[85,66]],
    [[49,78],[85,77]], [[59,82],[37,95]], [[74,82],[94,94]]
  ]
};

function analyze(strokes) {
  return new HanziLookup.AnalyzedCharacter(strokes.map(s => s.map(([x, y]) => [x * 256, y * 256])));
}

// HanziLookup's corner detection is sensitive to closely spaced samples.
// Keep endpoints and bends, and discard samples that only follow a segment.
function simplifyStroke(stroke, tolerance) {
  const last = stroke.length - 1;
  if (last < 2) return stroke;
  const keep = new Uint8Array(stroke.length);
  keep[0] = keep[last] = 1;
  const ranges = [[0, last]];
  while (ranges.length) {
    const [start, end] = ranges.pop();
    const [x, y] = stroke[start];
    const dx = stroke[end][0] - x, dy = stroke[end][1] - y;
    const lengthSquared = dx * dx + dy * dy;
    let maxDistance = tolerance * tolerance;
    let split = -1;
    for (let i = start + 1; i < end; i++) {
      const [px, py] = stroke[i];
      const ratio = lengthSquared ? ((px - x) * dx + (py - y) * dy) / lengthSquared : 0;
      const part = Math.max(0, Math.min(1, ratio));
      const distance = (px - x - part * dx) ** 2 + (py - y - part * dy) ** 2;
      if (distance > maxDistance) {
        maxDistance = distance;
        split = i;
      }
    }
    if (split !== -1) {
      keep[split] = 1;
      ranges.push([start, split], [split, end]);
    }
  }
  return stroke.filter((_, index) => keep[index]);
}

function prepareStrokes(strokes, span) {
  return strokes.map(stroke => {
    const [x, y] = stroke[0];
    if (stroke.some(([px, py]) => px !== x || py !== y)) return simplifyStroke(stroke, span * 0.012);
    // A tap used as a dot needs a tiny segment for the matcher.
    const nudge = span * 0.01;
    return [[x, y], [x + (x + nudge <= 1 ? nudge : -nudge), y]];
  });
}

function addExtra(data) {
  const bytes = Array.from(data.substrokes);
  for (const [char, ink] of Object.entries(extraInk)) {
    const input = analyze(ink.map(s => s.map(([x, y]) => [x/100, y/100])));
    data.chars.push([char, ink.length, input.subStrokeCount, bytes.length]);
    for (const stroke of input.analyzedStrokes) {
      for (const p of stroke.subStrokes) bytes.push(p.direction, p.length, p.centerX * 16 + p.centerY);
    }
  }
  data.substrokes = new Uint8Array(bytes);
}

// Render the direction and location of each segment into a small feature grid.
// Reversing the order or direction of strokes does not change this descriptor.
const GRID = 6, STRIDE = GRID * GRID * 4;
function describe(bytes, offset, count, dataSize = 0) {
  const vec = new Float32Array(STRIDE);
  // The MMAH centres occupy a smaller range than the pen input.
  const unit = offset < dataSize ? 9 : 15;
  let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
  for (let i = offset; i < offset + count*3; i += 3) {
    const a = bytes[i]*Math.PI/128;
    const half = bytes[i+1] / 360;
    const x = (bytes[i+2] >> 4) / unit, y = (bytes[i+2] & 15) / unit;
    const dx = Math.abs(Math.cos(a)*half), dy = Math.abs(Math.sin(a)*half);
    x0 = Math.min(x0,x-dx); x1 = Math.max(x1,x+dx);
    y0 = Math.min(y0,y-dy); y1 = Math.max(y1,y+dy);
  }
  const span = Math.max(x1-x0,y1-y0,0.1);
  for (let i = offset; i < offset + count * 3; i += 3) {
    const angle = bytes[i] * Math.PI / 128;
    const length = bytes[i + 1] / 180;
    const cx = (bytes[i + 2] >> 4) / unit, cy = (bytes[i + 2] & 15) / unit;
    const steps = Math.max(1, Math.ceil(length * 10));
    const axis = (bytes[i] % 128) / 32;
    for (let n = 0; n < steps; n++) {
      const t = ((n + 0.5) / steps - 0.5) * length;
      const x = Math.max(0, Math.min(GRID-1.001, (0.5 + (cx - (x0+x1)/2 + t * Math.cos(angle))/span) * (GRID-1)));
      const y = Math.max(0, Math.min(GRID-1.001, (0.5 + (cy - (y0+y1)/2 - t * Math.sin(angle))/span) * (GRID-1)));
      const ix = Math.floor(x), iy = Math.floor(y), a = Math.floor(axis);
      for (let k = 0; k < 2; k++) {
        const weight = Math.max(length, 0.035) / steps * (1 - Math.abs(axis-a-k));
        const slot = ((a + k) % 4 * GRID + iy) * GRID + ix;
        vec[slot] += weight * (ix+1-x) * (iy+1-y);
        vec[slot+1] += weight * (x-ix) * (iy+1-y);
        vec[slot+GRID] += weight * (ix+1-x) * (y-iy);
        vec[slot+GRID+1] += weight * (x-ix) * (y-iy);
      }
    }
  }
  let norm = 0;
  for (let i = 0; i < STRIDE; i++) norm += vec[i] * vec[i];
  if (norm > 0) for (let i = 0; i < STRIDE; i++) vec[i] /= Math.sqrt(norm);
  return vec;
}

// Two common pairs differ primarily in the relative widths of their bars.
// An equal pair is ambiguous even when the rest of the geometry scores well.
function compareBars(strokes, ranked) {
  const family = strokes.length === 5 ? '未末' : strokes.length === 3 ? '土士' : '';
  if (!family.includes(ranked[0]?.ch) || !family.includes(ranked[1]?.ch)) return;
  const bars = strokes.flatMap(s => {
    const [x,y] = s[0], [endX,endY] = s[s.length-1];
    const length = Math.abs(endX-x);
    return length > 0 && Math.abs(y-endY) < length * 0.28 ? [{length,y:(y+endY)/2}] : [];
  }).sort((a,b) => a.y-b.y);
  if (bars.length !== 2) return;
  const [a,b] = bars.map(bar => bar.length);
  if (Math.abs(a-b) < 0.15 * Math.max(a,b)) return false;
  const preferred = family[a < b ? 0 : 1];
  for (const result of ranked.slice(0,2)) if (result.ch === preferred) result.score += 0.045;
  ranked.sort((a,b)=>b.score-a.score);
}

function makeReader(data) {
  const dataSize = data.substrokes.length;
  addExtra(data);
  HanziLookup.data.mmah = data;
  const matcher = new HanziLookup.Matcher('mmah');
  const glyphs = data.chars.map(([char, strokes, segments, offset]) => ({
    char, strokes, segments, vec: describe(data.substrokes, offset, segments, dataSize),
  }));
  const inventory = glyphs.map(g => g.char).join('');
  const empty = { candidates: [], scores: [], clear: false };
  function read(raw, recheck) {
    const strokes = raw.filter(s => s.length > 0);
    const pts = strokes.flat();
    if (pts.length < 2 || strokes.length > 40) return empty;
    const xs = pts.map(p=>p[0]), ys = pts.map(p=>p[1]);
    const width = Math.max(...xs) - Math.min(...xs), height = Math.max(...ys) - Math.min(...ys);
    const span = Math.max(width, height);
    if (span < 0.085 || (strokes.length === 1 && span < 0.22)) return empty;
    const prepared = prepareStrokes(strokes, span);
    const input = analyze(prepared);
    const size = input.subStrokeCount;
    if (!size || size > HanziLookup.MAX_CHARACTER_SUB_STROKE_COUNT) return empty;
    const bytes = [];
    for (const stroke of input.analyzedStrokes) {
      for (const p of stroke.subStrokes) bytes.push(p.direction, p.length, p.centerX * 16 + p.centerY);
    }
    const vec = describe(bytes, 0, size);
    const ordered = new Map();
    matcher.match(input, 48, hits => {
      for (const hit of hits) if (hit.score > 0) ordered.set(hit.character, Math.min(1, hit.score / size));
    });
    const ranked = [];
    for (const g of glyphs) {
      const diff = Math.abs(g.strokes - strokes.length);
      if (diff > Math.max(2, g.strokes * 0.48)) continue;
      let visual = 0;
      for (let i = 0; i < STRIDE; i++) visual += vec[i] * g.vec[i];
      const sequence = ordered.get(g.char) || 0;
      const weight = recheck ? 0.33 : 0.66;
      const score = visual * (1-weight) + sequence * weight - 0.075 * diff / Math.max(3,g.strokes);
      if (score > 0.25) ranked.push({ch:g.char,score,visual,sequence});
    }
    ranked.sort((a,b) => b.score - a.score);
    const ambiguousBars = compareBars(strokes, ranked) === false;
    const top = ranked[0];
    if (!top) return empty;
    const gap = top.score - (ranked[1]?.score || 0);
    const clear = !ambiguousBars && top.score >= (recheck ? 0.74 : 0.68) && top.visual >= 0.54 && gap >= 0.018;
    return {candidates:ranked.slice(0,5).map(c=>c.ch), scores:ranked.slice(0,5).map(c=>c.score), clear};
  }
  return { inventory, read };
}
