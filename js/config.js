/* config.js — データ（難易度・色・設定キー）。ロジックからは分離しておく。 */
(function (global) {
  'use strict';

  // 難易度。cols/rows で迷路の大きさ＝分岐の複雑さが変わる。
  // 数字を増やすと難しく（マスが小さく）なる。
  // accent = なぞった軌跡の色。白い通路の上でもはっきり見える鮮やかな色にする。
  const DIFFICULTIES = [
    { id: 'easy',   label: 'かんたん',   emoji: '🐤', cols: 7,  rows: 7,  accent: '#12b56a' },
    { id: 'normal', label: 'ふつう',     emoji: '🐰', cols: 11, rows: 11, accent: '#ff6a00' },
    { id: 'hard',   label: 'むずかしい', emoji: '🦊', cols: 15, rows: 15, accent: '#ff1e6f' },
  ];

  const CONFIG = {
    DIFFICULTIES: DIFFICULTIES,
    byId: function (id) {
      return DIFFICULTIES.find(function (d) { return d.id === id; }) || DIFFICULTIES[0];
    },

    // 見た目
    THEME: {
      wall: '#3b2f6b',        // 盤の背景（壁）
      wallEdge: '#2a2150',
      corridor: '#ffffff',    // 通路
      corridorShadow: '#dfe7ff',
      start: '#22c55e',
      goal: '#f43f5e',
      traceCore: '#fff7cc',   // 軌跡の芯（明るい）
    },

    // 動作パラメータ
    COUNTDOWN_FROM: 3,   // カウントダウンの開始数
    HINT_CELLS: 4,       // ヒントで見せる正解マス数
    HINT_MS: 1900,       // ヒント表示時間(ms)
    ERROR_COOLDOWN_MS: 220, // 壁フィードバックの最小間隔

    // 保存キー（localStorage）
    STORAGE: {
      sound: 'maze.sound',
      difficulty: 'maze.difficulty',
      clears: 'maze.clears',
    },
  };

  global.MazeConfig = CONFIG;
})(window);
