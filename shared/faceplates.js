// NoDAW faceplate maps — shared across browser demos
export const A0 = 135, SWEEP = 270;
export const pt = (r, deg) => [50 + r * Math.cos((deg * Math.PI) / 180), 50 + r * Math.sin((deg * Math.PI) / 180)];
export function arc(r, a0, a1) {
  if (Math.abs(a1 - a0) < 0.05) return "";
  const [x0, y0] = pt(r, a0), [x1, y1] = pt(r, a1);
  const large = Math.abs(a1 - a0) > 180 ? 1 : 0;
  const sweep = a1 > a0 ? 1 : 0;
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 ${large} ${sweep} ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

export const FACEPLATES = {
  screw: {
    panels: [
      { title: "Screw", id: "screw", keys: [
        { k: "pitch", hero: true }, { k: "wow" }, { k: "wow_rate" }, { k: "flutter" }, { k: "lowpass" }
      ]},
      { title: "Tone & Space", id: "tone", keys: [
        { k: "bass" }, { k: "rev_mix" }, { k: "rev_decay" }, { k: "rev_size" }, { k: "rev_damp" }, { k: "rev_pre" }
      ]},
      { title: "Output", id: "out", keys: [
        { k: "in_gain" }, { k: "mix" }, { k: "out_gain" }, { k: "width" }, { k: "ceiling" }
      ], bools: ["limiter"] },
    ],
    chop: true,
  },
  racks: {
    panels: [
      { title: "Saturator", id: "sat", keys: [
        { k: "sat_drive" }, { k: "sat_tone" }, { k: "sat_mix" }
      ], choices: ["sat_curve"], bools: ["sat_on", "sat_auto"] },
      { title: "Spatial", id: "sp", keys: [
        { k: "sp_width" }, { k: "sp_haas" }, { k: "sp_pan" }, { k: "sp_mid" }, { k: "sp_side" }, { k: "sp_mono" }
      ], bools: ["sp_on"] },
      { title: "Reactor", id: "lim", keys: [
        { k: "lim_gain" }, { k: "lim_ceiling" }, { k: "lim_release" }
      ], bools: ["lim_on", "lim_adaptive"] },
      { title: "Master", id: "mst", keys: [
        { k: "in_gain" }, { k: "mix" }, { k: "out_gain" }
      ], choices: ["order"] },
    ],
    eqBands: true,
  },
  "harmonic-space": {
    panels: [
      { title: "Amp", id: "amp", keys: [{ k: "amp", hero: true }, { k: "sub" }, { k: "sub_freq" }] },
      { title: "Filters", id: "flt", keys: [{ k: "hpf" }, { k: "lpf" }] },
      { title: "Delay", id: "dly", keys: [
        { k: "dly_mix" }, { k: "dly_time" }, { k: "dly_fb" }, { k: "dly_tone" }
      ], bools: ["dly_pp"] },
      { title: "Reverb", id: "rev", keys: [
        { k: "rev_mix" }, { k: "rev_decay" }, { k: "rev_size" }, { k: "rev_pre" }, { k: "rev_damp" }
      ] },
      { title: "Flanger", id: "fl", keys: [
        { k: "fl_mix" }, { k: "fl_rate" }, { k: "fl_depth" }, { k: "fl_fb" }
      ] },
      { title: "Master", id: "mst", keys: [
        { k: "out_gain" }, { k: "mix" }, { k: "width" }
      ] },
    ],
  },
  "chronos-dynamic-eq": {
    panels: [
      { title: "Master", id: "mst", keys: [
        { k: "in_gain" }, { k: "dyn_amount", hero: true }, { k: "mix" }, { k: "out_gain" }
      ] },
    ],
    bandTabs: true,
  },
  "temporal-pitch-portal": {
    panels: [
      { title: "Portal", id: "portal", keys: [
        { k: "time", hero: true }, { k: "pitch", hero: true }, { k: "glide" }
      ], choices: ["warp_mode", "warp_sync"] },
      { title: "Drift", id: "drift", keys: [{ k: "drift" }, { k: "drift_rate" }] },
      { title: "Tone", id: "tone", keys: [{ k: "tone" }] },
      { title: "Echo", id: "echo", keys: [{ k: "echo_mix" }, { k: "echo_time" }, { k: "echo_fb" }] },
      { title: "Master", id: "mst", keys: [{ k: "out_gain" }, { k: "mix" }] },
    ],
  },
  "chronos-weaver": {
    panels: [
      { title: "Morph", id: "morph", keys: [
        { k: "morph", hero: true }, { k: "weave" }
      ], choices: ["morph_mode", "source"], bools: ["capture"] },
      { title: "Freeze", id: "frz", keys: [{ k: "sustain" }], bools: ["freeze"] },
      { title: "Cloud", id: "cloud", keys: [
        { k: "cloud" }, { k: "grain" }, { k: "density" }, { k: "scatter" }
      ] },
      { title: "LFO", id: "lfo", keys: [{ k: "lfo_depth" }], choices: ["lfo_sync", "lfo_shape"] },
      { title: "Master", id: "mst", keys: [{ k: "out_gain" }, { k: "mix" }] },
    ],
  },
};
