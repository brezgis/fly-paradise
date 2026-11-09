/* activity.js — connectome-constrained activity model (always running).
   The state machine supplies sensory/contextual drive; the published FlyWire
   region-to-region connection graph supplies cross-region propagation. The
   values bias behaviour and drive the hologram's glow. They are explicitly
   not measured firing rates. */
import { CONNECTOME } from './connectome.js';

export const REGION_ORDER = CONNECTOME.region_order;

export function createActivity() {
  const order = REGION_ORDER, n = order.length;
  const matrix = CONNECTOME.region_matrix;
  const I = Object.fromEntries(order.map((k, i) => [k, i]));
  const activity = {};
  for (const key of order) activity[key] = key === 'bg' ? 0.16 : 0.08;
  const desired = new Float32Array(n);
  const drive = { activity, escape: 0, groom: 0, feed: 0, locomotion: 0 };

  function step(dt, fly, io) {
    const authored = fly.activity || {};
    const nearMotion = io ? Math.min(1, io.cursorSpeed / 10) * Math.max(0, 1 - io.cursorDist / 7) : 0;
    for (let i = 0; i < n; i++) desired[i] = order[i] === 'bg' ? 0.12 : (authored[order[i]] || 0.05) * 0.72;
    desired[I.optic] += nearMotion * 0.65;
    desired[I.ammc] += io && io.petting ? 0.65 : 0;
    desired[I.sez] += fly.state === 'eat' || fly.state === 'drink' ? 0.75 : 0;
    for (let i = 0; i < n; i++) {
      const source = authored[order[i]] || activity[order[i]] || 0;
      for (let j = 0; j < n; j++) desired[j] += source * matrix[i * n + j] * 0.22;
    }
    const k = Math.min(1, dt * 5);
    for (let i = 0; i < n; i++) activity[order[i]] += (Math.min(1, desired[i]) - activity[order[i]]) * k;
    drive.escape = Math.min(1, nearMotion * 0.72 + activity.optic * 0.22 + activity.motor * 0.08);
    drive.groom = Math.min(1, activity.ammc * 0.65 + (io && io.petting ? 0.2 : 0));
    drive.feed = Math.min(1, activity.sez * 0.55 + activity.antennal * 0.2);
    drive.locomotion = Math.min(1, activity.cx * 0.5 + activity.motor * 0.5);
    return drive;
  }

  return { activity, step, connectome: CONNECTOME };
}
