// DynamoDB falsa en memoria para pruebas. Entiende solo lo que usan nuestras
// Lambdas: SET/REMOVE/ADD, condiciones attribute_(not_)exists, =, <, OR/AND,
// y Scan con FilterExpression simple. Guarda los items en formato DynamoDB.

export function createFakeDynamo() {
  const rows = new Map();

  const resolveName = (tok, names) => (tok.startsWith("#") ? names?.[tok] ?? tok : tok);
  const val = (tok, vals) => vals?.[tok];
  const eqAttr = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const numOf = (v) => (v?.N !== undefined ? Number(v.N) : NaN);

  function evalCond(expr, item, names, vals) {
    if (!expr) return true;
    const orParts = expr.split(/\s+OR\s+/);
    return orParts.some((part) => part.split(/\s+AND\s+/).every((c) => evalAtom(c.trim(), item, names, vals)));
  }
  function evalAtom(c, item, names, vals) {
    let m = c.match(/^attribute_not_exists\(([#\w]+)\)$/);
    if (m) return item?.[resolveName(m[1], names)] === undefined;
    m = c.match(/^attribute_exists\(([#\w]+)\)$/);
    if (m) return item?.[resolveName(m[1], names)] !== undefined;
    m = c.match(/^([#\w]+)\s*(=|<|<>)\s*(:\w+)$/);
    if (m) {
      const a = item?.[resolveName(m[1], names)];
      const b = val(m[3], vals);
      if (m[2] === "=") return a !== undefined && eqAttr(a, b);
      if (m[2] === "<>") return !eqAttr(a, b);
      return a !== undefined && numOf(a) < numOf(b);
    }
    throw new Error("Condición no soportada en el fake: " + c);
  }

  function applyUpdate(item, expr, names, vals) {
    const sections = expr.split(/\s+(?=(?:SET|REMOVE|ADD)\s)/);
    for (const sec of sections) {
      const [, kw, rest] = sec.match(/^(SET|REMOVE|ADD)\s+([\s\S]*)$/);
      const parts = rest.split(",").map((s) => s.trim()).filter(Boolean);
      for (const p of parts) {
        if (kw === "SET") {
          const [k, v] = p.split("=").map((s) => s.trim());
          item[resolveName(k, names)] = structuredClone(val(v, vals));
        } else if (kw === "REMOVE") {
          delete item[resolveName(p, names)];
        } else {
          const [k, v] = p.split(/\s+/);
          const name = resolveName(k, names);
          const cur = item[name]?.N !== undefined ? Number(item[name].N) : 0;
          item[name] = { N: String(cur + Number(val(v, vals).N)) };
        }
      }
    }
  }

  const condFail = () => {
    const e = new Error("The conditional request failed");
    e.name = "ConditionalCheckFailedException";
    throw e;
  };

  async function send(cmd) {
    const type = cmd.constructor.__fakeType;
    const p = cmd.input;
    if (type === "GetItem") {
      const r = rows.get(p.Key.user_id.S);
      return r ? { Item: structuredClone(r) } : {};
    }
    if (type === "PutItem") {
      const id = p.Item.user_id.S;
      if (!evalCond(p.ConditionExpression, rows.get(id), p.ExpressionAttributeNames, p.ExpressionAttributeValues)) condFail();
      rows.set(id, structuredClone(p.Item));
      return {};
    }
    if (type === "UpdateItem") {
      const id = p.Key.user_id.S;
      const cur = rows.get(id);
      if (!evalCond(p.ConditionExpression, cur, p.ExpressionAttributeNames, p.ExpressionAttributeValues)) condFail();
      const next = cur ? structuredClone(cur) : { user_id: { S: id } };
      applyUpdate(next, p.UpdateExpression, p.ExpressionAttributeNames, p.ExpressionAttributeValues);
      rows.set(id, next);
      return {};
    }
    if (type === "DeleteItem") {
      rows.delete(p.Key.user_id.S);
      return {};
    }
    if (type === "Scan") {
      const items = [...rows.values()].filter((it) => evalCond(p.FilterExpression, it, p.ExpressionAttributeNames, p.ExpressionAttributeValues));
      return { Items: structuredClone(items) };
    }
    throw new Error("Comando no soportado en el fake: " + type);
  }

  return { rows, send };
}

/** Exports falsos para mock.module("@aws-sdk/client-dynamodb"). */
export function fakeSdkExports(fake) {
  const mk = (name) => {
    const C = class { constructor(input) { this.input = input; } };
    C.__fakeType = name;
    Object.defineProperty(C, "name", { value: `${name}Command` });
    return C;
  };
  return {
    DynamoDBClient: class { send(cmd) { return fake.send(cmd); } },
    GetItemCommand: mk("GetItem"),
    PutItemCommand: mk("PutItem"),
    UpdateItemCommand: mk("UpdateItem"),
    DeleteItemCommand: mk("DeleteItem"),
    ScanCommand: mk("Scan"),
    QueryCommand: mk("Query"),
  };
}

/** Exports mínimos para mock.module("@aws-sdk/util-dynamodb"). */
export function fakeUtilExports() {
  const to = (v) => {
    if (v === null || v === undefined) return { NULL: true };
    if (typeof v === "boolean") return { BOOL: v };
    if (typeof v === "number") return { N: String(v) };
    if (typeof v === "string") return { S: v };
    if (Array.isArray(v)) return { L: v.map(to) };
    return { M: Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, to(x)])) };
  };
  const from = (a) => {
    if (a.S !== undefined) return a.S;
    if (a.N !== undefined) return Number(a.N);
    if (a.BOOL !== undefined) return a.BOOL;
    if (a.NULL) return null;
    if (a.L) return a.L.map(from);
    if (a.M) return Object.fromEntries(Object.entries(a.M).map(([k, x]) => [k, from(x)]));
    return undefined;
  };
  return {
    marshall: (o) => Object.fromEntries(Object.entries(o).filter(([, x]) => x !== undefined).map(([k, x]) => [k, to(x)])),
    unmarshall: (o) => Object.fromEntries(Object.entries(o).map(([k, x]) => [k, from(x)])),
  };
}
