/* flags.js — debug URL parameters (documented in README.md). */
export const params = new URLSearchParams(location.search);

const num = (key) => (params.has(key) ? parseFloat(params.get(key)) : null);

export const flags = {
  fast: params.has('fast'),          // speeds up hunger / thirst / sleep
  freeze: params.has('freeze'),      // holds Mel still
  pet: params.has('pet'),            // simulates petting
  wings: num('wings'),               // forced wing spread
  flap: num('flap'),                 // forced flap phase
  shot: params.has('shot'),          // no hints (screenshots)
};
