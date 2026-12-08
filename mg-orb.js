/* ============================================================================
   MediaGrabber Pro – glass orb loader (WebGL) + no-white-flash start-up.
   • Loaded in <head> of every page, so it runs before anything is painted.
   • Paints the page background dark (or light, if the user chose light mode) immediately.
   • After a pull-to-refresh it keeps a full-screen cover with the orb on screen until the new page has loaded,
     so the screen never turns white.
   • Main site = purple orb.  VIP site = the original rainbow orb.
   Touches nothing in localStorage / IndexedDB except reading the theme, and a short-lived sessionStorage flag.
   ========================================================================== */
(function (W, D) {
  'use strict';
  if (W.MGOrb) return;

  var VS = 'attribute vec2 a;varying vec2 v;void main(){v=a;gl_Position=vec4(a,0.,1.);}';
  var FS = [
    'precision highp float;varying vec2 v;uniform float uT,uA,uP;',
    'vec3 ramp(vec3 c0,vec3 c1,vec3 c2,vec3 c3,vec3 c4,float x){x=clamp(x,0.,1.)*4.;',
    ' if(x<1.)return mix(c0,c1,x);if(x<2.)return mix(c1,c2,x-1.);if(x<3.)return mix(c2,c3,x-2.);return mix(c3,c4,x-3.);}',
    'vec3 rb(float x){',
    ' vec3 o=ramp(vec3(1.,.58,.26),vec3(.96,.8,.55),vec3(.55,.78,.95),vec3(.28,.5,1.),vec3(.55,.42,.92),x);',
    ' vec3 p=ramp(vec3(.78,.56,1.),vec3(.96,.82,1.),vec3(.64,.7,1.),vec3(.42,.34,1.),vec3(.62,.26,.94),x);',
    ' return mix(o,p,uP);}',
    'void main(){',
    ' vec2 q=v/0.56;float r=length(q);',
    ' float T=mod(uT,3.)/3.*6.28318;float s=.5-.5*cos(T);',
    ' float cy=mix(-.78,-.04,s);float R0=mix(1.28,.84,s);float w=mix(.62,.34,s);',
    ' float d=length(q-vec2(0.,cy));float x=(R0-d)/w;',
    ' float band=smoothstep(0.,.12,x)*smoothstep(1.05,.55,x);',
    ' vec3 col=rb(x*.92)*band*.8;',
    ' for(int i=1;i<3;i++){float fi=float(i);float R=R0*(1.-.3*fi);float xx=(R-d)/(w*.55);',
    '  float b=smoothstep(0.,.12,xx)*smoothstep(1.,.5,xx)*(.28/fi)*smoothstep(.35,.9,s);col+=rb(xx*.9)*b;}',
    ' vec3 base=mix(vec3(.17,.19,.25),vec3(.44,.49,.6),smoothstep(.3,-.95,q.y)*.9);base*=mix(.6,1.,smoothstep(1.,.4,r));',
    ' base=mix(base,base*vec3(.92,.8,1.18)+vec3(.02,0.,.05),uP);',
    ' float inside=smoothstep(1.,.985,r);',
    ' col=base*.8+col;',
    ' float cu=mix(-.14,.3,s);float sz=mix(1.,.55,s);',
    ' float g=exp(-length(vec2(q.x*4.5,(q.y-cu)*3.2))*3.6)*.95;',
    ' float vl=exp(-abs(abs(q.x)*1.25-(cu-q.y)*.75)*16.)*.7*step(q.y,cu)*exp(-(cu-q.y)*2.2);',
    ' float sp=exp(-abs(q.x)*55.)*exp(-abs(q.y-cu-.12)*5.)*1.0;',
    ' vec3 lit=mix(vec3(1.,.95,.9),vec3(.95,.9,1.),uP)*(g*1.1+vl*.9*sz+sp);',
    ' col+=lit;col=1.-exp(-col*1.25);',
    ' vec3 tint=mix(vec3(1.,.62,.3),vec3(.4,.62,1.),smoothstep(-.7,.7,-q.y*.7+q.x*.35));',
    ' tint=mix(tint,mix(vec3(.78,.5,1.),vec3(.45,.42,1.),smoothstep(-.7,.7,-q.y*.7+q.x*.35)),uP);',
    ' float rim=smoothstep(.78,.99,r)*smoothstep(1.03,.99,r);col+=tint*rim*.5;',
    ' float glow=exp(-(r-1.)*7.5)*step(1.,r)*.2;',
    ' float a=clamp(inside*.92+rim*.3,0.,1.);',
    ' vec3 outc=col*inside+tint*glow;',
    ' float al=clamp(a+glow*.9,0.,1.)*uA;',
    ' gl_FragColor=vec4(min(outc*uA,vec3(al)),al);',
    '}'].join('\n');

  function make(cv) {
    var gl = null;
    try { gl = cv.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: true }) || cv.getContext('experimental-webgl'); } catch (e) {}
    if (!gl) return null;
    function sh(t, s) { var o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error('orb shader'); return o; }
    var pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); gl.useProgram(pr);
    var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    var l = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0);
    var uT = gl.getUniformLocation(pr, 'uT'), uA = gl.getUniformLocation(pr, 'uA'), uP = gl.getUniformLocation(pr, 'uP');
    return {
      draw: function (t, a, purple) {
        gl.viewport(0, 0, cv.width, cv.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform1f(uT, t); gl.uniform1f(uA, a); gl.uniform1f(uP, purple ? 1 : 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    };
  }

  /* ---------- helpers ---------- */
  function ls(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function vipPath() { return /index(?:%20| )\((?:3|4)\)\.html$/i.test(location.pathname); }
  function bgFor(vip) {
    if (ls('mgp_theme') === 'light') return '#f9fafb';
    return vip ? '#05030a' : '#05070f';
  }

  /* Full-screen cover with the orb in the middle. Returns { el, stop, hide }. */
  function cover(o) {
    o = o || {};
    var el = D.createElement('div');
    el.id = 'mgOrbCover';
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;z-index:2147483200;display:flex;align-items:center;justify-content:center;background:' + (o.bg || bgFor(false)) + ';opacity:' + (o.fade ? 0 : 1) + ';transition:opacity .28s ease';
    var SIZE = 220, dpr = Math.min(W.devicePixelRatio || 1, 2), cv = D.createElement('canvas');
    cv.width = cv.height = Math.round(SIZE * dpr); cv.style.cssText = 'width:' + SIZE + 'px;height:' + SIZE + 'px;display:block';
    var orb = null; try { orb = make(cv); } catch (e) { orb = null; }
    if (orb) el.appendChild(cv);
    else {
      var sp = D.createElement('div');
      sp.style.cssText = 'width:84px;height:84px;border-radius:50%;background:conic-gradient(#ffb36b,#ffe7a8,#8fd0ff,#5b86ff,#ffb36b);-webkit-mask:radial-gradient(circle,transparent 58%,#000 60%);mask:radial-gradient(circle,transparent 58%,#000 60%)';
      try { sp.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(360deg)' }], { duration: 1000, iterations: Infinity }); } catch (e) {}
      el.appendChild(sp);
    }
    (D.body || D.documentElement).appendChild(el);
    if (o.fade) { requestAnimationFrame(function () { requestAnimationFrame(function () { el.style.opacity = '1'; }); }); }
    var raf = 0, t0 = (typeof performance !== 'undefined' ? performance.now() : Date.now()), off = o.phase || 2.1, stopped = false;
    function loop(ts) { if (stopped) return; if (orb) orb.draw((ts - t0) / 1000 + off, 1, o.tint); raf = requestAnimationFrame(loop); }
    raf = requestAnimationFrame(loop);
    function stop() { stopped = true; cancelAnimationFrame(raf); }
    return {
      el: el, stop: stop,
      hide: function () { el.style.opacity = '0'; setTimeout(function () { stop(); if (el.parentNode) el.parentNode.removeChild(el); }, 340); }
    };
  }

  W.MGOrb = { make: make, cover: cover, bg: bgFor };

  /* ---------- runs immediately, before first paint ---------- */
  try { D.documentElement.style.backgroundColor = bgFor(vipPath()); } catch (e) {}

  var flag = null;
  try { flag = JSON.parse(sessionStorage.getItem('mg_ptr_reload') || 'null'); sessionStorage.removeItem('mg_ptr_reload'); } catch (e) { flag = null; }
  if (flag && flag.t && Date.now() - flag.t < 20000) {
    try { D.documentElement.style.backgroundColor = flag.bg || bgFor(vipPath()); } catch (e) {}
    var c = cover({ bg: flag.bg, tint: flag.tint, phase: 2.1 + (Date.now() - flag.t) / 1000 }), shownAt = Date.now(), gone = false;
    var finish = function () {
      if (gone) return; gone = true;
      setTimeout(function () { c.hide(); }, Math.max(0, 900 - (Date.now() - shownAt)));
    };
    if (D.readyState === 'complete') finish(); else W.addEventListener('load', finish);
    setTimeout(finish, 12000);
  }
})(window, document);
