/* eslint-disable @typescript-eslint/no-explicit-any */
// SOLO PARA TESTS: una imitación en memoria del driver de MongoDB, con
// mingo para los filtros y las actualizaciones. Implementa lo que usa la
// app (find, insertOne, findOneAndUpdate…) y los índices únicos, que es lo
// que importa en los tests de concurrencia: un insert que repite una clave
// única falla con el código 11000, como en MongoDB.
import { Binary, ObjectId } from "mongodb";
import { aggregate, find, updateOne as mingoUpdate } from "mingo";

type Doc = Record<string, any>;
export type Data = Record<string, Doc[]>;
export interface Storage {
  load(): Data;
  save(data: Data): void;
}
/** Por colección, los índices únicos: cada uno, la lista de campos. */
export type Unique = Record<string, string[][]>;

const HEX = /^[0-9a-f]{24}$/;
// Sin instanceof: structuredClone devuelve objetos de otro "realm" (en Jest,
// cada archivo de test corre en su propio contexto) y instanceof fallaría.
const kind = (v: unknown) => Object.prototype.toString.call(v);
const isDate = (v: unknown) => kind(v) === "[object Date]";
const isRegExp = (v: unknown) => kind(v) === "[object RegExp]";
/** Una fecha de este contexto, venga de donde venga. */
const localDate = (v: unknown) => new Date((v as Date).getTime());
const ID_KEY = /(^_id$|Id$)/;

function norm(value: any): any {
  if (value instanceof ObjectId) return value.toHexString();
  if (value && value._bsontype === "Binary") return { __b64: Buffer.from(value.buffer).toString("base64") };
  if (isDate(value)) return localDate(value);
  if (isRegExp(value)) return value;
  if (Array.isArray(value)) return value.map(norm);
  if (value && typeof value === "object") {
    const out: Doc = {};
    for (const [k, v] of Object.entries(value)) out[k] = norm(v);
    return out;
  }
  return value;
}
// Al leer: ids de vuelta a ObjectId (el código usa .equals) y binarios a Binary.
function revive(value: any, key = ""): any {
  if (typeof value === "string" && HEX.test(value) && (ID_KEY.test(key) || key === "")) return new ObjectId(value);
  if (Array.isArray(value)) return value.map((v) => revive(v, /Ids$/.test(key) ? "x_id" : ""));
  if (isDate(value)) return localDate(value);
  if (value instanceof Binary) return value;
  if (value && typeof value === "object") {
    if (value.__b64 !== undefined) return new Binary(Buffer.from(value.__b64, "base64"));
    const out: Doc = {};
    for (const [k, v] of Object.entries(value)) out[k] = typeof v === "string" ? (HEX.test(v) && ID_KEY.test(k) ? new ObjectId(v) : v) : revive(v, k);
    return out;
  }
  return value;
}
const dupError = () => Object.assign(new Error("E11000 duplicate key"), { code: 11000 });

function matches(docs: Doc[], filter: Doc) {
  return find(docs, norm(filter)).all() as Doc[];
}
function applyUpdate(doc: Doc, update: Doc) {
  const { $setOnInsert, ...rest } = norm(update);
  void $setOnInsert;
  if (Object.keys(rest).length) mingoUpdate([doc], {}, rest as any);
}
function upsertDoc(filter: Doc, update: Doc): Doc {
  const doc: Doc = { _id: new ObjectId().toHexString() };
  for (const [k, v] of Object.entries(norm(filter))) if (!k.startsWith("$") && (typeof v !== "object" || v === null)) doc[k] = v;
  Object.assign(doc, norm(update.$setOnInsert ?? {}), norm(update.$set ?? {}));
  if (update.$inc) mingoUpdate([doc], {}, { $inc: norm(update.$inc) } as any);
  return doc;
}

function cursor(get: () => Doc[]) {
  let sortSpec: Doc | null = null;
  let lim = Infinity;
  const c: any = {
    sort(spec: Doc) { sortSpec = spec; return c; },
    limit(n: number) { lim = n; return c; },
    project() { return c; },
    collation() { return c; },
    async toArray() {
      let list = get();
      if (sortSpec) list = find(list, {}).sort(sortSpec as any).all() as Doc[];
      return revive(structuredClone(norm(list.slice(0, lim))));
    },
    async next() { return (await c.toArray())[0] ?? null; },
  };
  return c;
}

function collection(name: string, storage: Storage, unique: Unique) {
  const write = <T>(fn: (docs: Doc[]) => T): T => {
    const data = storage.load();
    data[name] ??= [];
    const result = fn(data[name]);
    storage.save(data);
    return result;
  };
  const read = () => storage.load()[name] ?? [];
  const dup = (docs: Doc[], doc: Doc, self?: Doc) =>
    (unique[name] ?? []).some((keys) => docs.some((d) => d !== self && keys.every((k) => String(d[k]) === String(doc[k]))));
  return {
    async createIndex() {},
    find(filter: Doc = {}) { return cursor(() => matches(read(), filter)); },
    async findOne(filter: Doc = {}) { return revive(structuredClone(norm(matches(read(), filter)[0] ?? null))); },
    async insertOne(doc: Doc) {
      return write((docs) => {
        const d = norm(doc);
        d._id ??= new ObjectId().toHexString();
        if (dup(docs, d)) throw dupError();
        docs.push(d);
        return { insertedId: new ObjectId(d._id) };
      });
    },
    async insertMany(list: Doc[]) {
      return write((docs) => {
        let duplicated = false;
        for (const doc of list) {
          const d = norm(doc);
          d._id ??= new ObjectId().toHexString();
          if (dup(docs, d)) duplicated = true;
          else docs.push(d);
        }
        if (duplicated) throw dupError();
        return { insertedCount: list.length };
      });
    },
    async updateOne(filter: Doc, update: Doc, options: Doc = {}) {
      return write((docs) => {
        const hit = matches(docs, filter)[0];
        if (!hit) {
          if (options.upsert) {
            const d = upsertDoc(filter, update);
            if (dup(docs, d)) throw dupError();
            docs.push(d);
            return { matchedCount: 0, modifiedCount: 0, upsertedCount: 1 };
          }
          return { matchedCount: 0, modifiedCount: 0, upsertedCount: 0 };
        }
        applyUpdate(hit, update);
        return { matchedCount: 1, modifiedCount: 1, upsertedCount: 0 };
      });
    },
    async updateMany(filter: Doc, update: Doc) {
      return write((docs) => {
        const hits = matches(docs, filter);
        hits.forEach((h) => applyUpdate(h, update));
        return { matchedCount: hits.length, modifiedCount: hits.length };
      });
    },
    async findOneAndUpdate(filter: Doc, update: Doc, options: Doc = {}) {
      return write((docs) => {
        let hits = matches(docs, filter);
        if (options.sort) hits = find(hits, {}).sort(options.sort).all() as Doc[];
        const hit = hits[0];
        if (!hit) {
          if (!options.upsert) return null;
          const d = upsertDoc(filter, update);
          docs.push(d);
          return options.returnDocument === "after" ? revive(structuredClone(norm(d))) : null;
        }
        const before = structuredClone(hit);
        applyUpdate(hit, update);
        if (dup(docs, hit, hit)) { Object.assign(hit, before); throw dupError(); }
        return revive(structuredClone(norm(options.returnDocument === "after" ? hit : before)));
      });
    },
    async findOneAndDelete(filter: Doc) {
      return write((docs) => {
        const hit = matches(docs, filter)[0];
        if (!hit) return null;
        docs.splice(docs.indexOf(hit), 1);
        return revive(structuredClone(norm(hit)));
      });
    },
    async deleteOne(filter: Doc) {
      return write((docs) => {
        const hit = matches(docs, filter)[0];
        if (!hit) return { deletedCount: 0 };
        docs.splice(docs.indexOf(hit), 1);
        return { deletedCount: 1 };
      });
    },
    async deleteMany(filter: Doc) {
      return write((docs) => {
        const hits = matches(docs, filter);
        for (const h of hits) docs.splice(docs.indexOf(h), 1);
        return { deletedCount: hits.length };
      });
    },
    async countDocuments(filter: Doc = {}) { return matches(read(), filter).length; },
    async distinct(field: string, filter: Doc = {}) {
      return [...new Set(matches(read(), filter).flatMap((d) => (Array.isArray(d[field]) ? d[field] : [d[field]])))];
    },
    aggregate(pipeline: Doc[]) {
      // Sin pasar por JSON: las fechas del $match tienen que seguir siendo fechas.
      const tz = (v: any): any =>
        v === "America/Argentina/Buenos_Aires" ? "-03:00" : Array.isArray(v) ? v.map(tz) : v && typeof v === "object" && !isDate(v) && !isRegExp(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, tz(x)])) : v;
      const p = tz(norm(pipeline));
      return { toArray: async () => revive(structuredClone(norm(aggregate(read(), p) as Doc[]))) };
    },
    async bulkWrite(ops: Doc[]) {
      let upsertedCount = 0;
      let matchedCount = 0;
      for (const op of ops) {
        const r = await this.updateOne(op.updateOne.filter, op.updateOne.update, { upsert: op.updateOne.upsert });
        upsertedCount += r.upsertedCount;
        matchedCount += r.matchedCount;
      }
      return { upsertedCount, matchedCount };
    },
  };
}

/** Una base en memoria: `db.collection(name)`, como el driver. */
export function memoryDb(unique: Unique, storage?: Storage) {
  let data: Data = {};
  const store = storage ?? { load: () => data, save: (d: Data) => (data = d) };
  return { collection: (name: string) => collection(name, store, unique) };
}
