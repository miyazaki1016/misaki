// External clock only; never call the production or Gemini API directly.
export default {
  async scheduled(controller, env) {
    const start = Date.parse(env.DIAGNOSTIC_START_UTC ?? "");
    const now = Date.now();
    const end = start + 72 * 3600_000;
    if (!Number.isFinite(start) || now < start || now >= end ||
        controller.scheduledTime < start || controller.scheduledTime >= end) return;
    if (!env.GITHUB_DISPATCH_TOKEN) throw new Error("Missing dispatch credential");
    const response = await fetch(
      "https://api.github.com/repos/miyazaki1016/misaki/actions/workflows/gemini-diagnostic-hourly.yml/dispatches",
      {method:"POST", redirect:"error", headers:{
        Authorization: "Bearer " + env.GITHUB_DISPATCH_TOKEN,
        Accept:"application/vnd.github+json",
        "Content-Type":"application/json",
        "User-Agent":"misaki-diagnostic-clock"
      }, body:JSON.stringify({ref:"main",inputs:{live_probe:"true"}})}
    );
    if (!response.ok) throw new Error("Dispatch rejected: HTTP " + response.status);
    console.log("Dispatch accepted; check GitHub job and artifact for measurement result.");
  }
};
