/* =========================================================
   MD SHAD ANSARI — cinematic enhancement layer (vanilla, no dependencies)
   - WebGL stage: aurora light, mouse-reactive particles, scroll-driven faceted 3D gem
   - Page wipe transition with liquid SVG displacement
   - Magnetic / tilt / spotlight / ripple micro-interactions, tooltips
   - Scroll-velocity warp blur + chromatic split, blur-to-focus reveals
   - Effects switch, reduced-motion + low-power fallbacks
   ========================================================= */
(function () {
  'use strict';

  var doc = document, root = doc.documentElement;
  var reduceMQ = matchMedia('(prefers-reduced-motion: reduce)');
  var coarse = matchMedia('(pointer: coarse)').matches;
  var TAU = Math.PI * 2;
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var smooth = function (t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

  /* ---------- user preference ---------- */
  var userOff = false;
  try { userOff = localStorage.getItem('fx-off') === '1'; } catch (e) {}
  var reduced = reduceMQ.matches;
  function fxOn() { return !userOff && !reduced; }
  function applyState() {
    root.classList.toggle('fx-off', !fxOn());
  }
  applyState();
  reduceMQ.addEventListener && reduceMQ.addEventListener('change', function (e) { reduced = e.matches; applyState(); stage && stage.kick(); });

  /* =========================================================
     1. WEBGL STAGE
     ========================================================= */
  var stage = null;

  var SECTIONS = [
    // key, selector, colour A, colour B, orb target {x,y,s,ex,a} (x/y in NDC, s = radius as fraction of viewport height)
    ['landing', '.landing-section', [.76, .64, 1.], [.98, .55, 1.], { x: .0, y: .0, s: .2, ex: .0, a: 0 }],
    ['about', '.about-section', [.76, .64, 1.], [.67, .26, 1.], { x: .66, y: .04, s: .30, ex: .10, a: .9 }],
    ['what', '.whatIDO', [.66, .48, 1.], [.98, .55, 1.], { x: -.02, y: .74, s: .17, ex: .55, a: .75 }],
    ['career', '.career-section', [.50, .25, 1.], [.76, .64, 1.], { x: -.90, y: .18, s: .22, ex: .20, a: .5 }],
    ['work', '.work-section', [.76, .64, 1.], [.98, .55, 1.], { x: .92, y: .50, s: .13, ex: .70, a: .4 }],
    ['tech', '.techstack', [.50, .25, 1.], [.98, .55, 1.], { x: -.78, y: -.46, s: .17, ex: .35, a: .6 }],
    ['contact', '.contact-section', [.98, .55, 1.], [.76, .64, 1.], { x: .60, y: .60, s: .24, ex: .0, a: .85 }]
  ];

  var VS_BG = 'attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0.,1.);}';
  var FS_BG = [
    'precision mediump float;varying vec2 v;',
    'uniform float t,asp,sc;uniform vec2 m;uniform vec3 c1,c2;uniform float lite;',
    'float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}',
    'float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);',
    ' return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}',
    'float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<3;i++){s+=a*n(p);p*=2.03;a*=.5;}return s;}',
    'void main(){',
    ' vec2 uv=vec2(v.x*asp,v.y);',
    ' float q=fbm(uv*1.3+vec2(t*.025,-sc*.35));',
    ' float r=fbm(uv*2.1+q*1.7+vec2(-t*.03,sc*.2));',
    ' vec3 col=mix(c1,c2,smoothstep(.25,.85,r));',
    ' float vig=smoothstep(1.25,.2,length(v-.5)*1.6);',
    ' float a=(.07+.17*pow(q,1.6))*vig*lite;',
    ' float d=length((v-m)*vec2(asp,1.));',
    ' a+=.12*exp(-d*d*9.)*lite;',
    ' a+=(h(gl_FragCoord.xy+fract(t))-.5)/200.*lite;a=max(a,0.);',
    ' gl_FragColor=vec4(col*a,a*.8);',
    '}'
  ].join('\n');

  var VS_PT = [
    'attribute vec4 s;uniform float t,asp,sc,dpr,vel;uniform vec2 m;varying float al;varying float hue;',
    'void main(){',
    ' float d=s.z;',
    ' float x=s.x+sin(t*(.08+s.w*.12)+s.w*40.)*.035*(.4+d);',
    ' float y=s.y+t*(.006+.016*d)+sc*(.18+.55*d);',
    ' y=mod(y+1.,2.)-1.;',
    ' vec2 pos=vec2(x,y);',
    ' vec2 df=(pos-m)*vec2(asp,1.);float dist=length(df);',
    ' pos+=normalize(df+1e-4)*smoothstep(.34,0.,dist)*.11*(.4+d)/vec2(asp,1.);',
    ' pos.y+=vel*.02*d;',
    ' gl_Position=vec4(pos,0.,1.);',
    ' float tw=.65+.35*sin(t*(.6+s.w*1.5)+s.w*30.);',
    ' gl_PointSize=(1.+2.6*d)*dpr*tw;',
    ' al=(.18+.55*d)*tw*(1.-smoothstep(.85,1.,abs(y)));hue=s.w;',
    '}'
  ].join('\n');
  var FS_PT = [
    'precision mediump float;varying float al;varying float hue;uniform vec3 c1,c2;uniform float lite;',
    'void main(){float r=length(gl_PointCoord-.5);float a=smoothstep(.5,.0,r)*al*lite;',
    ' vec3 c=mix(c1,c2,hue);gl_FragColor=vec4(c*a,a);}'
  ].join('\n');

  var VS_BU = [
    'attribute vec4 b;uniform float t,asp,dpr;varying float al;',
    'void main(){',
    ' float age=t-b.z;float life=1.7;',
    ' if(age<0.||age>life){gl_Position=vec4(2.,2.,0.,1.);gl_PointSize=0.;al=0.;return;}',
    ' float ang=b.w*6.2831853*7.31;float sp=.25+fract(b.w*13.7)*.75;',
    ' float k=1.-exp(-age*2.6);',
    ' vec2 dir=vec2(cos(ang),sin(ang));',
    ' vec2 pos=b.xy+dir*sp*k*.55/vec2(asp,1.);pos.y-=age*age*.05;',
    ' gl_Position=vec4(pos,0.,1.);',
    ' float f=1.-age/life;al=f*f;',
    ' gl_PointSize=(2.+5.*fract(b.w*7.7))*dpr*(.3+f);',
    '}'
  ].join('\n');
  var FS_BU = [
    'precision mediump float;varying float al;uniform vec3 c1,c2;',
    'void main(){float r=length(gl_PointCoord-.5);float a=smoothstep(.5,0.,r)*al;',
    ' vec3 c=mix(c1,vec3(1.),.35);gl_FragColor=vec4(c*a,a);}'
  ].join('\n');

  var VS_GEM = [
    'attribute vec3 p;attribute vec3 n;attribute vec2 r;',
    'uniform mat3 rot;uniform vec3 ctr;uniform float asp,ex;varying vec3 vn;varying float vr;',
    'void main(){',
    ' float k=ex*(.35+r.x*1.1);',
    ' vec3 q=p*1.+n*k;',
    ' q=rot*q;',
    ' vn=rot*n;vr=r.y;',
    ' float pe=1./(1.-q.z*.2);',
    ' vec2 xy=q.xy*pe*ctr.z;xy.x/=asp;',
    ' gl_Position=vec4(xy+ctr.xy,0.,1.);',
    '}'
  ].join('\n');
  var FS_GEM = [
    'precision mediump float;varying vec3 vn;varying float vr;uniform vec3 c1,c2;uniform float al,mode,hueSh;',
    'void main(){',
    ' vec3 N=normalize(vn);if(!gl_FrontFacing)N=-N;',
    ' float fres=pow(1.-abs(N.z),2.0);',
    ' vec3 L=normalize(vec3(-.45,.6,.65));',
    ' float dif=max(dot(N,L),0.);',
    ' vec3 H=normalize(L+vec3(0.,0.,1.));float sp=pow(max(dot(N,H),0.),38.);',
    ' vec3 irid=.5+.5*cos(6.2831853*(vec3(0.,.33,.67)+fres*.9+hueSh+vr*.15));',
    ' vec3 base=mix(c1,c2,vr);',
    ' vec3 col=base*(.22+.7*dif)+irid*fres*.45+vec3(1.)*sp*.5;',
    ' float a=(.08+.36*fres+.14*dif+.3*sp)*al;',
    ' if(mode>.5){col=mix(base,vec3(1.),.55);a=.60*al;}',
    ' gl_FragColor=vec4(col*a,a);',
    '}'
  ].join('\n');

  function buildGem() {
    // icosahedron, 1 subdivision, flat shaded; separate triangle + edge buffers sharing attributes
    var t = (1 + Math.sqrt(5)) / 2;
    var V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]]
      .map(function (v) { var l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; });
    var F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    var tris = [];
    var mid = function (a, b) { var m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]; var l = Math.hypot(m[0], m[1], m[2]); return [m[0] / l, m[1] / l, m[2] / l]; };
    F.forEach(function (f) {
      var a = V[f[0]], b = V[f[1]], c = V[f[2]], ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
      tris.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    });
    var pos = [], nor = [], rnd = [], lpos = [], lnor = [], lrnd = [];
    var seed = 7;
    var rand = function () { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    tris.forEach(function (tr) {
      var cx = (tr[0][0] + tr[1][0] + tr[2][0]) / 3, cy = (tr[0][1] + tr[1][1] + tr[2][1]) / 3, cz = (tr[0][2] + tr[1][2] + tr[2][2]) / 3;
      var l = Math.hypot(cx, cy, cz), n = [cx / l, cy / l, cz / l], r = [rand(), rand()];
      for (var i = 0; i < 3; i++) { pos.push.apply(pos, tr[i]); nor.push.apply(nor, n); rnd.push(r[0], r[1]); }
      for (var e = 0; e < 3; e++) {
        var A = tr[e], B = tr[(e + 1) % 3];
        lpos.push.apply(lpos, A); lpos.push.apply(lpos, B);
        for (var k = 0; k < 2; k++) { lnor.push.apply(lnor, n); lrnd.push(r[0], r[1]); }
      }
    });
    return { pos: new Float32Array(pos), nor: new Float32Array(nor), rnd: new Float32Array(rnd), count: pos.length / 3,
             lpos: new Float32Array(lpos), lnor: new Float32Array(lnor), lrnd: new Float32Array(lrnd), lcount: lpos.length / 3 };
  }

  function Stage() {
    var self = this;
    var canvas = doc.createElement('canvas');
    canvas.id = 'fx-canvas'; canvas.setAttribute('aria-hidden', 'true');
    var gl = canvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: 'low-power' });
    if (!gl) throw new Error('no webgl');
    this.gl = gl; this.canvas = canvas;
    doc.body.insertBefore(canvas, doc.body.firstChild);

    var small = Math.min(innerWidth, innerHeight) < 700 || coarse;
    this.lite = small;
    this.dpr = Math.min(devicePixelRatio || 1, small ? 1.25 : 1.5);
    this.N = small ? 240 : 620;

    var prog = function (vs, fs) {
      var mk = function (type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
      var p = gl.createProgram(); gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      var u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (var i = 0; i < n; i++) { var info = gl.getActiveUniform(p, i); u[info.name] = gl.getUniformLocation(p, info.name); }
      return { p: p, u: u };
    };
    this.bg = prog(VS_BG, FS_BG);
    this.pt = prog(VS_PT, FS_PT);
    this.bu = prog(VS_BU, FS_BU);
    this.gem = prog(VS_GEM, FS_GEM);

    var buf = function (data, usage) { var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, usage || gl.STATIC_DRAW); return b; };
    this.quad = buf(new Float32Array([-1, -1, 3, -1, -1, 3]));
    var pd = new Float32Array(this.N * 4);
    for (var i = 0; i < this.N; i++) { pd[i * 4] = Math.random() * 2 - 1; pd[i * 4 + 1] = Math.random() * 2 - 1; pd[i * 4 + 2] = Math.pow(Math.random(), 1.6); pd[i * 4 + 3] = Math.random(); }
    this.ptBuf = buf(pd);
    this.NB = small ? 160 : 360;
    var bd = new Float32Array(this.NB * 4); for (var j = 0; j < this.NB; j++) bd[j * 4 + 2] = -1e4;
    this.buData = bd; this.buBuf = buf(bd, gl.DYNAMIC_DRAW); this.buHead = 0;
    var g = buildGem(); this.g = g;
    this.gPos = buf(g.pos); this.gNor = buf(g.nor); this.gRnd = buf(g.rnd);
    this.lPos = buf(g.lpos); this.lNor = buf(g.lnor); this.lRnd = buf(g.lrnd);

    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.DEPTH_TEST);
    gl.clearColor(0, 0, 0, 0);

    // state
    this.t = 0; this.last = 0; this.running = false; this.raf = 0;
    this.mouse = { x: .5, y: .5, tx: .5, ty: .5 };
    this.scroll = 0; this.vel = 0; this.maxScroll = 1;
    this.fade = 0;                  // overall stage fade-in after entering
    this.col1 = [.76, .64, 1.]; this.col2 = [.67, .26, 1.];
    this.orb = { x: 0, y: 0, s: .2, ex: 0, a: 0, spin: 0, spinTo: 0, dragX: 0, dragY: 0, pulse: 0 };
    this.secEls = {}; this.secLookup = 0;
    this.drag = null; this.entered = false;

    canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); self.stop(); canvas.remove(); stage = null; fallback(); });
    this.resize(); addEventListener('resize', function () { self.resize(); });
    doc.addEventListener('visibilitychange', function () { self.running = false; cancelAnimationFrame(self.raf); if (!doc.hidden) self.kick(); });
    this.bindInput();
  }

  Stage.prototype.resize = function () {
    var w = innerWidth, h = innerHeight;
    this.w = w; this.h = h; this.asp = w / h;
    this.canvas.width = Math.round(w * this.dpr); this.canvas.height = Math.round(h * this.dpr);
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    this.kick();
  };

  Stage.prototype.burst = function (px, py, count) {
    var gl = this.gl, nx = px / this.w * 2 - 1, ny = 1 - py / this.h * 2, d = this.buData, N = this.NB;
    for (var i = 0; i < count; i++) {
      var k = this.buHead; this.buHead = (this.buHead + 1) % N;
      d[k * 4] = nx; d[k * 4 + 1] = ny; d[k * 4 + 2] = this.t; d[k * 4 + 3] = Math.random();
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d);
    this.kick();
  };

  Stage.prototype.orbScreen = function () {
    var o = this.orb;
    return { x: (o.x * .5 + .5) * this.w, y: (.5 - o.y * .5) * this.h, r: o.s * this.h * .5 * 1.25 };
  };

  Stage.prototype.bindInput = function () {
    var self = this;
    addEventListener('pointermove', function (e) {
      self.mouse.tx = e.clientX / self.w; self.mouse.ty = 1 - e.clientY / self.h;
      if (self.drag && self.drag.id === e.pointerId) {
        var o = self.orb; o.dragY += (e.clientX - self.drag.x) * .012; o.dragX += (e.clientY - self.drag.y) * .012;
        self.drag.x = e.clientX; self.drag.y = e.clientY; self.drag.moved += Math.abs(e.movementX || 0) + Math.abs(e.movementY || 0);
        self.kick();
      }
    }, { passive: true });
    addEventListener('pointerdown', function (e) {
      if (!fxOn() || self.orb.a < .2) return;
      var s = self.orbScreen(), dx = e.clientX - s.x, dy = e.clientY - s.y;
      if (dx * dx + dy * dy < s.r * s.r) self.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, t: performance.now() };
    }, { passive: true });
    var end = function (e) {
      if (self.drag && self.drag.id === e.pointerId) {
        var tap = self.drag.moved < 6 && performance.now() - self.drag.t < 450;
        self.drag = null;
        if (tap) { self.orb.spinTo += TAU; self.orb.pulse = 1; self.burst(e.clientX, e.clientY, 70); }
        self.kick();
      }
    };
    addEventListener('pointerup', end, { passive: true });
    addEventListener('pointercancel', function (e) { if (self.drag && self.drag.id === e.pointerId) self.drag = null; }, { passive: true });
    // global click sparks; bigger over the 3D character
    addEventListener('click', function (e) {
      if (!fxOn()) return;
      var landing = lookup('.landing-section'), ch = lookup('.character-model');
      var onChar = false;
      if (ch) { var r = ch.getBoundingClientRect(); onChar = e.clientX > r.left + r.width * .25 && e.clientX < r.right - r.width * .25 && e.clientY > r.top && e.clientY < r.bottom; }
      if (onChar && landing) { self.burst(e.clientX, e.clientY, 90); self.orb.pulse = .6; }
      else if (!(self.drag)) self.burst(e.clientX, e.clientY, 16);
    }, { passive: true });
  };

  var _lk = {};
  function lookup(sel) { var el = _lk[sel]; if (!el || !el.isConnected) { el = _lk[sel] = doc.querySelector(sel); } return el; }

  Stage.prototype.sections = function () {
    // continuous section index from viewport-centre crossings
    var hh = this.h / 2, d = [], present = [];
    for (var i = 0; i < SECTIONS.length; i++) {
      var el = lookup(SECTIONS[i][1]); if (!el) continue;
      var r = el.getBoundingClientRect();
      present.push(i); d.push(r.top + r.height / 2 - hh);
    }
    if (!present.length) return null;
    var f = 0;
    if (d[0] > 0) f = 0;
    else if (d[d.length - 1] <= 0) f = present.length - 1;
    else for (var k = 0; k < d.length - 1; k++) if (d[k] <= 0 && d[k + 1] > 0) { f = k + (-d[k]) / (d[k + 1] - d[k]); break; }
    return { present: present, f: f };
  };

  Stage.prototype.update = function (dt) {
    var o = this.orb, m = this.mouse, mob = this.asp < 1;
    m.x += (m.tx - m.x) * clamp(dt * 6, 0, 1); m.y += (m.ty - m.y) * clamp(dt * 6, 0, 1);
    var sy = window.scrollY || root.scrollTop || 0;
    this.maxScroll = Math.max(1, root.scrollHeight - this.h);
    var v = Math.abs(sy - this.scroll); this.scroll = sy;
    this.vel += (clamp(v / 70, 0, 1) - this.vel) * clamp(dt * 8, 0, 1);

    var sec = this.sections(), tgt = { x: 0, y: 0, s: .2, ex: 0, a: 0 }, c1 = this.col1, c2 = this.col2;
    if (sec) {
      var i0 = Math.floor(sec.f), i1 = Math.min(sec.present.length - 1, i0 + 1), fr = smooth(sec.f - i0);
      var A = SECTIONS[sec.present[i0]], B = SECTIONS[sec.present[i1]];
      tgt = { x: lerp(A[4].x, B[4].x, fr), y: lerp(A[4].y, B[4].y, fr), s: lerp(A[4].s, B[4].s, fr), ex: lerp(A[4].ex, B[4].ex, fr), a: lerp(A[4].a, B[4].a, fr) };
      for (var k = 0; k < 3; k++) { c1[k] += (lerp(A[2][k], B[2][k], fr) - c1[k]) * clamp(dt * 3, 0, 1); c2[k] += (lerp(A[3][k], B[3][k], fr) - c2[k]) * clamp(dt * 3, 0, 1); }
    }
    if (mob) { tgt.x *= .55; tgt.s *= .58; tgt.a *= .7; tgt.ex = Math.min(tgt.ex, .3); }
    var e = clamp(dt * 3.2, 0, 1);
    o.x += (tgt.x - o.x) * e; o.y += (tgt.y - o.y) * e; o.s += (tgt.s - o.s) * e; o.ex += (tgt.ex - o.ex) * e; o.a += (tgt.a - o.a) * e;
    o.spin += (o.spinTo - o.spin) * clamp(dt * 2.6, 0, 1);
    o.pulse *= Math.exp(-dt * 2.4);
    this.fade += (1 - this.fade) * clamp(dt * 1.5, 0, 1);
  };

  Stage.prototype.draw = function () {
    var gl = this.gl, u, o = this.orb, m = this.mouse, t = this.t, still = !fxOn();
    gl.clear(gl.COLOR_BUFFER_BIT);
    var lite = this.fade * (this.lite ? .8 : 1);
    var sc = this.scroll / Math.max(this.h, 1) * .25;

    // aurora
    gl.useProgram(this.bg.p); u = this.bg.u;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    var loc = gl.getAttribLocation(this.bg.p, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.uniform1f(u.t, t); gl.uniform1f(u.asp, this.asp); gl.uniform1f(u.sc, sc); gl.uniform2f(u.m, m.x, m.y);
    gl.uniform3fv(u.c1, this.col1); gl.uniform3fv(u.c2, this.col2); gl.uniform1f(u.lite, lite);
    gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disableVertexAttribArray(loc);

    // ambient particles
    gl.useProgram(this.pt.p); u = this.pt.u;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ptBuf);
    loc = gl.getAttribLocation(this.pt.p, 's'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 0, 0);
    gl.uniform1f(u.t, t); gl.uniform1f(u.asp, this.asp); gl.uniform1f(u.sc, sc); gl.uniform1f(u.dpr, this.dpr); gl.uniform1f(u.vel, this.vel);
    gl.uniform2f(u.m, m.x * 2 - 1, m.y * 2 - 1); gl.uniform3fv(u.c1, this.col1); gl.uniform3fv(u.c2, this.col2); gl.uniform1f(u.lite, lite);
    gl.drawArrays(gl.POINTS, 0, this.N); gl.disableVertexAttribArray(loc);

    // 3D gem (scroll-driven)
    var alpha = o.a * this.fade * (still ? .8 : 1);
    if (alpha > .01) {
      var ry = t * .14 + this.scroll * .0016 + o.dragY + o.spin + (m.x - .5) * .5;
      var rx = .35 + this.scroll * .0006 + o.dragX + (m.y - .5) * -.4 + Math.sin(t * .4) * .05;
      var cy = Math.cos(ry), sy = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx);
      // R = Rx * Ry (column-major mat3)
      var R = new Float32Array([cy, sx * sy, -cx * sy, 0, cx, sx, sy, -sx * cy, cx * cy]);
      var bob = Math.sin(t * .6) * .02;
      var ex = clamp(o.ex + this.vel * .9 + o.pulse * .9, 0, 1.6);
      var scale = o.s * 2 * (1 + o.pulse * .12);
      gl.useProgram(this.gem.p); u = this.gem.u;
      gl.uniformMatrix3fv(u.rot, false, R);
      gl.uniform3f(u.ctr, o.x, o.y + bob, scale); gl.uniform1f(u.asp, this.asp); gl.uniform1f(u.ex, ex);
      gl.uniform3fv(u.c1, this.col1); gl.uniform3fv(u.c2, this.col2); gl.uniform1f(u.al, alpha); gl.uniform1f(u.hueSh, t * .03 + this.scroll * .0002);
      var bind = function (name, b, n) { var l = gl.getAttribLocation(this.gem.p, name); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 0, 0); return l; }.bind(this);
      var a1 = bind('p', this.gPos, 3), a2 = bind('n', this.gNor, 3), a3 = bind('r', this.gRnd, 2);
      gl.uniform1f(u.mode, 0); gl.drawArrays(gl.TRIANGLES, 0, this.g.count);
      gl.disableVertexAttribArray(a1); gl.disableVertexAttribArray(a2); gl.disableVertexAttribArray(a3);
      a1 = bind('p', this.lPos, 3); a2 = bind('n', this.lNor, 3); a3 = bind('r', this.lRnd, 2);
      gl.uniform1f(u.mode, 1); gl.uniform1f(u.al, alpha * .85); gl.drawArrays(gl.LINES, 0, this.g.lcount);
      gl.disableVertexAttribArray(a1); gl.disableVertexAttribArray(a2); gl.disableVertexAttribArray(a3);
    }

    // click sparks
    gl.useProgram(this.bu.p); u = this.bu.u;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buBuf);
    loc = gl.getAttribLocation(this.bu.p, 'b'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 0, 0);
    gl.uniform1f(u.t, t); gl.uniform1f(u.asp, this.asp); gl.uniform1f(u.dpr, this.dpr); gl.uniform3fv(u.c1, this.col1); gl.uniform3fv(u.c2, this.col2);
    gl.drawArrays(gl.POINTS, 0, this.NB); gl.disableVertexAttribArray(loc);
  };

  Stage.prototype.frame = function (now) {
    var self = this;
    if (!this.running) return;
    var dt = clamp((now - (this.last || now)) / 1000, 0, .05); this.last = now;
    if (fxOn()) this.t += dt;
    this.update(dt || .016);
    this.draw();
    var o = this.orb, settling = Math.abs(o.spin - o.spinTo) > .01 || o.pulse > .01 || this.fade < .99;
    if (fxOn() || settling) this.raf = requestAnimationFrame(function (n) { self.frame(n); });
    else this.running = false;
  };

  Stage.prototype.kick = function () {
    if (this.running || doc.hidden || !this.entered) return;
    var self = this; this.running = true; this.last = 0;
    this.raf = requestAnimationFrame(function (n) { self.frame(n); });
  };
  Stage.prototype.stop = function () { this.running = false; cancelAnimationFrame(this.raf); };

  function fallback() {
    if (doc.getElementById('fx-aurora-fallback')) return;
    var d = doc.createElement('div'); d.id = 'fx-aurora-fallback'; d.setAttribute('aria-hidden', 'true');
    doc.body.insertBefore(d, doc.body.firstChild);
  }

  /* =========================================================
     2. DOM LAYERS (progress, glow, wipe, tooltip, switch)
     ========================================================= */
  var progressEl, glowEl, wipeEl, wipeSheet, wipeLabel, tipEl, toggleEl;
  function mk(tag, id, parent, html) { var e = doc.createElement(tag); if (id) e.id = id; if (html) e.innerHTML = html; (parent || doc.body).appendChild(e); return e; }

  function buildDom() {
    mk('div', 'fx-svgdefs', null,
      '<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs>' +
      '<filter id="fx-liquid" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB">' +
      '<feTurbulence type="fractalNoise" baseFrequency="0.006 0.018" numOctaves="2" seed="4" result="n"><animate attributeName="baseFrequency" dur="5s" values="0.006 0.018;0.010 0.026;0.006 0.018" repeatCount="indefinite"/></feTurbulence>' +
      '<feDisplacementMap in="SourceGraphic" in2="n" scale="70" xChannelSelector="R" yChannelSelector="G"/></filter></defs></svg>');
    progressEl = mk('div', 'fx-progress'); progressEl.setAttribute('aria-hidden', 'true');
    glowEl = mk('div', 'fx-glow'); glowEl.setAttribute('aria-hidden', 'true');
    wipeEl = mk('div', 'fx-wipe', null, '<div class="sheet"><div class="label"></div></div>'); wipeEl.setAttribute('aria-hidden', 'true');
    wipeSheet = wipeEl.firstChild; wipeLabel = wipeSheet.firstChild;
    tipEl = mk('div', 'fx-tip'); tipEl.setAttribute('role', 'tooltip'); tipEl.setAttribute('aria-hidden', 'true');
    if (!reduced) {
      toggleEl = mk('button', 'fx-toggle', null, '<span class="track"><span class="thumb"></span></span><span class="lbl">Effects</span>');
      toggleEl.type = 'button'; toggleEl.setAttribute('role', 'switch'); toggleEl.setAttribute('aria-label', 'Visual effects');
      var sync = function () { toggleEl.setAttribute('aria-checked', String(fxOn())); };
      sync();
      toggleEl.addEventListener('click', function () {
        userOff = !userOff; try { localStorage.setItem('fx-off', userOff ? '1' : '0'); } catch (e) {}
        applyState(); sync(); stage && stage.kick();
      });
    }
  }

  /* page transition */
  function runWipe(label) {
    if (!fxOn() || !wipeEl.animate) return;
    wipeEl.classList.add('on');
    wipeLabel.textContent = label || '';
    var ease = 'cubic-bezier(.76,0,.24,1)';
    var a = wipeSheet.animate([{ clipPath: 'inset(100% 0 0 0)' }, { clipPath: 'inset(0 0 0 0)', offset: .42 }, { clipPath: 'inset(0 0 0 0)', offset: .58 }, { clipPath: 'inset(0 0 100% 0)' }], { duration: 1500, easing: ease });
    wipeLabel.animate([{ opacity: 0, transform: 'translateY(40px)', filter: 'blur(10px)' }, { opacity: 0, transform: 'translateY(40px)', filter: 'blur(10px)', offset: .3 }, { opacity: 1, transform: 'none', filter: 'blur(0)', offset: .5 }, { opacity: 1, transform: 'none', filter: 'blur(0)', offset: .62 }, { opacity: 0, transform: 'translateY(-40px)', filter: 'blur(10px)' }], { duration: 1500, easing: 'cubic-bezier(.16,1,.3,1)' });
    var done = function () { wipeEl.classList.remove('on'); };
    a.onfinish = a.oncancel = done; setTimeout(done, 1800);
    if (stage) { stage.orb.spinTo += TAU * .5; stage.kick(); }
  }

  /* =========================================================
     3. INTERACTIONS (delegated, so they survive React re-renders)
     ========================================================= */
  var MAG = '.header ul a, .navbar-connect, .contact-social, .resume-button, .navbar-title';
  var SPOT = '.what-content, .career-info-box, .work-box, .contact-box';
  var RIPPLE = '.resume-button, .what-content, .work-image-in, .contact-social';
  var magEl = null;

  function onMove(e) {
    if (!fxOn()) return;
    var t = e.target; if (!t || !t.closest) return;
    root.classList.add('fx-pointer');
    if (glowEl && e.pointerType !== 'touch') { glowEl.style.transform = 'translate3d(' + e.clientX + 'px,' + e.clientY + 'px,0)'; }

    var s = t.closest(SPOT);
    if (s) { var r = s.getBoundingClientRect(); s.style.setProperty('--mx', (e.clientX - r.left) + 'px'); s.style.setProperty('--my', (e.clientY - r.top) + 'px'); }

    var card = t.closest('.work-image-in');
    if (card && e.pointerType !== 'touch') {
      var cr = card.getBoundingClientRect(), px = (e.clientX - cr.left) / cr.width, py = (e.clientY - cr.top) / cr.height;
      card.style.setProperty('--ry', ((px - .5) * 14).toFixed(2) + 'deg');
      card.style.setProperty('--rx', ((.5 - py) * 12).toFixed(2) + 'deg');
      card.style.setProperty('--s', '1.03');
      card.style.setProperty('--mx', (px * 100).toFixed(1) + '%'); card.style.setProperty('--my', (py * 100).toFixed(1) + '%');
      card.classList.add('is-tilting');
    }

    if (coarse) return;
    var m = t.closest(MAG);
    if (m) {
      var mr = m.getBoundingClientRect(), dx = e.clientX - (mr.left + mr.width / 2), dy = e.clientY - (mr.top + mr.height / 2);
      m.style.transition = 'translate .15s linear';
      m.style.translate = (dx * .28).toFixed(1) + 'px ' + (dy * .38).toFixed(1) + 'px';
      magEl = m;
    }
  }
  function releaseMag(el) { if (!el) return; el.style.transition = 'translate .7s cubic-bezier(.16,1,.3,1)'; el.style.translate = '0px 0px'; }
  function onOut(e) {
    var t = e.target; if (!t || !t.closest) return;
    var rel = e.relatedTarget;
    var m = t.closest(MAG); if (m && (!rel || !m.contains(rel))) { releaseMag(m); if (magEl === m) magEl = null; }
    var card = t.closest('.work-image-in');
    if (card && (!rel || !card.contains(rel))) { card.classList.remove('is-tilting'); card.style.setProperty('--rx', '0deg'); card.style.setProperty('--ry', '0deg'); card.style.setProperty('--s', '1'); }
  }
  function onDown(e) {
    if (!fxOn()) return;
    var t = e.target; if (!t || !t.closest) return;
    var h = t.closest(RIPPLE); if (!h) return;
    var r = h.getBoundingClientRect(), span = doc.createElement('span');
    span.className = 'fx-ripple'; span.style.left = (e.clientX - r.left) + 'px'; span.style.top = (e.clientY - r.top) + 'px';
    if (!h.classList.contains('fx-ripple-host')) h.classList.add('fx-ripple-host');
    h.appendChild(span); setTimeout(function () { span.remove(); }, 850);
    // touch spotlight
    if (h.matches(SPOT)) { h.style.setProperty('--mx', (e.clientX - r.left) + 'px'); h.style.setProperty('--my', (e.clientY - r.top) + 'px'); }
    var card = t.closest('.work-image-in');
    if (card && e.pointerType === 'touch') { card.classList.add('is-tilting'); setTimeout(function () { card.classList.remove('is-tilting'); }, 700); }
  }

  function onNavClick(e) {
    var a = e.target.closest && e.target.closest('.header ul a'); if (!a) return;
    var txt = (a.textContent || '').replace(/\s+/g, ' ').trim();
    var label = (txt.match(/ABOUT|WORK|CONTACT/) || [''])[0];
    runWipe(label);
  }

  /* tooltips */
  var tipTarget = null;
  function showTip(el) {
    var txt = el.getAttribute('data-tip'); if (!txt || !fxOn()) return;
    tipTarget = el; tipEl.textContent = txt;
    var r = el.getBoundingClientRect(), side = el.getAttribute('data-tip-side') || 'bottom';
    tipEl.style.transform = 'translate3d(0,0,0)'; tipEl.classList.add('on');
    var w = tipEl.offsetWidth, h = tipEl.offsetHeight, x, y;
    if (side === 'right') { x = r.right + 12; y = r.top + r.height / 2 - h / 2; }
    else if (side === 'left') { x = r.left - w - 12; y = r.top + r.height / 2 - h / 2; }
    else { x = r.left + r.width / 2 - w / 2; y = r.bottom + 10; }
    x = clamp(x, 8, innerWidth - w - 8); y = clamp(y, 8, innerHeight - h - 8);
    tipEl.style.left = x + 'px'; tipEl.style.top = y + 'px';
  }
  function hideTip() { tipTarget = null; tipEl && tipEl.classList.remove('on'); }

  function labelise() {
    var map = [['.navbar-title', 'Home', 'bottom'], ['.navbar-connect', 'Send me an email', 'bottom'], ['.resume-button', 'Download résumé (PDF)', 'left']];
    map.forEach(function (m) { var el = doc.querySelector(m[0]); if (el && !el.getAttribute('data-tip')) { el.setAttribute('data-tip', m[1]); el.setAttribute('data-tip-side', m[2]); if (!el.getAttribute('aria-label') && m[0] === '.navbar-title') el.setAttribute('aria-label', 'Home'); } });
    doc.querySelectorAll('.social-icons a').forEach(function (a) {
      if (a.getAttribute('data-tip')) return;
      var h = a.getAttribute('href') || '', n = /github/.test(h) ? 'GitHub' : /linkedin/.test(h) ? 'LinkedIn' : /x\.com|twitter/.test(h) ? 'X (Twitter)' : /instagram/.test(h) ? 'Instagram' : '';
      if (n) { a.setAttribute('data-tip', n); a.setAttribute('data-tip-side', 'right'); a.setAttribute('aria-label', n); }
    });
    doc.querySelectorAll('.contact-social').forEach(function (a) {
      var n = (a.textContent || '').trim(); if (n && !a.getAttribute('aria-label')) a.setAttribute('aria-label', n + ' (opens in a new tab)');
    });
  }

  /* blur-to-focus reveals */
  var io = null;
  function armReveals() {
    if (!('IntersectionObserver' in window) || !fxOn()) return;
    if (!io) io = new IntersectionObserver(function (es) {
      es.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('fx-in'); io.unobserve(en.target); } });
    }, { threshold: .15, rootMargin: '0px 0px -6% 0px' });
    var groups = [['.career-info-box', 0], ['.contact-box', 1], ['.career-section h2', 0], ['.contact-section h3', 0]];
    groups.forEach(function (g) {
      doc.querySelectorAll(g[0]).forEach(function (el, i) {
        if (el.__fx) return; el.__fx = 1;
        el.style.setProperty('--i', g[1] ? i : 0);
        el.classList.add('fx-armed'); io.observe(el);
      });
    });
  }

  /* =========================================================
     4. MAIN LOOP (progress, velocity warp)
     ========================================================= */
  var lastY = 0, vel = 0, warping = false, mainRaf = 0, lastVelStr = '';
  function mainLoop() {
    mainRaf = requestAnimationFrame(mainLoop);
    if (doc.hidden) return;
    var y = window.scrollY || root.scrollTop || 0;
    var max = Math.max(1, root.scrollHeight - innerHeight);
    if (progressEl) progressEl.style.transform = 'scaleX(' + clamp(y / max, 0, 1).toFixed(4) + ')';
    var v = Math.abs(y - lastY); lastY = y;
    vel += (clamp(v / 60, 0, 1) - vel) * .18;
    var vs = vel.toFixed(2);
    if (vs !== lastVelStr) { lastVelStr = vs; root.style.setProperty('--vel', vs); }
    var w = vel > .12 && fxOn();
    if (w !== warping) { warping = w; root.classList.toggle('is-warping', w); }
    if (stage && (v > .5 || stage.fade < .99)) stage.kick();
  }

  /* =========================================================
     5. BOOT
     ========================================================= */
  function boot() {
    buildDom();
    try { stage = new Stage(); } catch (err) { console.warn('[fx] WebGL stage unavailable, using CSS fallback', err); fallback(); }
    doc.addEventListener('pointermove', onMove, { passive: true });
    doc.addEventListener('pointerout', onOut, { passive: true });
    doc.addEventListener('pointerdown', onDown, { passive: true });
    doc.addEventListener('click', onNavClick, { passive: true });
    doc.addEventListener('pointerover', function (e) { var el = e.target.closest && e.target.closest('[data-tip]'); if (el && el !== tipTarget && e.pointerType !== 'touch') showTip(el); }, { passive: true });
    doc.addEventListener('pointerout', function (e) { var el = e.target.closest && e.target.closest('[data-tip]'); if (el && (!e.relatedTarget || !el.contains(e.relatedTarget))) hideTip(); }, { passive: true });
    doc.addEventListener('focusin', function (e) { var el = e.target.closest && e.target.closest('[data-tip]'); if (el) showTip(el); });
    doc.addEventListener('focusout', hideTip);
    addEventListener('scroll', hideTip, { passive: true });

    // keep decorating as React mounts / lazy sections appear
    var pend = 0;
    var mo = new MutationObserver(function () { if (pend) return; pend = setTimeout(function () { pend = 0; labelise(); armReveals(); }, 250); });
    mo.observe(doc.getElementById('root') || doc.body, { childList: true, subtree: true });
    labelise(); armReveals();

    // detect when the visitor presses the loading button ("enter") -> start the show
    var entered = false;
    function enter() {
      if (entered) return; entered = true;
      root.classList.add('fx-entered');
      if (stage) { stage.entered = true; stage.kick(); }
    }
    var poll = setInterval(function () {
      var main = doc.querySelector('main.main-active, .main-active, .landing-section');
      var loading = doc.querySelector('.loading-screen');
      if (main && (!loading || doc.querySelector('.loading-clicked'))) { enter(); clearInterval(poll); }
    }, 400);
    // always-on safety
    setTimeout(function () { enter(); }, 45000);

    mainLoop();
    if (stage) stage.kick();
  }

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot); else boot();
})();

/* =========================================================
   WORK CAROUSEL — replaces the old scroll-pinned auto-slide.
   Page scroll no longer moves the cards; the visitor does:
   drag / swipe, horizontal wheel or Shift+wheel, arrow buttons,
   ←/→ keys, progress-bar click. Snaps to project cards with inertia.
   ========================================================= */
(function () {
  'use strict';
  var doc = document, inited = false;
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  var reduce = matchMedia('(prefers-reduced-motion: reduce)');

  function init() {
    var section = doc.querySelector('.work-section'), track = doc.querySelector('.work-flex');
    if (!section || !track || track.classList.contains('fx-track')) return false;
    var boxes = track.querySelectorAll('.work-box'); if (!boxes.length) return false;
    var container = section.querySelector('.work-container') || section;
    track.classList.add('fx-track');
    section.setAttribute('tabindex', '0'); section.setAttribute('role', 'region'); section.setAttribute('aria-label', 'My work — use left and right arrow keys, drag, or the buttons to browse projects');

    var ctl = doc.createElement('div'); ctl.className = 'fx-wctl';
    ctl.innerHTML = '<span class="count" aria-live="polite">01 / ' + String(boxes.length).padStart(2, '0') + '</span>' +
      '<button type="button" class="prev" aria-label="Previous project"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>' +
      '<button type="button" class="next" aria-label="Next project"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>';
    var bar = doc.createElement('div'); bar.className = 'fx-wbar'; bar.innerHTML = '<i></i>'; bar.setAttribute('aria-hidden', 'true');
    var hint = doc.createElement('div'); hint.className = 'fx-whint'; hint.textContent = 'Drag · Swipe · Arrow keys';
    container.appendChild(ctl); container.appendChild(bar); container.appendChild(hint);
    var prev = ctl.querySelector('.prev'), next = ctl.querySelector('.next'), count = ctl.querySelector('.count'), thumb = bar.firstChild;

    var x = 0, target = 0, max = 0, step = 600, raf = 0, drag = null, lastX = 0, hv = 0, hintGone = false;

    function measure() {
      var b0 = boxes[0], bl = boxes[boxes.length - 1];
      step = b0.offsetWidth || 600;
      var left0 = track.getBoundingClientRect().left + x;                 // left edge at x = 0
      var total = bl.offsetLeft + bl.offsetWidth + (parseFloat(getComputedStyle(track).paddingRight) || 0);
      max = Math.max(0, Math.round(left0 + total - innerWidth));
      target = clamp(target, -max, 0); x = clamp(x, -max, 0);
      thumb.style.width = clamp(innerWidth / Math.max(innerWidth, total) * 100, 12, 100) + '%';
      ui();
    }
    function snap(v) { return -clamp(Math.round(-v / step) * step, 0, max); }
    function ui() {
      var p = max ? -x / max : 0, tw = bar.clientWidth, w = thumb.offsetWidth;
      thumb.style.transform = 'translate3d(' + (p * (tw - w)).toFixed(1) + 'px,0,0)';
      var idx = clamp(Math.round(-target / step), 0, boxes.length - 1);
      count.textContent = String(idx + 1).padStart(2, '0') + ' / ' + String(boxes.length).padStart(2, '0');
      prev.disabled = target >= -1; next.disabled = target <= -max + 1;
    }
    function tick() {
      var d = target - x, k = reduce.matches ? 1 : .14;
      x += d * k; if (Math.abs(d) < .3) x = target;
      hv += (clamp(Math.abs(d) / 90, 0, 1) - hv) * .2;
      track.style.transform = 'translate3d(' + x.toFixed(2) + 'px,0,0)';
      track.style.setProperty('--hv', hv.toFixed(2));
      track.classList.toggle('is-sliding', hv > .1 && !doc.documentElement.classList.contains('fx-off'));
      ui();
      raf = (x !== target || drag || hv > .02) ? requestAnimationFrame(tick) : 0;
      if (!raf) track.classList.remove('is-sliding');
    }
    function go(t, instant) { target = clamp(t, -max, 0); if (instant) x = target; if (!raf) raf = requestAnimationFrame(tick); dismissHint(); }
    function dismissHint() { if (hintGone) return; hintGone = true; hint.style.opacity = 0; }

    prev.addEventListener('click', function () { go(snap(target + step * .6)); });
    next.addEventListener('click', function () { go(snap(target - step * .6)); });
    bar.addEventListener('pointerdown', function (e) { var r = bar.getBoundingClientRect(); go(snap(-clamp((e.clientX - r.left) / r.width, 0, 1) * max)); });

    // drag / swipe (mouse + touch + pen)
    track.addEventListener('pointerdown', function (e) {
      if (e.button > 0) return;
      drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, t0: target, moved: false, locked: false, v: 0, lx: e.clientX, lt: performance.now() };
    });
    addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
      if (!drag.locked) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        if (Math.abs(dy) > Math.abs(dx) && e.pointerType === 'touch') { drag = null; return; }   // vertical = page scroll
        drag.locked = true; drag.moved = true; track.classList.add('is-dragging'); dismissHint();
        try { track.setPointerCapture(e.pointerId); } catch (_) {}
      }
      var t = drag.t0 + dx;
      if (t > 0) t *= .35; else if (t < -max) t = -max + (t + max) * .35;                         // rubber band
      var now = performance.now(); drag.v = (e.clientX - drag.lx) / Math.max(1, now - drag.lt); drag.lx = e.clientX; drag.lt = now;
      target = t; if (!raf) raf = requestAnimationFrame(tick);
    }, { passive: true });
    function endDrag(e) {
      if (!drag || e.pointerId !== drag.id) return;
      var d = drag; drag = null; track.classList.remove('is-dragging');
      if (d.moved) go(snap(clamp(target + d.v * 260, -max, 0)));                                   // inertia, then snap
    }
    addEventListener('pointerup', endDrag, { passive: true }); addEventListener('pointercancel', endDrag, { passive: true });
    track.addEventListener('click', function (e) { if (drag && drag.moved) { e.preventDefault(); e.stopPropagation(); } }, true);
    track.addEventListener('dragstart', function (e) { e.preventDefault(); });

    // horizontal wheel / trackpad / Shift+wheel (plain vertical wheel keeps scrolling the page)
    section.addEventListener('wheel', function (e) {
      var h = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : (e.shiftKey ? e.deltaY : 0);
      if (!h) return;
      var t = target - h;
      if ((t > 0 && target >= 0) || (t < -max && target <= -max)) return;                           // at an end: let the page have it
      e.preventDefault(); go(clamp(t, -max, 0));
    }, { passive: false });

    // keyboard
    section.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight') { e.preventDefault(); next.click(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); prev.click(); }
      else if (e.key === 'Home') { e.preventDefault(); go(0); }
      else if (e.key === 'End') { e.preventDefault(); go(-max); }
    });

    var rt = 0; addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(measure, 120); });
    addEventListener('load', measure);
    if (window.ResizeObserver) new ResizeObserver(function () { clearTimeout(rt); rt = setTimeout(measure, 120); }).observe(track);
    // The old pin used to force a ScrollTrigger/ScrollSmoother refresh; without it the page height can go stale.
    var refresh = function () { import('/assets/ScrollTrigger-FdPegQMx.js').then(function (m) { m.S && m.S.refresh(); setTimeout(measure, 60); }).catch(function () {}); };
    measure(); refresh();
    [1200, 3000, 6000].forEach(function (d) { setTimeout(function () { measure(); refresh(); }, d); });
    addEventListener('load', refresh);
    window.__fxWork = { go: go, measure: measure, state: function () { return { x: x, target: target, max: max, step: step }; } };
    return true;
  }

  var t = setInterval(function () { if (init()) clearInterval(t); }, 400);
  setTimeout(function () { clearInterval(t); }, 90000);
})();
