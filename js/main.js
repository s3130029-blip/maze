/* main.js — 画面遷移・ボタン配線・設定保存・誤操作対策。 */
(function (global) {
  'use strict';

  var CFG = global.MazeConfig;
  var doc = document;
  var $ = function (id) { return doc.getElementById(id); };

  /* ---------- 設定の保存（localStorage） ---------- */
  function loadBool(key, def) {
    try { var v = localStorage.getItem(key); return v === null ? def : v === '1'; }
    catch (e) { return def; }
  }
  function saveBool(key, v) { try { localStorage.setItem(key, v ? '1' : '0'); } catch (e) {} }
  function loadStr(key, def) {
    try { var v = localStorage.getItem(key); return v === null ? def : v; }
    catch (e) { return def; }
  }
  function saveStr(key, v) { try { localStorage.setItem(key, v); } catch (e) {} }
  function loadInt(key, def) {
    try { var v = parseInt(localStorage.getItem(key), 10); return isNaN(v) ? def : v; }
    catch (e) { return def; }
  }

  /* ---------- 初期化 ---------- */
  var soundOn = loadBool(CFG.STORAGE.sound, true);
  var sound = new global.SoundManager(soundOn);

  var game = new global.MazeGame({
    canvas: $('board'),
    svg: $('answer'),
    countdownEl: $('countdown'),
  }, sound);

  // 直近の難易度
  var savedDiff = CFG.byId(loadStr(CFG.STORAGE.difficulty, 'easy'));
  game.setDifficulty(savedDiff);

  /* ---------- 画面遷移 ---------- */
  function showScreen(id) {
    var screens = doc.querySelectorAll('.screen');
    for (var i = 0; i < screens.length; i++) screens[i].classList.remove('is-active');
    $(id).classList.add('is-active');
  }

  function goTitle() {
    hideClear();
    game.hideAnswer();
    showScreen('screen-title');
  }
  function goDifficulty() {
    hideClear();
    game.hideAnswer();
    showScreen('screen-difficulty');
  }
  function startGame(diff) {
    game.setDifficulty(diff);
    saveStr(CFG.STORAGE.difficulty, diff.id);
    $('game-diff-label').textContent = diff.emoji + ' ' + diff.label;
    hideClear();
    showScreen('screen-game');
    // レイアウト確定後に迷路生成＋カウントダウン
    global.requestAnimationFrame(function () {
      global.requestAnimationFrame(function () {
        game.newMaze();
        game.startCountdown();
      });
    });
  }

  /* ---------- 難易度ボタン生成 ---------- */
  (function buildDiff() {
    var list = $('diff-list');
    CFG.DIFFICULTIES.forEach(function (d) {
      var b = doc.createElement('button');
      b.className = 'btn diff-btn';
      b.style.setProperty('--accent', d.accent);
      b.innerHTML = '<span class="diff-emoji">' + d.emoji + '</span>' +
                    '<span class="diff-label">' + d.label + '</span>' +
                    '<span class="diff-size">' + d.cols + '×' + d.rows + '</span>';
      b.addEventListener('click', function () { sound.unlock(); startGame(d); });
      list.appendChild(b);
    });
  })();

  /* ---------- クリア演出 ---------- */
  function showClear() {
    var n = loadInt(CFG.STORAGE.clears, 0) + 1;
    saveInt(CFG.STORAGE.clears, n);
    $('clear-sub').textContent = 'よく できました！（クリア ' + n + 'かい）';
    var card = doc.querySelector('.clear-card');
    card.classList.remove('pop'); void card.offsetWidth; card.classList.add('pop');
    spawnConfetti();
    $('clear').classList.add('is-on');
  }
  function hideClear() {
    $('clear').classList.remove('is-on');
    var layer = $('confetti');
    while (layer.firstChild) layer.removeChild(layer.firstChild);
  }
  function saveInt(key, v) { try { localStorage.setItem(key, String(v)); } catch (e) {} }

  function spawnConfetti() {
    var layer = $('confetti');
    while (layer.firstChild) layer.removeChild(layer.firstChild);
    var colors = ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#6a4c93', '#ff9ce0'];
    var N = 90;
    for (var i = 0; i < N; i++) {
      var s = doc.createElement('i');
      s.className = 'confetti-piece';
      s.style.left = (Math.random() * 100) + '%';
      s.style.background = colors[(Math.random() * colors.length) | 0];
      s.style.animationDelay = (Math.random() * 0.6) + 's';
      s.style.animationDuration = (1.6 + Math.random() * 1.4) + 's';
      s.style.transform = 'rotate(' + (Math.random() * 360) + 'deg)';
      if (Math.random() < 0.5) s.style.borderRadius = '50%';
      layer.appendChild(s);
    }
  }

  game.onWin = function () { showClear(); };

  /* ---------- 音 ON/OFF ---------- */
  function updateSoundBtn() {
    $('btn-sound').textContent = sound.enabled ? '🔊' : '🔇';
  }
  updateSoundBtn();

  /* ---------- ボタン配線 ---------- */
  $('btn-start').addEventListener('click', function () { sound.unlock(); goDifficulty(); });
  $('btn-diff-back').addEventListener('click', goTitle);
  $('btn-home').addEventListener('click', goTitle);
  $('btn-change').addEventListener('click', goDifficulty);
  $('btn-again').addEventListener('click', function () {
    sound.unlock();
    hideClear();
    game.newMaze();
    game.startCountdown();
  });

  $('btn-new').addEventListener('click', function () {
    sound.unlock();
    game.newMaze();
    game.startCountdown();
  });
  $('btn-reset').addEventListener('click', function () { game.resetTrace(); });
  $('btn-hint').addEventListener('click', function () { sound.unlock(); game.showHint(); });
  $('btn-answer').addEventListener('click', function () {
    sound.unlock();
    game.showAnswer();
    doc.body.classList.add('answer-on');
  });
  $('btn-answer-close').addEventListener('click', function () {
    game.hideAnswer();
    doc.body.classList.remove('answer-on');
  });

  $('btn-sound').addEventListener('click', function () {
    sound.setEnabled(!sound.enabled);
    saveBool(CFG.STORAGE.sound, sound.enabled);
    updateSoundBtn();
    if (sound.enabled) sound.tick();
  });

  /* ---------- リサイズ ---------- */
  var resizeQueued = false;
  function onResize() {
    if (resizeQueued) return;
    resizeQueued = true;
    global.requestAnimationFrame(function () { resizeQueued = false; game.resize(); });
  }
  global.addEventListener('resize', onResize);
  global.addEventListener('orientationchange', function () {
    setTimeout(onResize, 250);
  });

  /* ---------- 誤操作対策（ピンチ拡大・スクロール・長押しメニュー抑制） ---------- */
  doc.addEventListener('gesturestart', function (e) { e.preventDefault(); });
  doc.addEventListener('gesturechange', function (e) { e.preventDefault(); });
  doc.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  // ダブルタップズーム抑制。ただしボタン等の操作要素では preventDefault しない
  // （iOS は touchend で preventDefault するとタップの click が消えてしまうため）
  var lastTouch = 0;
  doc.addEventListener('touchend', function (e) {
    var t = Date.now();
    var interactive = e.target && e.target.closest && e.target.closest('button, .btn, a, input, .diff-btn, .icon-btn');
    if (!interactive && t - lastTouch < 320) e.preventDefault();
    lastTouch = t;
  }, { passive: false });
  // 2本指などのスクロールを抑制（盤面操作を邪魔しない）
  doc.addEventListener('touchmove', function (e) {
    if (e.touches && e.touches.length > 1) { e.preventDefault(); return; }
    if (e.target && e.target.closest && e.target.closest('.board-wrap')) e.preventDefault();
  }, { passive: false });

  /* ---------- Service Worker（オフライン対応） ---------- */
  if ('serviceWorker' in navigator) {
    global.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    });
  }

  // タイトルを表示して開始
  goTitle();
})(window);
