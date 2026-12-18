const base = (process.env.PURELYMAIL_API_BASE || "https://purelymail.com").replace(/\/$/,"");
export async function pm(path, payload={}) {
  const token = process.env.PURELYMAIL_API_TOKEN;
  if (!token) throw new Error("Purelymail API token is not configured. Set PURELYMAIL_API_TOKEN in .env.");
  const res = await fetch(`${base}/api/v0/${path}`, {
    method:"POST",
    headers:{"Content-Type":"application/json","Purelymail-Api-Token":token},
    body:JSON.stringify(payload),
    signal:AbortSignal.timeout(20000)
  });
  const data = await res.json().catch(()=>({}));
  if (!res.ok || data.error || data.result?.error) {
    const msg = data.message || data.error?.message || data.result?.message || `Purelymail API returned HTTP ${res.status}`;
    throw new Error(msg);
  }
  return data.result ?? data;
}
export async function listUsers(){ return (await pm("listUser")).users || []; }
export async function listRoutes(){
  const r=await pm("listRoutingRules");
  return r.rules || r.routingRules || r.routes || [];
}
export function emailParts(email) {
  const [local, domain, ...rest] = String(email).trim().toLowerCase().split("@");
  if (!local || !domain || rest.length) throw new Error("Enter a valid email address.");
  return {local,domain};
}
