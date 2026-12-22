/* The slow warm background from the public site (main.js), for the portal and its
   sign-in page. Same shader, but drawn smaller, at about 20 frames a second, and
   paused when the tab is hidden, because the portal stays open all day.
   With reduced motion or no WebGL, a still glow shows instead.
   AeraBackdrop.pause(true) holds it still, remembered on this device; the switch
   is in the portal's More menu. */
(function(){
  const KEY = 'aera-bg-still';
  const bg = window.AeraBackdrop = { moves: false, still: false, pause(){} };
  try { bg.still = localStorage.getItem(KEY) === '1'; } catch {}
  const stage = document.createElement('div'), canvas = document.createElement('canvas');
  stage.setAttribute('aria-hidden', 'true');
  stage.style.cssText = 'position:fixed;inset:0;z-index:-3;pointer-events:none;background:#060607 radial-gradient(60vw 60vw at 22% 28%,rgba(205,145,75,.12),transparent 62%)';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:fixed;inset:0;z-index:-2;width:100%;height:100%;pointer-events:none;opacity:.9;filter:blur(8px)';
  document.body.prepend(stage);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
  if (!gl) return;

  const frag = `
    precision highp float;
    uniform vec2 uRes; uniform float uTime; uniform vec2 uMouse;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453123); }
    float noise(vec2 p){
      vec2 i=floor(p), f=fract(p);
      vec2 u=f*f*(3.0-2.0*f);
      return mix(mix(hash(i+vec2(0.0,0.0)),hash(i+vec2(1.0,0.0)),u.x),
                 mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),u.x),u.y);
    }
    float fbm(vec2 p){
      float v=0.0, a=0.5;
      for(int i=0;i<5;i++){ v+=a*noise(p); p*=2.02; a*=0.5; }
      return v;
    }
    void main(){
      vec2 uv = gl_FragCoord.xy/uRes;
      vec2 p = uv; p.x *= uRes.x/uRes.y; p *= 1.5;
      float t = uTime*0.05;
      vec2 q = vec2(fbm(p+vec2(0.0,t)), fbm(p+vec2(5.2,-t)));
      vec2 r = vec2(fbm(p+3.5*q+vec2(1.7,9.2)+t*0.4),
                    fbm(p+3.5*q+vec2(8.3,2.8)-t*0.4));
      float f = fbm(p+3.5*r);
      float amt = pow(clamp(f,0.0,1.0),1.7);
      // warm boost near the cursor
      vec2 m = uMouse; m.x *= uRes.x/uRes.y;
      float md = distance(p, m*1.5);
      float warm = smoothstep(1.35,0.0,md);
      vec3 base  = vec3(0.020,0.020,0.024);
      vec3 deep  = vec3(0.32,0.18,0.09);
      vec3 amber = vec3(0.86,0.55,0.28);
      vec3 col = mix(base, deep, amt*0.50);
      col = mix(col, amber, amt*amt*0.45*(0.30+1.40*warm));
      col *= 1.0 - 0.34*length(uv-vec2(0.5,0.5));   // gentle vignette
      // keep the centre (where hero text sits) a touch darker
      col *= 0.72 + 0.28*smoothstep(0.16,0.55,length(uv-vec2(0.5,0.5)));
      gl_FragColor = vec4(col, 1.0);
    }`;
  const prog = gl.createProgram();
  const add = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s); };
  add(gl.VERTEX_SHADER, 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }');
  add(gl.FRAGMENT_SHADER, frag);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 3,-1, -1,3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const uRes = gl.getUniformLocation(prog, 'uRes'), uTime = gl.getUniformLocation(prog, 'uTime'), uMouse = gl.getUniformLocation(prog, 'uMouse');

  function resize(){
    canvas.width = Math.max(2, innerWidth * .3 | 0); canvas.height = Math.max(2, innerHeight * .3 | 0);
    gl.viewport(0, 0, canvas.width, canvas.height);
  }
  resize(); addEventListener('resize', resize);
  document.body.prepend(canvas);

  let mx = .5, my = .55, tx = .5, ty = .55, last = -1e3;
  addEventListener('pointermove', e => { tx = e.clientX / innerWidth; ty = 1 - e.clientY / innerHeight; }, { passive: true });
  // Carry the drift on from page to page instead of restarting it.
  const start = Date.now() % 36e5 / 1000 - performance.now() / 1000;
  let next = 0;
  bg.moves = true;
  bg.pause = on => {
    bg.still = on; try { localStorage.setItem(KEY, on ? '1' : ''); } catch {}
    cancelAnimationFrame(next); if (!on) next = requestAnimationFrame(frame);
  };
  addEventListener('resize', () => { if (bg.still){ last = -1e3; next = requestAnimationFrame(frame); } });
  function frame(now){   // the browser stops calling this while the tab is hidden
    if (!bg.still) next = requestAnimationFrame(frame);
    if (now - last < 48) return;
    last = now;
    mx += (tx - mx) * .16; my += (ty - my) * .16;
    gl.uniform2f(uRes, canvas.width, canvas.height);
    gl.uniform1f(uTime, start + now / 1000);
    gl.uniform2f(uMouse, mx, my);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  next = requestAnimationFrame(frame);   // once, even when paused, so there's a picture to hold
})();
