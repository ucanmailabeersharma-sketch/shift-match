// Brings the painting to life. The graphics chip draws the picture about 60 times a second,
// and for every pixel the program below asks: which spot of the painting belongs here?
// Moving the answer a little bends the picture, so a man can swing his scythe without being
// cut out of the canvas. If the device can't do this, stage.js moves a still picture instead.

const ASPECT = 3800 / 2800; // the painting is wider than tall, so turning has to allow for it
const TAU = Math.PI * 2;

// Who moves. All places are fractions of the painting: 0,0 is the top left corner.
//   at: middle of the person   size: how far the movement reaches   foot: the point that stays put
//   turn: how far they sway (in radians)   grow: how much they swell (breathing)
//   every: seconds for one full movement   start: so they don't all move together
export const FIGURES = [
  { who: "bent reaper", at: [0.176, 0.818], size: [0.055, 0.105], foot: [0.187, 0.9], turn: 0.06, every: 3.4, start: 0.3 },
  { who: "man with the scythe", at: [0.228, 0.745], size: [0.062, 0.09], foot: [0.226, 0.808], turn: 0.1, every: 3.0, start: 0 },
  { who: "man with the jugs", at: [0.344, 0.7], size: [0.036, 0.08], foot: [0.344, 0.762], turn: 0.045, every: 2.6, start: 0.5 },
  { who: "sleeper", at: [0.588, 0.848], size: [0.05, 0.07], foot: [0.588, 0.87], grow: 0.05, every: 4.6, start: 0 },
  { who: "woman at the basket", at: [0.695, 0.845], size: [0.036, 0.07], foot: [0.692, 0.9], turn: 0.05, every: 4.1, start: 0.2 },
  { who: "man drinking", at: [0.72, 0.71], size: [0.034, 0.055], foot: [0.706, 0.758], turn: 0.085, every: 5.2, start: 0.6 },
  { who: "woman in the white scarf", at: [0.755, 0.75], size: [0.03, 0.052], foot: [0.757, 0.798], turn: 0.045, every: 3.7, start: 0.1 },
  { who: "man with the spoon", at: [0.82, 0.746], size: [0.032, 0.052], foot: [0.822, 0.792], turn: 0.055, every: 3.2, start: 0.7 },
  { who: "woman in the straw hat", at: [0.763, 0.82], size: [0.032, 0.062], foot: [0.763, 0.872], turn: 0.035, every: 4.8, start: 0.4 },
  { who: "boy with the bowl", at: [0.867, 0.852], size: [0.032, 0.062], foot: [0.868, 0.905], turn: 0.045, every: 3.9, start: 0.8 },
  { who: "woman tying wheat", at: [0.772, 0.634], size: [0.034, 0.055], foot: [0.764, 0.664], turn: 0.085, every: 3.6, start: 0.15 },
  { who: "person in the red vest", at: [0.804, 0.59], size: [0.028, 0.034], foot: [0.817, 0.602], turn: 0.09, every: 2.9, start: 0.55 },
  { who: "far mower", at: [0.676, 0.542], size: [0.026, 0.038], foot: [0.676, 0.568], turn: 0.1, every: 3.1, start: 0.35 },
];

// The pear that falls: where it hangs in the painting, and where it comes to rest.
export const PEAR = { branch: [0.4532, 0.128], ground: [0.492, 0.945] };

const LEAVES = 34;
const CHAFF = 46;

const PICTURE_CORNERS = `
attribute vec2 corner;
void main() { gl_Position = vec4(corner, 0.0, 1.0); }`;

const PICTURE = `
precision highp float;
#define FIGURES ${FIGURES.length}
uniform sampler2D painting;
uniform vec2 view;            // the screen, in real pixels
uniform vec4 place;           // where the painting is: left, top, width, height
uniform float time;
uniform vec4 spot[FIGURES];   // middle and reach of each person
uniform vec4 move[FIGURES];   // foot, turn now, growth now
uniform vec4 shade;           // how dark to make each side for the words: left, right, top, bottom
uniform vec2 mist;            // how much haze to put behind dark words: left, top
uniform vec4 pear;            // where it is, how far it has turned, how big it is
uniform vec4 around;          // at the end: where the painting that holds the small framed one is
uniform float rim;            // how wide the gold frame is, or 0 when there is no frame
uniform float night;          // how dark the painting around the frame is

const float ASPECT = ${ASPECT.toFixed(5)};
const vec2 BRANCH = vec2(${PEAR.branch.map((n) => n.toFixed(4)).join(", ")});

// 1 in the middle of an oval, fading to 0 at its edge
float oval(vec2 q, vec2 middle, vec2 reach) {
  vec2 d = (q - middle) / reach;
  float k = max(0.0, 1.0 - dot(d, d));
  return k * k * (3.0 - 2.0 * k);
}

vec2 turned(vec2 v, float a) {
  v.x *= ASPECT;
  v = vec2(v.x * cos(a) - v.y * sin(a), v.x * sin(a) + v.y * cos(a));
  v.x /= ASPECT;
  return v;
}

float light(vec3 c) { return dot(c, vec3(0.3, 0.59, 0.11)); }

// One of the two painted birds, flying. home is where Bruegel put it.
vec3 bird(vec3 under, vec2 q, vec2 home, float trip, float height) {
  float along = fract(trip);
  vec2 here = vec2(mix(0.0, 0.62, along), height + 0.03 * sin(along * 9.0));
  vec2 d = (q - here) / 1.5;
  d.y /= 0.45 + 0.55 * abs(sin(time * 5.0 + height * 90.0));
  vec3 feathers = texture2D(painting, home + d).rgb;
  float shape = step(dot(d / vec2(0.008, 0.0105), d / vec2(0.008, 0.0105)), 1.0) * smoothstep(0.40, 0.27, light(feathers));
  return mix(under, feathers * 0.8, shape * smoothstep(0.0, 0.1, along) * smoothstep(1.0, 0.85, along));
}

// The color of one spot of the living painting
vec3 alive(vec2 q) {
  vec2 s = q;

  // People sway from their feet. Someone asleep swells a little instead.
  for (int i = 0; i < FIGURES; i++) {
    float k = oval(q, spot[i].xy, spot[i].zw);
    if (k > 0.0) s = move[i].xy + turned(s - move[i].xy, -move[i].z * k) * (1.0 - move[i].w * k);
  }

  // Wind: waves run through the standing wheat, and the leaves shiver.
  float wheat = max(max(oval(q, vec2(0.09, 0.73), vec2(0.15, 0.17)), oval(q, vec2(0.50, 0.63), vec2(0.21, 0.13))), oval(q, vec2(0.22, 0.65), vec2(0.17, 0.08)));
  float gust = 0.6 * sin(q.x * 34.0 + q.y * 16.0 - time * 1.5) + 0.4 * sin(q.x * 67.0 - q.y * 25.0 - time * 2.4);
  s.x += wheat * gust * 0.0014;
  float leaves = oval(q, vec2(0.72, 0.15), vec2(0.42, 0.33));
  s += leaves * vec2(sin(q.y * 62.0 + time * 1.4 + 3.0 * sin(q.x * 37.0)), cos(q.x * 58.0 + time * 1.1)) * vec2(0.0013, 0.0010);
  // Light on the bay
  s.x += oval(q, vec2(0.37, 0.35), vec2(0.11, 0.022)) * sin(q.y * 1400.0 + time * 2.2) * 0.0007;

  // Where something has left its old place, show what is next to it instead.
  // (The last one is a pale blue dot in the sky, a mark on the museum's scan.)
  float gone = max(oval(q, vec2(0.108, 0.640), vec2(0.011, 0.014)), oval(q, vec2(0.131, 0.654), vec2(0.011, 0.014)));
  gone = max(gone, oval(q, vec2(0.028, 0.027), vec2(0.008, 0.011)));
  vec3 c = mix(texture2D(painting, s).rgb, texture2D(painting, s + vec2(0.0, 0.027)).rgb, smoothstep(0.0, 0.25, gone));
  float picked = smoothstep(0.0, 0.002, distance(pear.xy, BRANCH));
  c = mix(c, texture2D(painting, q + vec2(-0.006, 0.024)).rgb, picked * smoothstep(0.0, 0.3, oval(q, BRANCH, vec2(0.006, 0.0125))));

  // A patch of sun on the person in the tree, who is almost too dark to find
  c *= 1.0 + 1.1 * oval(q, vec2(0.9605, 0.336), vec2(0.02, 0.045)) * smoothstep(0.42, 0.2, light(c));

  // Gusts of light on the wheat, and slow cloud shadows over everything.
  c *= 1.0 + wheat * smoothstep(0.12, 0.35, c.r - c.b) * gust * 0.10;
  float cloud = sin(q.x * 3.1 - time * 0.11) + sin(q.y * 2.3 + q.x * 1.7 - time * 0.08);
  c *= 1.0 - 0.10 * smoothstep(0.3, 1.6, cloud);

  c = bird(c, q, vec2(0.108, 0.640), time / 24.0, 0.235);
  c = bird(c, q, vec2(0.131, 0.654), time / 24.0 - 0.07, 0.262);

  if (picked > 0.0) {
    vec2 d = turned(q - pear.xy, -pear.z) / pear.w;
    vec2 e = d / vec2(0.0037, 0.0082);
    vec3 skin = texture2D(painting, BRANCH + d).rgb;
    // Take only the pear: the sky around it is much paler, and the leaf beside it is bluer.
    float fruit = (1.0 - smoothstep(0.75, 1.0, dot(e, e))) * smoothstep(0.58, 0.46, light(skin)) * smoothstep(0.0, 0.04, skin.r - skin.b);
    // Up there it's gray with distance. It ripens on the way down, into the warm light of the field.
    vec3 ripe = vec3(0.95, 0.60, 0.24) * (0.25 + 1.25 * light(skin));
    c = mix(c, mix(skin, ripe, smoothstep(1.0, 1.7, pear.w)), fruit);
  }

  return c;
}

// A carved gold frame. d: how far out from the picture, 0 to 1. side: which of the four pieces.
vec3 gold(float d, vec2 side, vec2 screen) {
  float carve = 0.55 + 0.45 * sin(d * 9.5 + 0.6) * (1.0 - 0.4 * d);
  float lit = 0.78 + 0.30 * dot(side, vec2(-0.35, -0.94));
  float wear = 0.94 + 0.06 * sin(screen.x * 0.31) * sin(screen.y * 0.27) + 0.04 * sin(screen.x * 0.05 + screen.y * 0.07);
  vec3 c = mix(vec3(0.27, 0.17, 0.06), vec3(0.93, 0.74, 0.40), carve * lit * wear);
  c *= smoothstep(0.0, 0.07, d) * (1.0 - 0.45 * smoothstep(0.90, 1.0, d));
  return c;
}

void main() {
  vec2 screen = vec2(gl_FragCoord.x, view.y - gl_FragCoord.y);
  vec3 c;
  // The scan has a thin dark border, so the picture starts a little inside it.
  vec2 corner = place.xy + place.zw * 0.012;
  vec2 size = place.zw * 0.976;
  vec2 past = max(corner - screen, screen - corner - size);
  float out_ = max(past.x, past.y);
  if (rim <= 0.0 || out_ <= 0.0) {
    c = alive((screen - place.xy) / place.zw);
  } else if (out_ < rim) {
    vec2 side = past.x > past.y ? vec2(sign(screen.x - corner.x - size.x * 0.5), 0.0) : vec2(0.0, sign(screen.y - corner.y - size.y * 0.5));
    c = gold(out_ / rim, side, screen);
  } else {
    c = alive((screen - around.xy) / around.zw);
    c = mix(c, c * vec3(0.33, 0.30, 0.31), night);
    // the frame's soft shadow, falling a little downward
    vec2 low = screen - vec2(0.0, rim * 0.5);
    vec2 p2 = max(corner - low, low - corner - size);
    c *= 1.0 - 0.6 * night * exp(-max(0.0, length(max(p2, 0.0)) - rim) / (rim * 1.6));
  }

  // Darken the side the words are on, so white words can be read anywhere.
  vec2 at = screen / view;
  float dark = max(max(shade.x * smoothstep(0.60, 0.22, at.x), shade.y * smoothstep(0.42, 0.74, at.x)),
                   max(shade.z * smoothstep(0.56, 0.26, at.y), shade.w * smoothstep(0.46, 0.70, at.y)));
  c = mix(c, c * vec3(0.35, 0.33, 0.36), dark);
  // Dark words get a haze the color of the painting's own sky instead.
  float haze = max(mist.x * smoothstep(0.56, 0.24, at.x) * smoothstep(1.0, 0.62, at.y), mist.y * smoothstep(0.66, 0.42, at.y));
  c = mix(c, vec3(0.83, 0.78, 0.70), haze * 0.74);
  gl_FragColor = vec4(c, 1.0);
}`;

// Leaves that drift down and bits of wheat that fly up. Each dot works out its own path from
// four random numbers and the time, so nothing has to be stored.
const BITS_PLACES = `
attribute vec4 chance;
attribute float isLeaf;
uniform vec2 view;
uniform vec4 place;
uniform float time;
varying vec4 tint;
varying float angle;
varying float leaf;
void main() {
  leaf = isLeaf;
  vec2 q;
  float size;
  if (isLeaf > 0.5) {
    float life = fract(time / (11.0 + 9.0 * chance.x) + chance.y);
    q = vec2(0.37 + 0.6 * chance.z + 0.022 * sin(life * 17.0 + chance.w * 6.3) - 0.05 * life, mix(0.12 + 0.2 * chance.w, 0.95, life));
    size = 0.0050 + 0.0035 * chance.x;
    angle = life * 22.0 + chance.y * 6.3;
    tint = vec4(mix(vec3(0.30, 0.33, 0.17), vec3(0.62, 0.36, 0.13), chance.w), smoothstep(0.0, 0.08, life) * smoothstep(1.0, 0.9, life));
  } else {
    float life = fract(time / (3.5 + 3.0 * chance.x) + chance.y);
    q = vec2(0.17 + 0.16 * chance.z + 0.09 * life, 0.86 - 0.04 * chance.w - 0.17 * life * (1.2 - life) + 0.006 * sin(life * 20.0 + chance.w * 9.0));
    size = 0.0011 + 0.0012 * chance.x;
    angle = 0.0;
    tint = vec4(1.0, 0.86, 0.52, 0.75 * smoothstep(0.0, 0.2, life) * smoothstep(1.0, 0.6, life));
  }
  vec2 screen = (place.xy + q * place.zw) / view;
  gl_Position = vec4(screen.x * 2.0 - 1.0, 1.0 - screen.y * 2.0, 0.0, 1.0);
  gl_PointSize = max(2.0, size * place.z);
}`;

const BITS = `
precision mediump float;
varying vec4 tint;
varying float angle;
varying float leaf;
uniform float fade;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  d = vec2(d.x * cos(angle) - d.y * sin(angle), d.x * sin(angle) + d.y * cos(angle));
  // a leaf is the part two circles share; a bit of chaff is one soft dot
  float shape = leaf > 0.5
    ? (1.0 - smoothstep(0.50, 0.56, length(d - vec2(0.0, 0.34)))) * (1.0 - smoothstep(0.50, 0.56, length(d + vec2(0.0, 0.34))))
    : 1.0 - smoothstep(0.15, 0.5, length(d));
  float vein = leaf > 0.5 ? 1.0 - 0.25 * smoothstep(0.03, 0.0, abs(d.y)) : 1.0;
  gl_FragColor = vec4(tint.rgb * vein, tint.a * shape * fade);
}`;

function program(gl, vertex, fragment) {
  const made = gl.createProgram();
  for (const [type, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(made, shader);
  }
  gl.linkProgram(made);
  if (!gl.getProgramParameter(made, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(made));
  return { made, uniform: (name) => gl.getUniformLocation(made, name), attribute: (name) => gl.getAttribLocation(made, name) };
}

// Returns a function that draws one frame, or throws if this device can't.
export function wakePainting(canvas, image) {
  const look = { alpha: false, antialias: false, powerPreference: "high-performance" };
  const gl2 = canvas.getContext("webgl2", look);
  const gl = gl2 ?? canvas.getContext("webgl", look);
  if (!gl) throw new Error("No WebGL here.");
  if (gl.getParameter(gl.MAX_TEXTURE_SIZE) < image.naturalWidth) throw new Error("The painting is too big for this device.");

  const picture = program(gl, PICTURE_CORNERS, PICTURE);
  const bits = program(gl, BITS_PLACES, BITS);

  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl2 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  if (gl2) gl.generateMipmap(gl.TEXTURE_2D); // smaller copies, so the far view doesn't sparkle

  const corners = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, corners);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const dots = gl.createBuffer();
  const count = LEAVES + CHAFF;
  const numbers = new Float32Array(count * 5);
  for (let i = 0; i < count; i++) {
    for (let n = 0; n < 4; n++) numbers[i * 5 + n] = Math.random();
    numbers[i * 5 + 4] = i < LEAVES ? 1 : 0;
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, dots);
  gl.bufferData(gl.ARRAY_BUFFER, numbers, gl.STATIC_DRAW);

  gl.useProgram(picture.made);
  gl.uniform4fv(picture.uniform("spot"), FIGURES.flatMap(({ at, size }) => [...at, ...size]));
  const at = Object.fromEntries(["view", "place", "time", "move", "shade", "mist", "pear", "around", "rim", "night"].map((name) => [name, picture.uniform(name)]));
  const bitsAt = Object.fromEntries(["view", "place", "time", "fade"].map((name) => [name, bits.uniform(name)]));
  const corner = picture.attribute("corner");
  const chance = bits.attribute("chance");
  const isLeaf = bits.attribute("isLeaf");
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

  // place, width and height are in page pixels; sharpness is how many real pixels each one gets.
  // ending: null, or { around, rim, night } while the painting shrinks into its frame.
  return function draw({ time, place, width, height, sharpness, shade, mist, pear, ending }) {
    const [w, h] = [Math.round(width * sharpness), Math.round(height * sharpness)];
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
    gl.viewport(0, 0, w, h);
    const real = (p) => [p.left, p.top, p.width, p.height].map((n) => n * sharpness);
    const box = real(place);

    gl.useProgram(picture.made);
    gl.disable(gl.BLEND);
    gl.uniform2f(at.view, w, h);
    gl.uniform4fv(at.place, box);
    gl.uniform1f(at.time, time);
    gl.uniform4fv(at.shade, shade);
    gl.uniform2fv(at.mist, mist);
    gl.uniform4fv(at.pear, [pear.x, pear.y, pear.turn, pear.size]);
    gl.uniform4fv(at.around, ending ? real(ending.around) : box);
    gl.uniform1f(at.rim, ending ? ending.rim * sharpness : 0);
    gl.uniform1f(at.night, ending ? ending.night : 0);
    gl.uniform4fv(at.move, FIGURES.flatMap(({ foot, turn = 0, grow = 0, every, start }) => {
      const swing = Math.sin((time / every + start) * TAU);
      return [...foot, turn * swing, grow * swing];
    }));
    gl.bindBuffer(gl.ARRAY_BUFFER, corners);
    gl.enableVertexAttribArray(corner);
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.useProgram(bits.made);
    gl.enable(gl.BLEND);
    gl.uniform2f(bitsAt.view, w, h);
    // At the end the leaves stop falling in the small painting and start in the big one.
    const night = ending ? ending.night : 0;
    gl.uniform4fv(bitsAt.place, night > 0.5 ? real(ending.around) : box);
    gl.uniform1f(bitsAt.fade, Math.abs(1 - 2 * night));
    gl.uniform1f(bitsAt.time, time);
    gl.bindBuffer(gl.ARRAY_BUFFER, dots);
    gl.enableVertexAttribArray(chance);
    gl.vertexAttribPointer(chance, 4, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(isLeaf);
    gl.vertexAttribPointer(isLeaf, 1, gl.FLOAT, false, 20, 16);
    gl.drawArrays(gl.POINTS, 0, count);
    if (isLeaf !== corner && isLeaf !== 0) gl.disableVertexAttribArray(isLeaf);
  };
}
