const { Alert } = require("../models/Research");
const openAlex = require("./openAlexService");
async function poll() {
  for (let i = 0; i < 15; i++) {
    const job = await Alert.findOneAndUpdate(
      { next: { $lte: new Date() } },
      { $set: { next: new Date(Date.now() + 3600000) } },
      { sort: { next: 1 } },
    );
    if (!job) break;
    const rows = await openAlex.fetchPublications(job.query, {
      maxResults: 15,
      fromYear: new Date().getFullYear() - 1,
    });
    if (!rows.length) continue;
    const items = rows.filter((x) => x.url && !job.seen.includes(x.url));
    await Alert.updateOne(
      { _id: job._id },
      {
        $set: {
          items: items.concat(job.items).slice(0, 12),
          fresh: items.length,
          seen: [...new Set([...items.map((x) => x.url), ...job.seen])].slice(
            0,
            500,
          ),
          checked: new Date(),
        },
      },
    );
  }
}
function start() {
  let busy = false;
  async function tick() {
    if (busy) return;
    busy = true;
    try {
      await poll();
    } catch {
      console.warn("Alert check deferred");
    } finally {
      busy = false;
    }
  }
  setInterval(tick, 60000).unref();
  tick();
}
module.exports = { start };
