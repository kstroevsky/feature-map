// The project's data the map's page reads, in the form the build writes beside the page.
//
// Bindings repeat their canvas, board and empty note in every record. In the data file each record that has exactly
// the usual fields becomes a short row over a table of boards, and the file restores the usual records as it loads,
// so the page still reads window.FEATURE_BIND as before. The build keeps the plain form whenever restoring the short
// one does not give back exactly the same JSON.

/** The fields of a usual binding record, in the order the build writes them. */
const USUAL = ["canvas", "board", "step", "label", "note", "tag", "order"];

/**
 * Restores packed bindings in place. Shipped inside the data file as written here, so it stays plain ES5.
 * @param {Record<string, any>} d
 * @returns {Record<string, any>}
 */
export function unpackBindings(d) {
  var boards = d.bindingBoards;
  if (!boards) return d;
  /** @type {Record<string, unknown[]>} */
  var out = {};
  Object.keys(d.bindings).forEach(function (id) {
    out[id] = d.bindings[id].map(function (/** @type {any} */ t) {
      if (!Array.isArray(t)) return t;
      /** @type {Record<string, unknown>} */
      var r = {
        canvas: boards[t[0]][0],
        board: boards[t[0]][1],
        step: t[1],
        label: t[2],
        note: "",
        tag: t[3],
        order: t[4],
      };
      var extra = t[5];
      if (extra)
        Object.keys(extra).forEach(function (k) {
          r[k] = extra[k];
        });
      return r;
    });
  });
  d.bindings = out;
  delete d.bindingBoards;
  return d;
}

/**
 * The page's binding data with its bindings packed, or as it is when packing would not round-trip.
 * @param {Record<string, any>} data JSON-safe: what the page would otherwise receive as it is
 * @returns {{ data: Record<string, any>, packed: boolean }}
 */
export function packBindings(data) {
  if (!data || !data.bindings) return { data, packed: false };
  // As the page will read it: keys whose value is undefined are gone, so they do not break the usual field order.
  data = JSON.parse(JSON.stringify(data));
  /** @type {Array<[unknown, unknown]>} */
  const boards = [];
  /** @type {Map<string, number>} */
  const index = new Map();
  /** @type {Record<string, unknown[]>} */
  const packed = {};
  for (const [id, list] of Object.entries(data.bindings)) {
    packed[id] = /** @type {Array<Record<string, unknown>>} */ (list).map(
      (b) => {
        const keys = Object.keys(b);
        if (
          keys.length < USUAL.length ||
          USUAL.some((k, i) => keys[i] !== k) ||
          b.note !== ""
        )
          return b;
        const key = JSON.stringify([b.canvas, b.board]);
        let at = index.get(key);
        if (at === undefined) {
          at = boards.length;
          boards.push([b.canvas, b.board]);
          index.set(key, at);
        }
        const row = [at, b.step, b.label, b.tag, b.order];
        if (keys.length > USUAL.length) {
          /** @type {Record<string, unknown>} */
          const extra = {};
          for (const k of keys.slice(USUAL.length)) extra[k] = b[k];
          row.push(extra);
        }
        return row;
      },
    );
  }
  /** @type {Record<string, any>} */
  const out = {};
  for (const [k, v] of Object.entries(data)) {
    if (k === "bindings") {
      out.bindingBoards = boards;
      out.bindings = packed;
    } else out[k] = v;
  }
  const plain = JSON.stringify(data);
  const restored = JSON.stringify(
    unpackBindings(JSON.parse(JSON.stringify(out))),
  );
  return restored === plain
    ? { data: out, packed: true }
    : { data, packed: false };
}
