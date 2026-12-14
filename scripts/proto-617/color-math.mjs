// PROTOTYPE (#617), throwaway: colour maths for scripts/proto-617/palette.mjs (CSS Color 4: lch to oklch, oklch to
// sRGB, WCAG contrast). Lives on prototype/617-colours only.
const mul = (m, v) => m.map((row) => row[0] * v[0] + row[1] * v[1] + row[2] * v[2]);
const D50 = [0.3457 / 0.3585, 1, (1 - 0.3457 - 0.3585) / 0.3585];
const D50_TO_D65 = [
  [0.955473421488075, -0.02309845494876471, 0.06325924320057072],
  [-0.0283697093338637, 1.0099953980813041, 0.021041441191917323],
  [0.012314014864481998, -0.020507649298898964, 1.330365926242124],
];
const XYZ_TO_LMS = [
  [0.819022437996703, 0.3619062600528904, -0.1288737815209879],
  [0.0329836539323885, 0.9292868615863434, 0.0361446663506424],
  [0.0481771893596242, 0.2642395317527308, 0.6335478284694309],
];
const LMS_TO_OKLAB = [
  [0.210454268309314, 0.7936177747023054, -0.0040720430116193],
  [1.9779985324311684, -2.42859224204858, 0.450593709617411],
  [0.0259040424655478, 0.7827717124575296, -0.8086757549230774],
];
const K = 24389 / 27;
const E = 216 / 24389;
function lchToOklch([L, C, H]) {
  const a = C * Math.cos((H * Math.PI) / 180);
  const b = C * Math.sin((H * Math.PI) / 180);
  const fy = (L + 16) / 116;
  const fx = fy + a / 500;
  const fz = fy - b / 200;
  const xyz50 = [
    (fx ** 3 > E ? fx ** 3 : (116 * fx - 16) / K) * D50[0],
    (L > K * E ? fy ** 3 : L / K) * D50[1],
    (fz ** 3 > E ? fz ** 3 : (116 * fz - 16) / K) * D50[2],
  ];
  const [l, m, s] = mul(XYZ_TO_LMS, mul(D50_TO_D65, xyz50)).map(Math.cbrt);
  const [ol, oa, ob] = mul(LMS_TO_OKLAB, [l, m, s]);
  const oc = Math.hypot(oa, ob);
  return [ol, oc, oc < 0.0004 ? 0 : ((Math.atan2(ob, oa) * 180) / Math.PI + 360) % 360];
}
function oklchToSrgb([L, C, H]) {
  const a = C * Math.cos((H * Math.PI) / 180);
  const b = C * Math.sin((H * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return lin.map((c) => {
    const v = Math.min(1, Math.max(0, c));
    return v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
  });
}
function srgbToOklch(rgb) {
  const lin = rgb.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const l = Math.cbrt(0.4122214708 * lin[0] + 0.5363325363 * lin[1] + 0.0514459929 * lin[2]);
  const m = Math.cbrt(0.2119034982 * lin[0] + 0.6806995451 * lin[1] + 0.1073969566 * lin[2]);
  const s = Math.cbrt(0.0883024619 * lin[0] + 0.2817188376 * lin[1] + 0.6299787005 * lin[2]);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const b = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(a, b), ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360];
}
const hexToRgb = (hex) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255);
const luminance = (rgb) =>
  rgb
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const round = (n, p) => Number(n.toFixed(p));
const css = ([L, C, H], alpha = 1) =>
  `oklch(${round(L, 3)} ${round(C, 3)} ${round(H, 1)}${alpha < 1 ? ` / ${round(alpha, 3)}` : ""})`;
const parseLch = (value) => {
  const m = value.match(/^lch\(([\d.]+)% ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)$/);
  if (!m) throw new Error(`Not a plain lch() colour: ${value}`);
  return { lch: [Number(m[1]), Number(m[2]), Number(m[3])], alpha: m[4] === undefined ? 1 : Number(m[4]) };
};

// Display P3 (Nikhil, 2026-12-14: Lane's people use recent MacBooks, so colours are fitted to P3, not sRGB).
const P3_TO_XYZ = [
  [0.4865709486482162, 0.26566769316909306, 0.1982172852343625],
  [0.2289745640697488, 0.6917385218365064, 0.079286914093745],
  [0, 0.04511338185890264, 1.043944368900976],
];
const XYZ_TO_P3 = [
  [2.493496911941425, -0.9313836179191239, -0.40271078445071684],
  [-0.8294889695615747, 1.7626640603183463, 0.023624685841943577],
  [0.03584583024378447, -0.07617238926804182, 0.9568845240076872],
];
const LMS_TO_XYZ = [
  [1.2268798758459243, -0.5578149944602171, 0.2813910456659647],
  [-0.0405757452148008, 1.112286803280317, -0.0717110580655164],
  [-0.0763729366746601, -0.4214933324022432, 1.5869240198367816],
];
const decode = (c) =>
  Math.sign(c) * (Math.abs(c) <= 0.04045 ? Math.abs(c) / 12.92 : ((Math.abs(c) + 0.055) / 1.055) ** 2.4);
const encode = (c) =>
  Math.sign(c) * (Math.abs(c) <= 0.0031308 ? 12.92 * Math.abs(c) : 1.055 * Math.abs(c) ** (1 / 2.4) - 0.055);
function p3ToOklch(rgb) {
  const [l, m, s] = mul(XYZ_TO_LMS, mul(P3_TO_XYZ, rgb.map(decode))).map(Math.cbrt);
  const [L, a, b] = mul(LMS_TO_OKLAB, [l, m, s]);
  const C = Math.hypot(a, b);
  return [L, C, C < 0.0004 ? 0 : ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360];
}
// Linear P3 channels, unclamped, so a value outside P3 shows as below 0 or above 1.
function oklchToLinearP3([L, C, H]) {
  const a = C * Math.cos((H * Math.PI) / 180);
  const b = C * Math.sin((H * Math.PI) / 180);
  const lms = [
    (L + 0.3963377774 * a + 0.2158037573 * b) ** 3,
    (L - 0.1055613458 * a - 0.0638541728 * b) ** 3,
    (L - 0.0894841775 * a - 1.291485548 * b) ** 3,
  ];
  return mul(XYZ_TO_P3, mul(LMS_TO_XYZ, lms));
}
const inP3 = (ok, tolerance = 0.0005) => oklchToLinearP3(ok).every((c) => c >= -tolerance && c <= 1 + tolerance);
// CSS Color 4 gamut mapping, simplified: keep lightness and hue, lower chroma until the colour fits P3.
function fitP3(ok) {
  if (inP3(ok)) return ok;
  let [lo, hi] = [0, ok[1]];
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (inP3([ok[0], mid, ok[2]])) lo = mid;
    else hi = mid;
  }
  return [ok[0], lo, ok[2]];
}
// Gamma-encoded P3 as the browser draws it (clamped), and WCAG contrast from its true luminance.
const oklchToP3 = (ok) => oklchToLinearP3(ok).map((c) => encode(Math.min(1, Math.max(0, c))));
const luminanceP3 = (rgb) => mul(P3_TO_XYZ, rgb.map(decode))[1];
const ratioP3 = (a, b) => {
  const [hi, lo] = [luminanceP3(a), luminanceP3(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

export { lchToOklch, oklchToSrgb, srgbToOklch, hexToRgb, ratio, round, css, parseLch };
export { p3ToOklch, inP3, fitP3, oklchToP3, ratioP3 };
