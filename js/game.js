/* game.js — 盤面描画・なぞり入力・ヒント・こたえ表示・カウントダウン。
   迷路の生成/解は maze.js、音は audio.js、演出は effects.js に分離。 */
(function (global) {
  'use strict';

  var CFG = global.MazeConfig;
  var THEME = CFG.THEME;
  var SVGNS = 'http://www.w3.org/2000/svg';

  function now() { return (global.performance && performance.now) ? performance.now() : Date.now(); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  function Game(refs, sound) {
    this.canvas = refs.canvas;
    this.ctx = this.canvas.getContext('2d');
    this.svg = refs.svg;
    this.countdownEl = refs.countdownEl;
    this.sound = sound;
    this.particles = new global.Particles();

    // オフスクリーンの盤面（壁・通路）
    this.off = document.createElement('canvas');
    this.offCtx = this.off.getContext('2d');

    this.maze = null;
    this.diff = CFG.DIFFICULTIES[0];
    this.path = [];           // なぞった経路（マスの配列）
    this.livePoint = null;    // 現在のマス内での指先位置（滑らかな描画用）
    this.state = 'idle';      // idle | countdown | playing | won | answer
    this.geo = { cs: 10, ox: 0, oy: 0, w: 0, h: 0, dpr: 1 };

    this.dragging = false;
    this.pointerId = null;
    this.lastErrorAt = 0;
    this.shakeUntil = 0;
    this.hintCells = null;
    this.hintUntil = 0;
    this.timers = [];
    this.answerAnim = null;
    this.last = now();

    this.onWin = null;       // クリア時コールバック（画面遷移は main 側）

    this._bindInput();
    var self = this;
    this._loop = function () { self._frame(); global.requestAnimationFrame(self._loop); };
    global.requestAnimationFrame(this._loop);
  }

  /* ---------- ジオメトリ ---------- */
  Game.prototype.computeGeometry = function () {
    var rect = this.canvas.getBoundingClientRect();
    var w = Math.max(1, Math.round(rect.width));
    var h = Math.max(1, Math.round(rect.height));
    var dpr = Math.min(global.devicePixelRatio || 1, 2);

    this.canvas.width = w * dpr;
    this.canvas.height = h * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.off.width = w * dpr;
    this.off.height = h * dpr;
    this.offCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    var cols = this.maze ? this.maze.cols : this.diff.cols;
    var rows = this.maze ? this.maze.rows : this.diff.rows;
    var pad = Math.max(8, Math.min(w, h) * 0.04);
    var cs = Math.floor(Math.min((w - 2 * pad) / cols, (h - 2 * pad) / rows));
    cs = Math.max(6, cs);
    var gw = cs * cols, gh = cs * rows;
    this.geo = { cs: cs, ox: Math.round((w - gw) / 2), oy: Math.round((h - gh) / 2), w: w, h: h, dpr: dpr, gw: gw, gh: gh };
  };

  Game.prototype.center = function (cell) {
    var g = this.geo;
    return { x: g.ox + (cell.x + 0.5) * g.cs, y: g.oy + (cell.y + 0.5) * g.cs };
  };

  Game.prototype.cellAt = function (px, py) {
    var g = this.geo;
    if (px < g.ox - g.cs * 0.6 || px > g.ox + g.gw + g.cs * 0.6) return null;
    if (py < g.oy - g.cs * 0.6 || py > g.oy + g.gh + g.cs * 0.6) return null;
    var x = clamp(Math.floor((px - g.ox) / g.cs), 0, this.maze.cols - 1);
    var y = clamp(Math.floor((py - g.oy) / g.cs), 0, this.maze.rows - 1);
    return { x: x, y: y };
  };

  /* ---------- 盤面の事前描画 ---------- */
  Game.prototype.renderBoard = function () {
    var ctx = this.offCtx, g = this.geo, m = this.maze;
    ctx.clearRect(0, 0, g.w, g.h);

    // 盤の枠（角丸）
    var r = Math.min(28, g.cs);
    roundRect(ctx, g.ox - g.cs * 0.5, g.oy - g.cs * 0.5, g.gw + g.cs, g.gh + g.cs, r);
    ctx.fillStyle = THEME.wall;
    ctx.fill();

    // 通路（白い太線）。影 → 本体の2層でやわらかく。
    var lw = g.cs * 0.62;
    function strokePass(color, width, offY) {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.translate(0, offY || 0);
      for (var y = 0; y < m.rows; y++) {
        for (var x = 0; x < m.cols; x++) {
          var cx = g.ox + (x + 0.5) * g.cs;
          var cy = g.oy + (y + 0.5) * g.cs;
          // 中心の丸
          ctx.beginPath();
          ctx.arc(cx, cy, width * 0.5, 0, Math.PI * 2);
          ctx.fill();
          if (m.openTo(x, y, global.MazeDirs.E)) {
            ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + g.cs, cy); ctx.stroke();
          }
          if (m.openTo(x, y, global.MazeDirs.S)) {
            ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx, cy + g.cs); ctx.stroke();
          }
        }
      }
      ctx.restore();
    }
    strokePass(THEME.corridorShadow, lw, g.cs * 0.06); // 影
    strokePass(THEME.corridor, lw, 0);                 // 本体
  };

  /* ---------- ゲーム制御 ---------- */
  Game.prototype.setDifficulty = function (diff) { this.diff = diff; };

  Game.prototype.newMaze = function () {
    this._clearTimers();
    this.hideAnswer();
    this.maze = new global.Maze(this.diff.cols, this.diff.rows);
    this.path = [{ x: this.maze.start.x, y: this.maze.start.y }];
    this.livePoint = null;
    this.dragging = false;
    this.hintCells = null;
    this.hintUntil = 0;
    this.particles.clear();
    this.state = 'idle';
    this.computeGeometry();
    this.renderBoard();
  };

  // なぞりだけ消す（迷路はそのまま）
  Game.prototype.resetTrace = function () {
    if (this.state === 'won') return;
    this.path = [{ x: this.maze.start.x, y: this.maze.start.y }];
    this.livePoint = null;
    this.dragging = false;
    this.particles.clear();
    if (this.state !== 'countdown') this.state = 'playing';
  };

  Game.prototype.startCountdown = function () {
    var self = this;
    this._clearTimers();
    this.state = 'countdown';
    var n = CFG.COUNTDOWN_FROM;
    var el = this.countdownEl;

    function show(text, big) {
      el.textContent = text;
      el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
      el.classList.toggle('go', !!big);
      el.style.display = 'flex';
    }
    function tickStep(i) {
      if (i > 0) {
        show(String(i), false);
        self.sound.tick();
        self.timers.push(setTimeout(function () { tickStep(i - 1); }, 800));
      } else {
        show('スタート！', true);
        self.sound.go();
        self.state = 'playing';
        self.timers.push(setTimeout(function () { el.style.display = 'none'; }, 700));
      }
    }
    tickStep(n);
  };

  Game.prototype._clearTimers = function () {
    for (var i = 0; i < this.timers.length; i++) clearTimeout(this.timers[i]);
    this.timers.length = 0;
  };

  /* ---------- 入力 ---------- */
  Game.prototype._bindInput = function () {
    var self = this;
    var c = this.canvas;
    function pos(e) {
      var rect = c.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    }
    c.addEventListener('pointerdown', function (e) {
      if (self.state !== 'playing') return;
      var p = pos(e);
      var cell = self.cellAt(p.x, p.y);
      if (!cell) return;
      var idx = self._indexInPath(cell);
      var end = self.path[self.path.length - 1];
      var grab = idx !== -1 || self.maze.areConnected(end, cell);
      if (!grab) return; // 線の近く以外からは始めない（誤操作防止）
      self.dragging = true;
      self.pointerId = e.pointerId;
      try { c.setPointerCapture(e.pointerId); } catch (err) {}
      e.preventDefault();
      self._step(cell, p.x, p.y);
    }, { passive: false });

    c.addEventListener('pointermove', function (e) {
      if (!self.dragging || e.pointerId !== self.pointerId) return;
      e.preventDefault();
      var p = pos(e);
      var cell = self.cellAt(p.x, p.y);
      self._step(cell, p.x, p.y);
    }, { passive: false });

    function end(e) {
      if (e.pointerId !== self.pointerId) return;
      self.dragging = false;
      self.pointerId = null;
      self.livePoint = null;
    }
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
  };

  Game.prototype._indexInPath = function (cell) {
    for (var i = 0; i < this.path.length; i++) {
      if (this.path[i].x === cell.x && this.path[i].y === cell.y) return i;
    }
    return -1;
  };

  Game.prototype._step = function (cell, px, py) {
    if (!cell || this.state !== 'playing') return;
    var end = this.path[this.path.length - 1];

    if (cell.x === end.x && cell.y === end.y) {
      this.livePoint = { x: px, y: py }; // 同じマス内：指先を滑らかに表示
      return;
    }

    var idx = this._indexInPath(cell);
    if (idx !== -1) {
      // すでに通ったマス → そこまで戻す（自然なやり直し）
      if (idx < this.path.length - 1) {
        this.path.length = idx + 1;
        this.livePoint = { x: px, y: py };
        this.sound.step();
      }
      return;
    }

    if (this.maze.areConnected(end, cell)) {
      this.path.push(cell);
      this.livePoint = null;
      var c = this.center(cell);
      this.particles.sparkle(c.x, c.y, 4);
      this.sound.step();
      if (cell.x === this.maze.goal.x && cell.y === this.maze.goal.y) this._win();
      return;
    }

    // 隣なのにつながっていない＝壁。やさしく止める。
    var dist = Math.abs(cell.x - end.x) + Math.abs(cell.y - end.y);
    if (dist === 1) this._gentleError(px, py);
  };

  Game.prototype._gentleError = function (px, py) {
    var t = now();
    if (t - this.lastErrorAt < CFG.ERROR_COOLDOWN_MS) return;
    this.lastErrorAt = t;
    this.shakeUntil = t + 240;
    this.sound.bump();
    if (global.navigator && navigator.vibrate) navigator.vibrate(28);
  };

  Game.prototype._win = function () {
    this.state = 'won';
    this.dragging = false;
    this.livePoint = null;
    var c = this.center(this.maze.goal);
    this.particles.burst(c.x, c.y, 46);
    this.particles.burst(c.x, c.y, 24);
    this.sound.fanfare();
    if (global.navigator && navigator.vibrate) navigator.vibrate([0, 40, 60, 40]);
    var self = this;
    this.timers.push(setTimeout(function () { if (self.onWin) self.onWin(); }, 700));
  };

  /* ---------- ヒント ---------- */
  Game.prototype.showHint = function () {
    if (this.state !== 'playing' || !this.maze.solution.length) return;
    var sol = this.maze.solution;
    var matchLen = 0;
    while (matchLen < this.path.length && matchLen < sol.length &&
           this.path[matchLen].x === sol[matchLen].x && this.path[matchLen].y === sol[matchLen].y) {
      matchLen++;
    }
    var start = Math.max(0, matchLen - 1);
    this.hintCells = sol.slice(start, start + CFG.HINT_CELLS + 1);
    this.hintUntil = now() + CFG.HINT_MS;
    this.sound.sparkle();
  };

  /* ---------- こたえ（SVGアニメーション） ---------- */
  Game.prototype.showAnswer = function () {
    if (!this.maze || !this.maze.solution.length) return;
    this.state = 'answer';
    this.dragging = false;
    this.livePoint = null;
    this._buildAnswerSVG();
  };

  Game.prototype.hideAnswer = function () {
    if (this.answerAnim) { cancelAnimationFrame(this.answerAnim); this.answerAnim = null; }
    while (this.svg.firstChild) this.svg.removeChild(this.svg.firstChild);
    this.svg.style.display = 'none';
    if (this.state === 'answer') this.state = 'playing';
  };

  Game.prototype._buildAnswerSVG = function () {
    var g = this.geo, self = this;
    var svg = this.svg;
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    svg.setAttribute('viewBox', '0 0 ' + g.w + ' ' + g.h);
    svg.style.display = 'block';

    // defs: 発光フィルタ＋グラデーション
    var defs = el('defs');
    var filt = el('filter', { id: 'mzGlow', x: '-30%', y: '-30%', width: '160%', height: '160%' });
    filt.appendChild(el('feGaussianBlur', { stdDeviation: Math.max(2, g.cs * 0.18), result: 'b' }));
    var merge = el('feMerge');
    merge.appendChild(el('feMergeNode', { in: 'b' }));
    merge.appendChild(el('feMergeNode', { in: 'SourceGraphic' }));
    filt.appendChild(merge);
    defs.appendChild(filt);
    var grad = el('linearGradient', { id: 'mzGrad', x1: '0', y1: '0', x2: '1', y2: '1' });
    grad.appendChild(el('stop', { offset: '0', 'stop-color': '#a0e9ff' }));
    grad.appendChild(el('stop', { offset: '0.5', 'stop-color': this.diff.accent }));
    grad.appendChild(el('stop', { offset: '1', 'stop-color': '#fff3a0' }));
    defs.appendChild(grad);
    svg.appendChild(defs);

    var d = this._solutionPathD();
    var glow = el('path', { d: d, fill: 'none', stroke: 'url(#mzGrad)', 'stroke-width': g.cs * 0.5,
      'stroke-linecap': 'round', 'stroke-linejoin': 'round', filter: 'url(#mzGlow)', opacity: '0.55' });
    var line = el('path', { d: d, fill: 'none', stroke: '#ffffff', 'stroke-width': Math.max(3, g.cs * 0.2),
      'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    svg.appendChild(glow);
    svg.appendChild(line);

    var comet = el('circle', { r: Math.max(4, g.cs * 0.22), fill: '#ffffff', filter: 'url(#mzGlow)' });
    svg.appendChild(comet);

    var L = line.getTotalLength();
    line.style.strokeDasharray = L; line.style.strokeDashoffset = L;
    glow.style.strokeDasharray = L; glow.style.strokeDashoffset = L;

    var dur = 1500;
    var t0 = now();
    function frame() {
      var p = clamp((now() - t0) / dur, 0, 1);
      var e = 1 - Math.pow(1 - p, 3); // ease-out
      line.style.strokeDashoffset = L * (1 - e);
      glow.style.strokeDashoffset = L * (1 - e);
      var pt = line.getPointAtLength(L * e);
      comet.setAttribute('cx', pt.x);
      comet.setAttribute('cy', pt.y);
      comet.setAttribute('opacity', p < 1 ? 1 : 0);
      if (p < 1) {
        self.answerAnim = requestAnimationFrame(frame);
      } else {
        self.answerAnim = null;
        self._ripple(svg, self.center(self.maze.goal));
        self.sound.sparkle();
      }
    }
    if (this.sound) this.sound.sparkle();
    this.answerAnim = requestAnimationFrame(frame);
  };

  Game.prototype._solutionPathD = function () {
    var sol = this.maze.solution, d = '';
    for (var i = 0; i < sol.length; i++) {
      var c = this.center(sol[i]);
      d += (i === 0 ? 'M' : 'L') + c.x.toFixed(1) + ' ' + c.y.toFixed(1) + ' ';
    }
    return d;
  };

  Game.prototype._ripple = function (svg, p) {
    for (var k = 0; k < 3; k++) {
      var circ = el('circle', { cx: p.x, cy: p.y, r: this.geo.cs * 0.3, fill: 'none',
        stroke: '#fff3a0', 'stroke-width': 3, opacity: '0.9' });
      var anim = el('animate', { attributeName: 'r', from: this.geo.cs * 0.3,
        to: this.geo.cs * 2.4, dur: '1.1s', begin: (k * 0.22) + 's', repeatCount: 'indefinite' });
      var anim2 = el('animate', { attributeName: 'opacity', from: '0.9', to: '0',
        dur: '1.1s', begin: (k * 0.22) + 's', repeatCount: 'indefinite' });
      circ.appendChild(anim); circ.appendChild(anim2);
      svg.appendChild(circ);
    }
  };

  /* ---------- 描画ループ ---------- */
  Game.prototype._frame = function () {
    var t = now();
    var dt = Math.min(0.05, (t - this.last) / 1000);
    this.last = t;
    if (!this.maze) return; // 迷路がまだ無い（タイトル等）間は描画しない
    var ctx = this.ctx, g = this.geo;

    this.particles.update(dt);
    if (this.hintCells && t > this.hintUntil) this.hintCells = null;

    ctx.clearRect(0, 0, g.w, g.h);
    ctx.save();
    // 壁にぶつかった時のやさしい揺れ
    if (t < this.shakeUntil) {
      var rem = (this.shakeUntil - t) / 240;
      var dx = Math.sin(t * 0.05) * 6 * rem;
      var dy = Math.cos(t * 0.045) * 4 * rem;
      ctx.translate(dx, dy);
    }

    ctx.drawImage(this.off, 0, 0, g.w, g.h);
    this._drawStart(ctx, t);
    if (this.hintCells) this._drawHint(ctx, t);
    this._drawTrace(ctx);
    this._drawGoal(ctx, t);
    if (this.state === 'playing') this._drawFinger(ctx, t);
    this.particles.draw(ctx);
    ctx.restore();
  };

  Game.prototype._drawStart = function (ctx, t) {
    var c = this.center(this.maze.start), g = this.geo;
    var pulse = this.path.length <= 1 ? (0.5 + 0.5 * Math.sin(t * 0.006)) : 0.3;
    ctx.save();
    ctx.globalAlpha = 0.35 + 0.4 * pulse;
    ctx.fillStyle = THEME.start;
    ctx.beginPath(); ctx.arc(c.x, c.y, g.cs * (0.36 + 0.12 * pulse), 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    drawEmoji(ctx, '🏁', c.x, c.y, g.cs * 0.62);
  };

  Game.prototype._drawGoal = function (ctx, t) {
    var c = this.center(this.maze.goal), g = this.geo;
    var pulse = 0.5 + 0.5 * Math.sin(t * 0.005);
    ctx.save();
    ctx.globalAlpha = 0.3 + 0.35 * pulse;
    ctx.fillStyle = THEME.goal;
    ctx.beginPath(); ctx.arc(c.x, c.y, g.cs * (0.34 + 0.12 * pulse), 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    drawEmoji(ctx, '🏆', c.x, c.y, g.cs * 0.62);
  };

  Game.prototype._drawFinger = function (ctx, t) {
    if (this.path.length < 1) return;
    var end = this.path[this.path.length - 1];
    if (end.x === this.maze.goal.x && end.y === this.maze.goal.y) return;
    var c = this.livePoint || this.center(end);
    var g = this.geo;
    var pulse = 0.5 + 0.5 * Math.sin(t * 0.008);
    ctx.save();
    ctx.strokeStyle = this.diff.accent;
    ctx.globalAlpha = 0.5 + 0.4 * pulse;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(c.x, c.y, g.cs * (0.22 + 0.1 * pulse), 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  };

  Game.prototype._tracePoints = function () {
    var pts = [];
    for (var i = 0; i < this.path.length; i++) pts.push(this.center(this.path[i]));
    if (this.livePoint && this.state === 'playing') pts.push(this.livePoint);
    return pts;
  };

  Game.prototype._drawTrace = function (ctx) {
    if (this.path.length < 1) return;
    var pts = this._tracePoints(), g = this.geo;
    if (pts.length === 1) {
      ctx.save();
      ctx.fillStyle = this.diff.accent;
      ctx.beginPath(); ctx.arc(pts[0].x, pts[0].y, g.cs * 0.18, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.beginPath(); ctx.arc(pts[0].x, pts[0].y, g.cs * 0.07, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      return;
    }
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // 発光（外側のにじみ）
    ctx.strokeStyle = this.diff.accent;
    ctx.shadowColor = this.diff.accent;
    ctx.shadowBlur = g.cs * 0.55;
    ctx.lineWidth = g.cs * 0.50;
    ctx.globalAlpha = 0.9;
    stroke(ctx, pts);
    // 本体（はっきり・不透明な鮮やか色）
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
    ctx.strokeStyle = this.diff.accent;
    ctx.lineWidth = g.cs * 0.40;
    stroke(ctx, pts);
    // つや（中央の細い明るいライン）
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = g.cs * 0.12;
    stroke(ctx, pts);
    ctx.restore();
  };

  Game.prototype._drawHint = function (ctx, t) {
    var pts = [], g = this.geo;
    for (var i = 0; i < this.hintCells.length; i++) pts.push(this.center(this.hintCells[i]));
    if (pts.length < 2) return;
    var fade = clamp((this.hintUntil - t) / 400, 0, 1);
    ctx.save();
    ctx.globalAlpha = 0.85 * fade;
    ctx.strokeStyle = '#9bf6ff';
    ctx.shadowColor = '#9bf6ff';
    ctx.shadowBlur = 14;
    ctx.lineWidth = g.cs * 0.22;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.setLineDash([g.cs * 0.06, g.cs * 0.34]);
    ctx.lineDashOffset = -(t * 0.06) % 10000;
    stroke(ctx, pts);
    ctx.restore();
  };

  /* ---------- リサイズ ---------- */
  Game.prototype.resize = function () {
    if (!this.maze) return;
    this.computeGeometry();
    this.renderBoard();
    if (this.state === 'answer') this._buildAnswerSVG();
  };

  /* ---------- 補助 ---------- */
  function stroke(ctx, pts) {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
  }

  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawEmoji(ctx, ch, x, y, size) {
    ctx.save();
    ctx.font = size + 'px "Segoe UI Emoji","Apple Color Emoji",sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(ch, x, y + size * 0.04);
    ctx.restore();
  }

  function el(name, attrs) {
    var node = document.createElementNS(SVGNS, name);
    if (attrs) for (var k in attrs) if (attrs.hasOwnProperty(k)) node.setAttribute(k, attrs[k]);
    return node;
  }

  global.MazeGame = Game;
})(window);
