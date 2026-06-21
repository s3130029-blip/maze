/* effects.js — キャンバス上のキラキラ／弾けるパーティクル。 */
(function (global) {
  'use strict';

  var SPARKLE_COLORS = ['#fff3a0', '#ffd166', '#9bf6ff', '#ffadad', '#caffbf', '#bdb2ff'];

  function rand(a, b) { return a + Math.random() * (b - a); }
  function pick(arr) { return arr[(Math.random() * arr.length) | 0]; }

  function Particles() {
    this.items = [];
  }

  // 軌跡に沿った小さなキラキラ
  Particles.prototype.sparkle = function (x, y, n) {
    n = n || 4;
    for (var i = 0; i < n; i++) {
      var a = rand(0, Math.PI * 2);
      var sp = rand(20, 90);
      this.items.push({
        x: x, y: y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 30,
        life: 1, decay: rand(1.2, 2.0),
        size: rand(2, 5),
        color: pick(SPARKLE_COLORS),
        g: 120, star: Math.random() < 0.4,
      });
    }
  };

  // ゴールでパッと弾ける
  Particles.prototype.burst = function (x, y, n) {
    n = n || 40;
    for (var i = 0; i < n; i++) {
      var a = rand(0, Math.PI * 2);
      var sp = rand(80, 320);
      this.items.push({
        x: x, y: y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 1, decay: rand(0.7, 1.4),
        size: rand(3, 8),
        color: pick(SPARKLE_COLORS),
        g: 220, star: Math.random() < 0.6,
      });
    }
  };

  Particles.prototype.update = function (dt) {
    var items = this.items;
    for (var i = items.length - 1; i >= 0; i--) {
      var p = items[i];
      p.life -= p.decay * dt;
      if (p.life <= 0) { items.splice(i, 1); continue; }
      p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  };

  Particles.prototype.draw = function (ctx) {
    var items = this.items;
    ctx.save();
    for (var i = 0; i < items.length; i++) {
      var p = items[i];
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
      ctx.fillStyle = p.color;
      if (p.star) {
        drawStar(ctx, p.x, p.y, p.size * 1.4 * p.life + p.size * 0.4);
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * p.life + 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  };

  Particles.prototype.clear = function () { this.items.length = 0; };
  Particles.prototype.count = function () { return this.items.length; };

  function drawStar(ctx, cx, cy, r) {
    var spikes = 5, rot = -Math.PI / 2, step = Math.PI / spikes;
    ctx.beginPath();
    for (var i = 0; i < spikes; i++) {
      ctx.lineTo(cx + Math.cos(rot) * r, cy + Math.sin(rot) * r);
      rot += step;
      ctx.lineTo(cx + Math.cos(rot) * r * 0.45, cy + Math.sin(rot) * r * 0.45);
      rot += step;
    }
    ctx.closePath();
    ctx.fill();
  }

  global.Particles = Particles;
})(window);
