// v267 Sets a client Command's plan the way Studio does: through its fleet link, with its own FLEET_TOKEN.
// Plans: core, growth, multi (Multi-location); add-ons switch single features on (e.g. ["phone"]).
export async function setPlan(w, env, origin, tier, addons = []) {
  const r = await w.fetch(new Request(String(origin).replace(/\/$/, "") + "/api/v1/fleet/plan", { method: "POST", headers: { Authorization: "Bearer " + env.FLEET_TOKEN, "Content-Type": "application/json" }, body: JSON.stringify({ tier, addons }) }), env, { waitUntil() {} });
  if (!r.ok) throw new Error("setPlan failed: " + r.status + " " + (await r.text()).slice(0, 200));
  return r.json();
}
