/**
 * الشخصية ثلاثية الأبعاد مرسومة بالـ ray marching (SDF) داخل fragment shader واحد،
 * فلا نحتاج مكتبة 3D ولا ملف موديل. الوحدة = 50px، والأصل منتصف الشخصية.
 */
export const AVATAR_VERTEX = `
attribute vec2 p;
void main() { gl_Position = vec4(p, 0.0, 1.0); }
`;

export const AVATAR_FRAGMENT = `
precision highp float;
uniform vec2 uRes;
uniform float uYaw, uPitch, uRoll, uBody, uLean, uBreath, uBlink, uMouth, uTalk, uListen, uSmile, uHurt;
uniform vec2 uLook;
uniform vec3 uHandL, uHandR;
uniform vec3 uRose, uWine, uSilver, uInk, uMarble;

mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }

vec3 headPos() { return vec3(0.0, 0.48 + 0.012 * uBreath, 0.0); }

float sphere(vec3 p, float r) { return length(p) - r; }
float ellipsoid(vec3 p, vec3 r) {
  float k0 = length(p / r), k1 = length(p / (r * r));
  return k0 * (k0 - 1.0) / k1;
}
float capsule(vec3 p, vec3 a, vec3 b, float r) {
  vec3 pa = p - a, ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)) - r;
}
vec2 add(vec2 a, float d, float m) { return d < a.x ? vec2(d, m) : a; }

// الجسم يميل من القدمين ويلتفّ قليلاً
vec3 bodySpace(vec3 p) {
  p.y += 0.95;
  p.xy *= rot(uLean);
  p.y -= 0.95;
  p.xz *= rot(uBody);
  return p;
}
vec3 headSpace(vec3 p) {
  vec3 q = bodySpace(p) - headPos();
  q.xy *= rot(uRoll);
  q.xz *= rot(uYaw);
  q.yz *= rot(uPitch);
  return q;
}

vec2 map(vec3 p) {
  vec3 b = bodySpace(p);
  vec3 h = headSpace(p);

  vec2 r = vec2(ellipsoid(h, vec3(0.63, 0.57, 0.55)), 1.0);

  // سماعة الرأس: قوس فوق الرأس، كوبان، وذراع الميكروفون
  float band = length(vec2(length(h.xy) - 0.64, h.z)) - 0.035;
  r = add(r, max(band, -h.y), 6.0);
  vec3 e = vec3(abs(h.x) - 0.66, h.y + 0.03, h.z);
  r = add(r, ellipsoid(e, vec3(0.1, 0.19, 0.16)), 6.0);
  r = add(r, capsule(h, vec3(-0.66, -0.14, 0.04), vec3(-0.5, -0.33, 0.38), 0.028), 6.0);
  r = add(r, capsule(h, vec3(-0.5, -0.33, 0.38), vec3(-0.34, -0.38, 0.5), 0.026), 6.0);
  r = add(r, sphere(h - vec3(-0.32, -0.39, 0.51), 0.062), 7.0);

  // الجذع يتنفس: يتسع قليلاً مع الشهيق
  float chest = 0.31 + 0.012 * uBreath;
  r = add(r, capsule(b, vec3(0.0, -0.2, 0.0), vec3(0.0, -0.42, 0.0), chest), 2.0);

  // الذراعان واليدان
  r = add(r, capsule(b, vec3(-0.28, -0.14, 0.0), uHandL, 0.108), 3.0);
  r = add(r, capsule(b, vec3(0.28, -0.14, 0.0), uHandR, 0.108), 3.0);
  r = add(r, sphere(b - uHandL, 0.145), 4.0);
  r = add(r, sphere(b - uHandR, 0.145), 4.0);

  // الرجلان والحذاء
  vec3 l = vec3(abs(b.x), b.y, b.z);
  r = add(r, capsule(l, vec3(0.16, -0.62, 0.0), vec3(0.18, -0.93, 0.0), 0.125), 3.0);
  r = add(r, ellipsoid(l - vec3(0.21, -1.0, 0.07), vec3(0.17, 0.095, 0.22)), 5.0);
  return r;
}

vec3 normalAt(vec3 p) {
  vec2 k = vec2(1.0, -1.0) * 0.006;
  return normalize(k.xyy * map(p + k.xyy).x + k.yyx * map(p + k.yyx).x +
                   k.yxy * map(p + k.yxy).x + k.xxx * map(p + k.xxx).x);
}

// تغطية ناعمة لرسم ملامح الوجه على سطح الرأس
float fill(float d) { return smoothstep(0.012, -0.012, d); }
float seg2(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}
float seg(vec2 p, float halfLen, float r) {
  p.y -= clamp(p.y, -halfLen, halfLen);
  return length(p) - r;
}

// انعكاس بيئة استوديو: سماء باردة من الأعلى وأرضية دافئة من الأسفل مع لوحة إضاءة
vec3 envMap(vec3 d) {
  vec3 sky = mix(vec3(0.75, 0.82, 1.0), vec3(1.0), smoothstep(0.0, 1.0, d.y));
  vec3 ground = vec3(0.55, 0.3, 0.38);
  vec3 c = mix(ground, sky, smoothstep(-0.35, 0.45, d.y));
  c += vec3(1.0, 0.96, 0.9) * smoothstep(0.82, 0.97, dot(d, normalize(vec3(-0.5, 0.65, 0.6)))) * 1.4;
  return c;
}

vec3 shade(vec3 p, vec3 rd, float m) {
  vec3 n = normalAt(p);
  vec3 b = bodySpace(p);
  vec3 h = headSpace(p);

  // ألوان الموقع مع رفع إشباع خفيف ليبقى الوجه حيّاً لا رمادياً
  vec3 deep = uWine * vec3(1.05, 0.8, 1.0);
  vec3 mid = uRose * vec3(1.15, 0.95, 1.2);
  vec3 lit = mix(uRose, vec3(1.0, 0.78, 0.9), 0.36);
  float up = clamp(n.y * 0.6 - n.x * 0.35 + n.z * 0.25 + 0.5, 0.0, 1.0);
  vec3 skin = up < 0.5 ? mix(deep, mid, up * 2.0) : mix(mid, lit, (up - 0.5) * 2.0);
  vec3 suit = mix(uInk * vec3(1.7, 1.2, 1.9), uWine * vec3(1.45, 0.95, 1.4), up);

  vec3 col = skin;
  float gloss = 0.7;
  float env = 0.17;
  float glow = 0.0;
  vec3 glowCol = vec3(1.0);

  if (m < 1.5) {
    // رأس لؤلؤي فاتح يبرز عليه وجه داكن لامع
    col = mix(skin, mix(uMarble, vec3(0.93, 0.84, 1.0), 0.45) * (0.7 + 0.35 * up), 0.62);
    gloss = 0.9;
    env = 0.2;
    if (h.z > 0.0) {
      vec2 f = h.xy;
      vec2 pf = (f - vec2(0.0, -0.06)) / vec2(0.5, 0.385);
      float plate = fill((pow(pow(abs(pf.x), 2.6) + pow(abs(pf.y), 2.6), 1.0 / 2.6) - 1.0) * 0.38);
      float rim = fill((abs(pow(pow(abs(pf.x), 2.6) + pow(abs(pf.y), 2.6), 1.0 / 2.6) - 1.04) - 0.035) * 0.38);
      vec3 screen = mix(vec3(0.05, 0.03, 0.13), vec3(0.16, 0.08, 0.3), smoothstep(-0.4, 0.3, f.y));
      col = mix(col, uSilver * 0.9, rim * (1.0 - plate));
      col = mix(col, screen, plate);
      gloss = mix(gloss, 1.0, plate);
      env = mix(env, 0.32, plate);
      glowCol = vec3(0.72, 0.95, 1.0);
      // وجنتان دافئتان
      float cheek = smoothstep(0.14, 0.0, length((vec2(abs(f.x), f.y) - vec2(0.37, -0.13)) * vec2(1.0, 1.5)));
      col = mix(col, vec3(1.0, 0.42, 0.6), cheek * (0.5 + 0.35 * uSmile) * (0.5 + 0.5 * plate));

      // العينان تنظران نحو المؤشر
      vec2 eye = vec2(f.x - (f.x < 0.0 ? -0.2 : 0.2) - uLook.x * 0.04, f.y - 0.01 - uLook.y * 0.03);
      eye.y /= max(uBlink, 0.08);
      float ed = seg(eye, 0.062 + 0.022 * uListen, 0.044 + 0.008 * uListen + 0.006 * uSmile);
      // عند الألم: عينان على شكل > <
      vec2 q = vec2((f.x < 0.0 ? 1.0 : -1.0) * eye.x, eye.y);
      float chev = min(seg2(q, vec2(-0.055, 0.065), vec2(0.045, 0.0)), seg2(q, vec2(-0.055, -0.065), vec2(0.045, 0.0))) - 0.02;
      ed = mix(ed, chev, uHurt);
      glow = fill(ed);
      // هالة زرقاء ناعمة حول العين تربط الشخصية بزر الصوت
      col += vec3(0.2, 0.55, 1.0) * smoothstep(0.13, 0.0, ed) * (1.0 - glow) * 0.5 * plate;

      vec2 mp = f - vec2(0.0, -0.215);
      float curve = 0.115 + 0.02 * uSmile;
      float smile = abs(length(mp - vec2(0.0, 0.085 + 0.01 * uSmile)) - curve) - 0.026;
      smile = max(smile, mp.y - 0.015);
      float open = (length(mp / vec2(0.095, 0.03 + 0.065 * uMouth)) - 1.0) * 0.045;
      float md = mix(smile, open, uTalk);
      float mouth = fill(md);
      // داخل الفم داكن وحوله شفة بيضاء أثناء الكلام
      col = mix(col, vec3(0.28, 0.04, 0.12), fill(md + 0.02) * uTalk);
      glow = max(glow, mouth * (1.0 - 0.0 * uTalk));
    }
  } else if (m < 2.5) {
    // بدلة بنفسجية داكنة تفصل الجسم عن الرأس الفاتح
    col = mix(suit, uRose * 0.8, 0.18 * smoothstep(0.5, 1.0, up));
    gloss = 0.45;
    env = 0.1;
    if (b.z > 0.0) {
      float v = max(abs(b.x) - (b.y + 0.27) * 0.62, -(b.y + 0.27));
      col = mix(col, uMarble, fill(v));
      vec2 bd = abs(b.xy - vec2(-0.13, -0.38)) - vec2(0.085, 0.045);
      col = mix(col, uSilver, fill(max(bd.x, bd.y)));
    }
  } else if (m < 3.5) {
    col = suit;
    gloss = 0.4;
    env = 0.08;
  } else if (m < 4.5) {
    col = mix(uSilver, vec3(1.0), 0.45 + 0.55 * up);
    gloss = 0.5;
    env = 0.14;
  } else if (m < 5.5) {
    col = mix(uInk, uWine, 0.5 * up) * 1.2;
    gloss = 1.0;
    env = 0.22;
  } else if (m < 6.5) {
    col = mix(uInk, uRose, 0.25 * up);
    gloss = 1.0;
    env = 0.26;
    // حلقة مضيئة على كوبي السماعة
    float ring = smoothstep(0.012, 0.0, abs(length(h.yz - vec2(-0.03, 0.0)) - 0.085));
    col += vec3(0.25, 0.75, 1.0) * ring * step(0.64, abs(h.x)) * 1.1;
  } else {
    col = mix(uSilver, vec3(1.0), 0.5);
    gloss = 1.0;
    env = 0.4;
  }

  vec3 key = normalize(vec3(-0.55, 0.75, 0.75));
  vec3 fill2 = normalize(vec3(0.8, 0.1, 0.5));
  float diff = clamp(dot(n, key) * 0.55 + 0.45, 0.0, 1.0);
  float side = clamp(dot(n, fill2) * 0.5 + 0.5, 0.0, 1.0);
  float ao = clamp(0.45 + 0.55 * map(p + n * 0.12).x / 0.12, 0.0, 1.0);
  float fres = pow(1.0 - max(dot(n, -rd), 0.0), 3.0);
  vec3 refl = reflect(rd, n);

  // الظلال دافئة (بنفسجية) لا رمادية، والضوء الجانبي أزرق خفيف
  vec3 ambient = mix(uWine * vec3(1.2, 0.7, 1.4), vec3(0.45, 0.5, 0.85), 0.35);
  vec3 outc = col * (0.34 + 0.8 * diff) * (0.5 + 0.5 * ao);
  outc += ambient * 0.16 * (1.0 - diff) * ao;
  outc += vec3(0.35, 0.5, 1.0) * col * side * 0.22;
  outc += envMap(refl) * (env * (0.45 + 0.75 * fres)) * gloss * ao;
  outc += vec3(pow(max(dot(refl, key), 0.0), 22.0)) * gloss * 0.55;
  outc += mix(uSilver, vec3(0.55, 0.75, 1.0), 0.55) * fres * (0.22 + 0.3 * clamp(n.x, 0.0, 1.0)) * ao;
  // تحويل خفيف للدرجات قبل الملامح المضيئة حتى تبقى العينان بيضاء ناصعة
  outc = outc / (1.0 + 0.14 * outc);
  outc = pow(outc, vec3(0.95));
  return mix(outc, glowCol, glow);
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y * 2.48;
  vec3 ro = vec3(0.0, 0.0, 6.0);
  vec3 rd = normalize(vec3(uv, 0.0) - ro);
  float px = 2.48 / uRes.y;

  float t = 4.8, best = 10.0, bestT = 4.8, mat = 0.0;
  bool hit = false;
  for (int i = 0; i < 70; i++) {
    vec2 d = map(ro + rd * t);
    if (d.x < best) { best = d.x; bestT = t; mat = d.y; }
    if (d.x < 0.002) { hit = true; break; }
    t += d.x * 0.85;
    if (t > 7.2) break;
  }

  // ظل أرضي ناعم تحت القدمين
  float sh = 0.4 * smoothstep(1.0, 0.0, length((uv - vec2(0.0, -1.13)) / vec2(0.6, 0.09)));
  vec4 under = vec4(uInk * sh, sh);

  float a = hit ? 1.0 : smoothstep(px * 1.6, 0.0, best);
  if (a <= 0.0) { gl_FragColor = under; return; }
  vec3 col = shade(ro + rd * (hit ? t : bestT), rd, mat);
  gl_FragColor = vec4(col * a, a) + under * (1.0 - a);
}
`;
