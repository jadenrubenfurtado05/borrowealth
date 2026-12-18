import { config } from "../config.js";

export async function aiCall(path, body) {
  let res;
  try {
    res = await fetch(`${config.aiUrl}${path}`, {
      method: body ? "POST" : "GET",
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    const e = new Error("The AI service isn't running. Start it: cd ai-service, then .venv\\Scripts\\python.exe -m uvicorn api:app --port 8000");
    e.status = 503;
    throw e;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = Array.isArray(data.detail) ? data.detail.map((d) => `${d.loc?.slice(-1)[0]}: ${d.msg}`).join("; ") : data.detail;
    const e = new Error(`AI service: ${detail || res.statusText}`);
    e.status = res.status === 422 ? 400 : 502;
    throw e;
  }
  return data;
}
