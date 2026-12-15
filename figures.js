/* Малювання схематичної фігурки (SVG) та анімація між двома положеннями. */
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const VIEWBOX = '0 -10 120 104';

  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

  function interp(f1, f2, t) {
    if (!f2 || t === 0) return f1;
    const r = {};
    for (const k in f1) r[k] = f2[k] ? lerp(f1[k], f2[k], t) : f1[k];
    for (const k in f2) if (!r[k]) r[k] = f2[k];
    return r;
  }

  const f = (n) => Math.round(n * 10) / 10;
  const line = (a, b, cls) => `<line class="${cls}" x1="${f(a[0])}" y1="${f(a[1])}" x2="${f(b[0])}" y2="${f(b[1])}"/>`;
  const poly = (pts, cls) => `<polyline class="${cls}" points="${pts.map((p) => f(p[0]) + ',' + f(p[1])).join(' ')}"/>`;

  function toe(j, side, ex) {
    const t = j[side + 't'];
    if (t) return t;
    const foot = j[side + 'f'];
    if (ex.toes && foot[1] > 84) return [foot[0] + 6, Math.min(foot[1] + 1, 91)];
    return null;
  }

  function propSvg(pr, j, t, layer) {
    const isFront = !!pr.front;
    if (layer === 'front' && !isFront) return '';
    if (layer === 'back' && isFront) return '';
    switch (pr.t) {
      case 'wall': {
        const w = pr.w || 6;
        return `<rect class="wall" x="${pr.x}" y="-10" width="${w}" height="103"/>`;
      }
      case 'roller': {
        const r = pr.r || 7;
        const [x, y] = pr.c;
        return `<circle class="roller" cx="${x}" cy="${y}" r="${r}"/><circle class="roller-in" cx="${x}" cy="${y}" r="${r * 0.45}"/>`;
      }
      case 'ball': {
        let c;
        if (pr.at) c = [j[pr.at][0] + pr.d[0], j[pr.at][1] + pr.d[1]];
        else if (pr.c1) c = lerp(pr.c1, pr.c2, t);
        else c = pr.c;
        return `<circle class="ball" cx="${f(c[0])}" cy="${f(c[1])}" r="${pr.r || 4}"/>`;
      }
      case 'band': {
        const a = j[pr.a], b = j[pr.b];
        return `<line class="band" x1="${f(a[0])}" y1="${f(a[1])}" x2="${f(b[0])}" y2="${f(b[1])}"/>`;
      }
      case 'chair': {
        const { x, w, y } = pr;
        return `<path class="chair" d="M${x} ${y - 26} L${x} 92 M${x} ${y} L${x + w} ${y} L${x + w} 92"/>`;
      }
      default:
        return '';
    }
  }

  function render(ex, t) {
    const j = interp(ex.f1, ex.f2, t);
    const front = !!j.ls;
    const ls = j.ls || j.n, rs = j.rs || j.n;
    const lhp = j.lhp || j.p, rhp = j.rhp || j.p;
    const farCls = front ? 'lim' : 'lim far';
    let s = '<line class="floor" x1="-5" y1="93.5" x2="125" y2="93.5"/>';
    const props = ex.props || [];
    for (const pr of props) if (pr.t !== 'band') s += propSvg(pr, j, t, 'back');

    // дальні (ліві) кінцівки
    const lt = toe(j, 'l', ex);
    s += poly(lt ? [lhp, j.lk, j.lf, lt] : [lhp, j.lk, j.lf], farCls);
    s += poly([ls, j.le, j.lh], farCls);

    // тулуб
    if (j.sp) {
      s += `<path class="torso" d="M${f(j.n[0])} ${f(j.n[1])} Q${f(j.sp[0])} ${f(j.sp[1])} ${f(j.p[0])} ${f(j.p[1])}"/>`;
    } else {
      s += line(j.n, j.p, 'torso');
    }
    if (front) {
      s += line(ls, rs, 'torso thin');
      s += line(lhp, rhp, 'torso thin');
    }
    // шия + голова
    s += line(j.n, lerp(j.n, j.h, 0.45), 'neck');
    s += `<circle class="head" cx="${f(j.h[0])}" cy="${f(j.h[1])}" r="6.5"/>`;

    // ближні (праві) кінцівки
    const rt = toe(j, 'r', ex);
    s += poly(rt ? [rhp, j.rk, j.rf, rt] : [rhp, j.rk, j.rf], 'lim');
    s += poly([rs, j.re, j.rh], 'lim');

    for (const pr of props) if (pr.t === 'band') s += propSvg(pr, j, t, 'back');
    for (const pr of props) s += propSvg(pr, j, t, 'front');
    return s;
  }

  function create(ex, cls) {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', VIEWBOX);
    svg.setAttribute('class', 'fig ' + (cls || ''));
    svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = render(ex, 0);
    return svg;
  }

  // Анімовані фігурки: одна спільна петля requestAnimationFrame
  const live = new Set();
  let raf = 0;
  let last = 0;
  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (now - last < 33) return; // ~30 кадрів/с
    last = now;
    for (const item of live) {
      if (!item.svg.isConnected) { live.delete(item); continue; }
      if (item.paused) continue;
      const period = (item.ex.period || 2.6) * 1000;
      const t = (1 - Math.cos(((now - item.t0) / period) * Math.PI * 2)) / 2;
      item.svg.innerHTML = render(item.ex, t);
    }
    if (!live.size) { cancelAnimationFrame(raf); raf = 0; }
  }

  function animate(ex, cls) {
    const svg = create(ex, cls);
    if (ex.f2) {
      const item = { svg, ex, t0: performance.now(), paused: false };
      live.add(item);
      svg._anim = item;
      if (!raf) raf = requestAnimationFrame(loop);
    }
    return svg;
  }

  function setPaused(svg, paused) {
    if (svg && svg._anim) svg._anim.paused = paused;
  }

  window.Figure = { create, animate, setPaused, render };
})();
