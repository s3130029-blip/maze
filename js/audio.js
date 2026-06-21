/* audio.js — Web Audio で効果音を合成（外部素材なし）。ON/OFF 切替対応。 */
(function (global) {
  'use strict';

  function SoundManager(enabled) {
    this.enabled = enabled !== false;
    this.ctx = null;
  }

  // ユーザー操作の中で呼ぶ（モバイルは自動再生不可のため）
  SoundManager.prototype.unlock = function () {
    if (!this.ctx) {
      var AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return;
      try { this.ctx = new AC(); } catch (e) { this.ctx = null; return; }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  };

  SoundManager.prototype.setEnabled = function (on) {
    this.enabled = !!on;
    if (on) this.unlock();
  };

  // 単音を鳴らす
  SoundManager.prototype._tone = function (opts) {
    if (!this.enabled || !this.ctx) return;
    var ctx = this.ctx;
    var t0 = ctx.currentTime + (opts.delay || 0);
    var dur = opts.dur || 0.15;
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = opts.type || 'sine';
    osc.frequency.setValueAtTime(opts.freq, t0);
    if (opts.toFreq) {
      osc.frequency.exponentialRampToValueAtTime(opts.toFreq, t0 + dur);
    }
    var vol = opts.gain == null ? 0.18 : opts.gain;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  };

  // 正しい道を一歩進んだ：軽い音
  SoundManager.prototype.step = function () {
    this._tone({ freq: 660, toFreq: 880, dur: 0.09, type: 'triangle', gain: 0.10 });
  };

  // 壁に当たった：やさしい低めの音
  SoundManager.prototype.bump = function () {
    this._tone({ freq: 200, toFreq: 130, dur: 0.16, type: 'sine', gain: 0.13 });
  };

  // カウントダウンのピッ
  SoundManager.prototype.tick = function () {
    this._tone({ freq: 520, dur: 0.12, type: 'square', gain: 0.10 });
  };

  // スタートのポーン
  SoundManager.prototype.go = function () {
    this._tone({ freq: 440, toFreq: 880, dur: 0.30, type: 'sawtooth', gain: 0.14 });
  };

  // ヒント表示
  SoundManager.prototype.sparkle = function () {
    this._tone({ freq: 1200, toFreq: 1800, dur: 0.18, type: 'triangle', gain: 0.08 });
  };

  // ゴール：ファンファーレ（アルペジオ）
  SoundManager.prototype.fanfare = function () {
    var notes = [523.25, 659.25, 783.99, 1046.5]; // C E G C
    for (var i = 0; i < notes.length; i++) {
      this._tone({ freq: notes[i], dur: 0.22, delay: i * 0.12, type: 'triangle', gain: 0.16 });
    }
    // きらめきの高音
    this._tone({ freq: 1568, dur: 0.5, delay: 0.5, type: 'sine', gain: 0.10 });
    this._tone({ freq: 2093, dur: 0.5, delay: 0.62, type: 'sine', gain: 0.08 });
  };

  global.SoundManager = SoundManager;
})(window);
