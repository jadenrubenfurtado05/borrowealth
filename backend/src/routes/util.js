import { revertReason } from "../lib/chain.js";

/** Async route wrapper: turns thrown errors into JSON responses. */
export const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

/** zod parse that throws a 400 with the first readable message. */
export function parse(schema, data) {
  const r = schema.safeParse(data);
  if (!r.success) {
    const issue = r.error.issues[0];
    const field = issue.path.join(".");
    const err = new HttpError(400, issue.message);
    err.field = field;
    err.issues = r.error.issues.map((i) => ({ field: i.path.join("."), message: i.message }));
    throw err;
  }
  return r.data;
}

export function errorHandler(err, req, res, _next) {
  if (err.status && err.status < 500) {
    return res.status(err.status).json({ error: err.message, field: err.field, issues: err.issues });
  }
  // contract reverts arrive as ethers errors
  if (err.code === "CALL_EXCEPTION" || err.reason || err.shortMessage) {
    return res.status(400).json({ error: `Blockchain rejected the transaction: ${revertReason(err)}` });
  }
  if (err.status) return res.status(err.status).json({ error: err.message });
  console.error(err);
  res.status(500).json({ error: "Something went wrong on the server. Check the backend terminal for details." });
}
