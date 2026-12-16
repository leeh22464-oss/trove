/* SlideForge V2 · WebGL hero: iridescent silk ribbon + floating slide planes that assemble into a deck.
   Classic script that dynamic-imports three.js from a CDN, so it works from file:// and http(s). */
(() => {
  const canvas = document.getElementById('gl');
  if (!canvas) return;
  const root = document.documentElement;
  const fail = (why) => { root.classList.add('no-webgl'); canvas.style.display = 'none'; if (why) console.info('[SlideForge] WebGL hero fallback:', why); };
  // quick capability check
  try { const t = document.createElement('canvas'); if (!(t.getContext('webgl2') || t.getContext('webgl'))) return fail('no WebGL'); } catch (e) { return fail('no WebGL'); }

  const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.169.0/build/three.module.min.js';
  import(THREE_URL).then(init).catch(e => fail(e && e.message));

  async function init(THREE) {
    const SF = window.SF || { heroP: 0, mx: 0, my: 0 };
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const sticky = canvas.parentElement;
    let renderer;
    try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' }); }
    catch (e) { return fail('context creation failed'); }
    const prCap = parseFloat(new URLSearchParams(location.search).get('pr')) || 1.75;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, prCap));
    renderer.setClearColor(0xf4f2ee, 1);
    renderer.autoClear = false;

    /* ---------- background: iridescent silk ribbon ---------- */
    const bgScene = new THREE.Scene();
    const bgCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const bgUni = { uTime: { value: 0 }, uP: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uMouse: { value: new THREE.Vector2(0, 0) } };
    const bg = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: bgUni, depthTest: false, depthWrite: false,
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `
        precision highp float;
        varying vec2 vUv;
        uniform float uTime, uP; uniform vec2 uRes, uMouse;
        float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
        float noise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.-2.*f);
          return mix(mix(hash(i),hash(i+vec2(1,0)),u.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x), u.y); }
        float fbm(vec2 p){ float v=0., a=.5; mat2 m=mat2(1.6,1.2,-1.2,1.6); for(int i=0;i<5;i++){ v+=a*noise(p); p=m*p; a*=.5; } return v; }
        vec3 pal(float t){ float v = .5+.5*cos(6.28318*t); v = v*v*(3.-2.*v); return mix(vec3(.56,.575,.61), vec3(1.,.997,.99), v); }
        void main(){
          float asp = uRes.x/uRes.y;
          vec2 p = (vUv-.5)*vec2(asp,1.);
          float t = uTime*.045;
          vec2 m = uMouse*vec2(asp,1.)*.5;
          float an = -.30 + uP*.12;
          vec2 pr = mat2(cos(an),-sin(an),sin(an),cos(an))*p;
          vec2 q = vec2(fbm(pr*.9+vec2(0.,t)), fbm(pr*.9+vec2(5.2,-t)));
          vec2 r = vec2(fbm(pr*1.2+1.4*q+vec2(1.7,9.2)+t*1.3), fbm(pr*1.2+1.4*q+vec2(8.3,2.8)-t));
          float f = fbm(pr*1.1+1.2*r);
          float y0 = .12*sin(pr.x*1.15 + t*4.) + .05*sin(pr.x*2.4 - t*3.) - .02;
          y0 += m.y*.10*exp(-pow(p.x-m.x,2.)*3.);
          float d = pr.y - y0 - (r.x-.5)*.16;
          float twist = sin(pr.x*2.1 + t*5. + r.y*2.2);
          float w = .10 + .06*abs(twist) + uP*.03;
          float band = exp(-d*d/(w*w));
          float halo = exp(-d*d/(.45*.45));
          float film = d*2.2 + twist*.45 + f*1.1 + pr.x*.18 + t*1.5;
          vec3 irid = pal(film*1.3);
          vec3 pearl = vec3(.957,.949,.933);
          vec3 col = mix(pearl, mix(pearl, pal(film+.2)*vec3(.99,.985,.975), .25), halo*.5);
          float shade = .9 + .1*twist;
          col = mix(col, irid*shade, band*.8);
          col += pow(max(twist,0.), 8.)*band*.22;
          col -= pow(max(-twist,0.), 6.)*band*.06;
          float lines = sin(d*120. + f*6.)*.5+.5;
          col += band*pow(lines, 14.)*.06;
          float ml = exp(-dot(p-m,p-m)*5.);
          col += ml*.035;
          gl_FragColor = vec4(col, 1.);
        }`
    }));
    bgScene.add(bg);
    // background renders at reduced resolution (it's soft) and is upscaled with film grain at full res
    const BG_SCALE = 0.5;
    const bgRT = new THREE.WebGLRenderTarget(2, 2, { depthBuffer: false, stencilBuffer: false });
    const blitUni = { tMap: { value: bgRT.texture }, uTime: { value: 0 } };
    const blitScene = new THREE.Scene();
    blitScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: blitUni, depthTest: false, depthWrite: false,
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `precision highp float; varying vec2 vUv; uniform sampler2D tMap; uniform float uTime;
        float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
        void main(){ vec3 c = texture2D(tMap, vUv).rgb; c += (hash(gl_FragCoord.xy + fract(uTime*.37)*100.) - .5)*.018; gl_FragColor = vec4(c, 1.); }`
    })));

    /* ---------- slides ---------- */
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    camera.position.set(0, 0, 14);
    const group = new THREE.Group(); scene.add(group);

    try {
      await Promise.race([Promise.all([
        document.fonts.load('600 80px "Inter Tight"'), document.fonts.load('300 80px "Inter Tight"'),
        document.fonts.load('italic 400 80px "Fraunces"'), document.fonts.load('500 24px "JetBrains Mono"')
      ]), new Promise(r => setTimeout(r, 2500))]);
    } catch (e) {}

    const TW = 1280, TH = 720;
    const SANS = '"Inter Tight", system-ui, sans-serif', SERIF = '"Fraunces", Georgia, serif', MONO = '"JetBrains Mono", monospace';
    const IRI = ['#1f36b8', '#1f36b8', '#142378', '#0f1a5c'];
    function mk(draw) {
      const c = document.createElement('canvas'); c.width = TW; c.height = TH;
      const g = c.getContext('2d'); draw(g); return c;
    }
    function txt(g, s, x, y, font, color, ls = 0, align = 'left') { g.font = font; g.fillStyle = color; g.textAlign = align; try { g.letterSpacing = ls + 'px'; } catch (e) {} g.fillText(s, x, y); try { g.letterSpacing = '0px'; } catch (e) {} }
    function lin(g, x0, y0, x1, y1, stops) { const gr = g.createLinearGradient(x0, y0, x1, y1); stops.forEach((s, i) => gr.addColorStop(i / (stops.length - 1), s)); return gr; }
    function blob(g, x, y, r, col, a = 1) { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.globalAlpha = a; g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); g.globalAlpha = 1; }
    function rr(g, x, y, w, h, r, fill) { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); g.fillStyle = fill; g.fill(); }
    function bars(g, x, y, w) { [1, .62, .8].forEach((k, i) => rr(g, x, y + i * 34, w * k, 14, 7, 'rgba(16,16,22,.12)')); }

    const designs = [
      g => { // title
        g.fillStyle = '#fbfaf8'; g.fillRect(0, 0, TW, TH);
        blob(g, 1050, 150, 420, '#d6d8dd'); blob(g, 1180, 330, 360, '#e4e2dd'); blob(g, 900, 40, 300, '#c9cbd2'); blob(g, 1120, 520, 260, '#ecebe7', .8);
        txt(g, 'Q3 · INVESTOR UPDATE', 96, 360, `500 24px ${MONO}`, '#1f36b8', 4);
        txt(g, 'Momentum,', 90, 470, `600 112px ${SANS}`, '#101016', -6);
        txt(g, 'compounding.', 90, 590, `italic 400 112px ${SERIF}`, '#101016', -4);
        rr(g, 96, 640, 160, 6, 3, lin(g, 96, 0, 256, 0, IRI));
      },
      g => { // chart
        g.fillStyle = '#ffffff'; g.fillRect(0, 0, TW, TH);
        txt(g, 'REVENUE', 96, 120, `500 22px ${MONO}`, '#6b6975', 4);
        txt(g, 'Growth by quarter', 92, 200, `600 64px ${SANS}`, '#101016', -3);
        const hs = [.32, .44, .40, .58, .72, .92];
        hs.forEach((h, i) => { const x = 110 + i * 180, bh = 360 * h; rr(g, x, 640 - bh, 120, bh, 14, i === 5 ? lin(g, 0, 640 - bh, 0, 640, ['#0f1a5c', '#142378']) : lin(g, 0, 640 - bh, 0, 640, ['#1f36b8', '#1f36b8'])); txt(g, 'Q' + (i + 1), x + 60, 680, `500 20px ${MONO}`, '#6b6975', 2, 'center'); });
        g.fillStyle = 'rgba(16,16,22,.1)'; g.fillRect(96, 642, 1090, 2);
      },
      g => { // quote
        g.fillStyle = '#111117'; g.fillRect(0, 0, TW, TH);
        blob(g, 1150, 650, 420, '#1f36b8', .55); blob(g, 980, 720, 300, '#142378', .45);
        txt(g, '“', 90, 300, `italic 400 260px ${SERIF}`, '#c9cbd2');
        txt(g, 'Make the complex', 96, 400, `italic 380 92px ${SERIF}`, '#ffffff', -2);
        txt(g, 'feel effortless.', 96, 500, `italic 380 92px ${SERIF}`, '#ffffff', -2);
        txt(g, 'DESIGN PRINCIPLE 01', 100, 610, `500 22px ${MONO}`, 'rgba(255,255,255,.55)', 4);
      },
      g => { // split image
        g.fillStyle = '#ffffff'; g.fillRect(0, 0, TW, TH);
        g.save(); g.beginPath(); g.rect(0, 0, 560, TH); g.clip();
        g.fillStyle = '#eceef1'; g.fillRect(0, 0, 560, TH);
        blob(g, 160, 200, 380, '#d2d4da'); blob(g, 430, 420, 360, '#dedcd6'); blob(g, 220, 620, 320, '#e6e4df'); blob(g, 480, 120, 260, '#c3c5cc');
        g.restore();
        txt(g, 'PRODUCT', 640, 250, `500 22px ${MONO}`, '#1f36b8', 4);
        txt(g, 'Three launches.', 636, 340, `600 68px ${SANS}`, '#101016', -3);
        txt(g, 'One direction.', 636, 420, `italic 400 68px ${SERIF}`, '#101016', -2);
        bars(g, 640, 490, 460);
      },
      g => { // three columns
        g.fillStyle = '#fbfaf8'; g.fillRect(0, 0, TW, TH);
        txt(g, 'Our approach', 92, 170, `600 72px ${SANS}`, '#101016', -3);
        ['#d6d8dd', '#c9cbd2', '#e4e2dd'].forEach((c, i) => {
          const x = 96 + i * 370; rr(g, x, 250, 330, 380, 28, '#ffffff');
          g.strokeStyle = 'rgba(16,16,22,.06)'; g.lineWidth = 2; g.stroke();
          g.beginPath(); g.arc(x + 70, 320, 34, 0, 7); g.fillStyle = c; g.fill();
          txt(g, ['Listen', 'Shape', 'Ship'][i], x + 36, 440, `600 40px ${SANS}`, '#101016', -1);
          bars(g, x + 38, 480, 240);
        });
      },
      g => { // roadmap
        g.fillStyle = '#eeeef0'; g.fillRect(0, 0, TW, TH);
        blob(g, 1150, 80, 360, '#e4e2dd', .7);
        txt(g, 'Roadmap', 92, 190, `600 84px ${SANS}`, '#101016', -4);
        g.fillStyle = 'rgba(16,16,22,.15)'; g.fillRect(120, 420, 1040, 3);
        ['Discover', 'Build', 'Launch', 'Scale'].forEach((s, i) => {
          const x = 140 + i * 330; g.beginPath(); g.arc(x, 421, 18, 0, 7); g.fillStyle = IRI[i]; g.fill();
          g.beginPath(); g.arc(x, 421, 30, 0, 7); g.strokeStyle = IRI[i] + '55'; g.lineWidth = 3; g.stroke();
          txt(g, 'Q' + (i + 1), x - 18, 510, `500 22px ${MONO}`, '#6b6975', 2);
          txt(g, s, x - 20, 560, `600 40px ${SANS}`, '#101016', -1);
        });
      },
      g => { // agenda
        g.fillStyle = '#ffffff'; g.fillRect(0, 0, TW, TH);
        txt(g, 'Agenda', 92, 210, `italic 400 110px ${SERIF}`, '#101016', -3);
        ['Context', 'Progress', 'Product', 'Next steps'].forEach((s, i) => {
          const y = 330 + i * 92; g.fillStyle = 'rgba(16,16,22,.08)'; g.fillRect(560, y - 58, 620, 2);
          txt(g, '0' + (i + 1), 560, y, `500 24px ${MONO}`, '#1f36b8', 2);
          txt(g, s, 650, y + 4, `500 46px ${SANS}`, '#101016', -1);
        });
      },
      g => { // launch gradient
        g.fillStyle = lin(g, 0, 0, TW, TH, ['#0f1a5c', '#1f36b8', '#142378']); g.fillRect(0, 0, TW, TH);
        blob(g, 300, 650, 420, '#0f1a5c', .45);
        txt(g, 'LAUNCH', 96, 200, `500 22px ${MONO}`, 'rgba(255,255,255,.7)', 4);
        txt(g, 'Meet the', 92, 330, `600 96px ${SANS}`, '#ffffff', -4);
        txt(g, 'new workspace.', 92, 440, `italic 400 96px ${SERIF}`, '#ffffff', -3);
        rr(g, 900, 130, 250, 470, 40, 'rgba(255,255,255,.18)');
        g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 3; g.stroke();
        rr(g, 930, 170, 190, 150, 22, 'rgba(255,255,255,.5)'); rr(g, 930, 340, 190, 24, 12, 'rgba(255,255,255,.4)'); rr(g, 930, 380, 130, 24, 12, 'rgba(255,255,255,.3)');
      },
      g => { // team
        g.fillStyle = '#fbfaf8'; g.fillRect(0, 0, TW, TH);
        txt(g, 'The team', 92, 180, `600 80px ${SANS}`, '#101016', -4);
        [['#d6d8dd', '#1f36b8'], ['#c9cbd2', '#1f36b8'], ['#e4e2dd', '#142378'], ['#ecebe7', '#0f1a5c']].forEach((c, i) => {
          const x = 200 + i * 280; g.beginPath(); g.arc(x, 380, 90, 0, 7); g.fillStyle = lin(g, x - 90, 290, x + 90, 470, c); g.fill();
          rr(g, x - 80, 510, 160, 18, 9, 'rgba(16,16,22,.75)'); rr(g, x - 55, 545, 110, 14, 7, 'rgba(16,16,22,.15)');
        });
      },
      g => { // closing
        g.fillStyle = lin(g, 0, 0, TW, TH, ['#101016', '#15151c', '#1e1e27']); g.fillRect(0, 0, TW, TH);
        blob(g, 1000, 200, 420, '#1f36b8', .5); blob(g, 1150, 560, 380, '#142378', .45);
        txt(g, 'Thank you.', 92, 420, `600 140px ${SANS}`, '#ffffff', -7);
        txt(g, 'Questions?', 98, 520, `italic 400 64px ${SERIF}`, 'rgba(255,255,255,.7)', -1);
      }
    ];

    const mobile = () => innerWidth < 760;
    const N = mobile() ? 7 : 9;
    const SW = 2.4, SH = 1.35;
    const geo = new THREE.PlaneGeometry(SW, SH, 1, 1);
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const slideVS = `varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main(){ vUv = uv; vec4 wp = modelMatrix*vec4(position,1.); vN = normalize(mat3(modelMatrix)*normal); vV = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix*viewMatrix*wp; }`;
    const slideFS = `precision highp float;
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      uniform sampler2D uMap; uniform float uTime, uSeed, uHover, uOpacity, uFog;
      float sdR(vec2 p, vec2 b, float r){ vec2 q = abs(p)-b+r; return length(max(q,0.)) + min(max(q.x,q.y),0.) - r; }
      vec3 pal(float t){ float v = .5+.5*cos(6.28318*t); v = v*v*(3.-2.*v); return mix(vec3(.56,.575,.61), vec3(1.,.997,.99), v); }
      void main(){
        vec2 p = (vUv-.5)*vec2(16./9.,1.);
        float d = sdR(p, vec2(8./9.,.5), .06);
        float a = 1. - smoothstep(-.003, .002, d);
        if (a < .01) discard;
        vec3 tex = texture2D(uMap, vUv).rgb;
        float fac = abs(dot(normalize(vN), normalize(vV)));
        float fres = pow(1.-fac, 2.2);
        vec3 ir = pal(fres*1.8 + vUv.x*.5 + vUv.y*.25 + uTime*.04 + uSeed);
        vec3 col = tex + (mix(ir, vec3(1.), .25) - .5)*fres*.55 + fres*.08;
        float rim = smoothstep(-.013, -.002, d);
        vec3 rc = pal(vUv.x*1.6 + vUv.y*.8 + uTime*.05 + uSeed)*.9;
        col = mix(col, rc, rim*.95);
        float sw = fract(uTime*.07 + uSeed);
        float band = smoothstep(.09, .0, abs((vUv.x + (1.-vUv.y)*.45) - (sw*2.6 - .5)));
        col += band*.12 + uHover*.04;
        col = mix(col, vec3(.957,.949,.933), uFog);
        gl_FragColor = vec4(col, a*uOpacity);
      }`;
    const shadowFS = `precision highp float; varying vec2 vUv; uniform float uOpacity;
      float sdR(vec2 p, vec2 b, float r){ vec2 q = abs(p)-b+r; return length(max(q,0.)) + min(max(q.x,q.y),0.) - r; }
      void main(){ vec2 p = (vUv-.5)*vec2(16./9.,1.); float d = sdR(p, vec2(8./9.,.5)*.86, .1);
        float a = 1. - smoothstep(-.12, .22, d); gl_FragColor = vec4(.09,.09,.12, a*a*uOpacity); }`;
    const shadowGeo = new THREE.PlaneGeometry(SW * 1.18, SH * 1.3);

    const slides = [];
    for (let i = 0; i < N; i++) {
      const tex = new THREE.CanvasTexture(mk(designs[i % designs.length]));
      tex.anisotropy = maxAniso; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true;
      const mat = new THREE.ShaderMaterial({ uniforms: { uMap: { value: tex }, uTime: { value: 0 }, uSeed: { value: Math.random() }, uHover: { value: 0 }, uOpacity: { value: 1 }, uFog: { value: 0 } }, vertexShader: slideVS, fragmentShader: slideFS, transparent: true, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(geo, mat);
      const sh = new THREE.Mesh(shadowGeo, new THREE.ShaderMaterial({ uniforms: { uOpacity: { value: .22 } }, vertexShader: slideVS, fragmentShader: shadowFS, transparent: true, depthWrite: false }));
      sh.position.set(.12, -.2, -.35); sh.renderOrder = -1;
      mesh.add(sh);
      group.add(mesh);
      slides.push({ mesh, sh, mat, i, seed: Math.random() * 6.28, hover: 0, scatter: null, deck: null });
    }

    // normalized scatter layouts (nx, ny are fractions of half-visible size at depth z)
    const scatterD = [
      [-.80, .52, -1.5, .25, .5, .10], [.80, .58, -2.5, .30, -.55, -.12], [-.66, -.60, .8, -.25, .45, -.08], [.70, -.56, 1.0, -.2, -.5, .12],
      [-.98, -.02, -4.5, .05, .7, .06], [.98, .04, -5, .0, -.7, -.05], [-.30, .88, -7, .4, .2, .05], [.30, -.90, -6, -.35, -.2, -.06],
      [.42, .92, -8.5, .35, -.3, .1], [-.46, -.95, -8, -.3, .3, -.1]
    ];
    const scatterM = [
      [-.62, .72, -1.5, .25, .45, .1], [.66, .64, -2.5, .3, -.5, -.12], [-.58, -.70, .3, -.25, .45, -.08], [.62, -.74, 0, -.2, -.45, .12],
      [0, .90, -6, .35, 0, .04], [0, -.92, -6, -.35, 0, -.04], [-.95, .1, -6, 0, .7, .05], [.95, -.1, -6, 0, -.7, -.05]
    ];
    const visH = z => 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * (camera.position.z - z);
    let deckScale = 1.5, deckCx = 0, deckCy = 0;
    function layout() {
      const W = sticky.clientWidth, H = sticky.clientHeight;
      renderer.setSize(W, H, false);
      const pr = renderer.getPixelRatio();
      bgRT.setSize(Math.max(2, Math.round(W * pr * BG_SCALE)), Math.max(2, Math.round(H * pr * BG_SCALE)));
      camera.aspect = W / H; camera.updateProjectionMatrix();
      bgUni.uRes.value.set(W, H);
      const m = W < 760, src = m ? scatterM : scatterD;
      const h0 = visH(0), w0 = h0 * camera.aspect;
      deckScale = m ? Math.min(1.15, (w0 * .62) / SW) : Math.min(1.4, (w0 * .28) / SW);
      deckCx = m ? 0 : w0 * .2;
      deckCy = m ? h0 * .2 : -h0 * .01;
      const order = []; const mid = (N - 1) / 2;
      // fan order: front slide centered, others alternate outward
      for (let j = 0; j < N; j++) order.push(j === 0 ? 0 : (j % 2 ? -Math.ceil(j / 2) : Math.ceil(j / 2)));
      slides.forEach((s, i) => {
        const d = src[i % src.length];
        const z = d[2], h = visH(z), w = h * camera.aspect;
        const sc = m ? .78 : 1;
        s.scatter = { x: d[0] * w / 2, y: d[1] * h / 2, z, rx: d[3], ry: d[4], rz: d[5], s: sc };
        const k = order[i], ang = -k * (m ? .09 : .075), R = 3.4 * deckScale;
        s.deck = { x: deckCx, y: deckCy, z: -i * .16, rx: -.05, ry: m ? -.06 : -.2, rz: 0, s: deckScale, fanX: -Math.sin(ang) * R, fanY: (Math.cos(ang) - 1) * R, fanR: ang };
      });
    }
    layout();
    addEventListener('resize', layout);

    // hover via raycast
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(9, 9);
    sticky.addEventListener('pointermove', e => { const r = sticky.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); }, { passive: true });
    sticky.addEventListener('pointerleave', () => ndc.set(9, 9));

    const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
    const L = (a, b, t) => a + (b - a) * t;
    let mx = 0, my = 0, visible = true, t0 = performance.now(), last = t0, hoverState = false;
    new IntersectionObserver(es => es.forEach(e => visible = e.isIntersecting)).observe(canvas.closest('.hero'));

    function render(now) {
      const time = reduced ? 8 : (now - t0) / 1000, dt = Math.min(.05, (now - last) / 1000); last = now;
      const P = SF.heroP || 0;
      mx = L(mx, SF.mx || 0, 1 - Math.pow(.02, dt)); my = L(my, SF.my || 0, 1 - Math.pow(.02, dt));
      bgUni.uTime.value = reduced ? 8 : time; bgUni.uP.value = P; bgUni.uMouse.value.set(mx, my);
      group.rotation.y = mx * .10; group.rotation.x = -my * .06;
      camera.position.z = 14 - Math.sin(clamp(P / .7) * Math.PI) * .8;

      ray.setFromCamera(ndc, camera);
      const hit = ray.intersectObjects(slides.map(s => s.mesh), false)[0];
      // V2c: the deck assembles on load (time-driven), then scatters into floating slides as you scroll to screen 2
      const tl = reduced ? 99 : time;
      const fan = ease(clamp((tl - 1.1) / 1.2)) * (1 - ease(clamp((P - .02) / .3)));
      window.__sfHover = !!(hit && P < .5);
      if (hoverState !== window.__sfHover) { hoverState = window.__sfHover; sticky.classList.toggle('deck-hover', hoverState); }
      slides.forEach((s, i) => {
        const aIn = ease(clamp((tl - .2 - (N - 1 - i) * .07) / 1.3));
        const aOut = 1 - ease(clamp((P - .04 - i * .022) / (.42 + i * .006)));
        const a = aIn * aOut;
        const S = s.scatter, D = s.deck;
        const bob = reduced ? 0 : Math.sin(time * .6 + s.seed) * .08 * (1 - a * .75);
        const par = (1 - a) * (1 + S.z * -.08);
        s.hover = L(s.hover, hit && hit.object === s.mesh && (a < .5 || (P < .5 && i === 0)) ? (a < .5 ? 1 : .35) : 0, 1 - Math.pow(.001, dt));
        const dx = D.x + D.fanX * fan, dy = D.y + D.fanY * fan + i * .015;
        s.mesh.position.set(
          L(S.x + mx * .35 * par, dx, a),
          L(S.y + bob + my * .2 * par, dy + bob * .3, a),
          L(S.z, D.z + (i === 0 ? .25 : 0) * fan, a) + s.hover * .6 + Math.sin(a * Math.PI) * (N - i) * .45);
        s.mesh.rotation.set(
          L(S.rx + Math.sin(time * .4 + s.seed) * .05, D.rx, a) - s.hover * .12,
          L(S.ry + Math.cos(time * .35 + s.seed) * .06, D.ry, a),
          L(S.rz, D.rz + D.fanR * fan, a));
        const sc = L(S.s, D.s, a) * (1 + s.hover * .05);
        s.mesh.scale.setScalar(sc);
        s.mat.uniforms.uTime.value = time; s.mat.uniforms.uHover.value = s.hover;
        s.mesh.renderOrder = Math.round(a * 100) + (N - i);
        s.sh.material.uniforms.uOpacity.value = .16 + a * .1;
        s.mat.uniforms.uFog.value = clamp(-S.z / 14) * .55 * (1 - a);
      });
      renderer.setRenderTarget(bgRT); renderer.render(bgScene, bgCam);
      renderer.setRenderTarget(null);
      blitUni.uTime.value = time;
      renderer.clear();
      renderer.render(blitScene, bgCam);
      renderer.clearDepth();
      renderer.render(scene, camera);
    }
    // adaptive resolution: step pixel ratio down on slow devices
    let acc = 0, cnt = 0, prevNow = 0;
    function loop(now) {
      if (visible && !document.hidden) {
        render(now);
        if (prevNow) { acc += now - prevNow; cnt++; }
        prevNow = now;
        if (cnt === 40) {
          const avg = acc / cnt, cur = renderer.getPixelRatio();
          if (avg > 26 && cur > 0.75) { renderer.setPixelRatio(Math.max(0.75, cur * 0.8)); layout(); }
          window.__sfFrameMs = avg;
          acc = 0; cnt = 0;
        }
      } else prevNow = 0;
      requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);
    canvas.classList.add('is-live');
    window.__sfGL = { ok: true };
  }
})();
