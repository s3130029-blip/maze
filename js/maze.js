/* maze.js — 迷路の生成（穴掘り法）と解の探索（BFS）。描画やUIは持たない。 */
(function (global) {
  'use strict';

  // 方向ビット
  var N = 1, E = 2, S = 4, W = 8;
  var DX = {}; DX[N] = 0; DX[E] = 1; DX[S] = 0; DX[W] = -1;
  var DY = {}; DY[N] = -1; DY[E] = 0; DY[S] = 1; DY[W] = 0;
  var OPP = {}; OPP[N] = S; OPP[S] = N; OPP[E] = W; OPP[W] = E;
  var DIRS = [N, E, S, W];

  function Maze(cols, rows) {
    this.cols = cols;
    this.rows = rows;
    this.cells = new Uint8Array(cols * rows); // 各マスの「開いている方向」のビットマスク
    this.start = { x: 0, y: 0 };
    this.goal = { x: cols - 1, y: rows - 1 };
    this._generate();
    this.solution = this._solve(this.start, this.goal); // start→goal の一本道（完全迷路なので一意）
  }

  Maze.prototype.idx = function (x, y) { return y * this.cols + x; };

  Maze.prototype.inBounds = function (x, y) {
    return x >= 0 && y >= 0 && x < this.cols && y < this.rows;
  };

  // 穴掘り法（再帰的バックトラッカ／反復実装）。毎回ランダムで完全迷路を作る。
  Maze.prototype._generate = function () {
    var total = this.cols * this.rows;
    var visited = new Uint8Array(total);
    var stack = [];
    var cx = (Math.random() * this.cols) | 0;
    var cy = (Math.random() * this.rows) | 0;
    visited[this.idx(cx, cy)] = 1;
    stack.push([cx, cy]);

    while (stack.length) {
      var top = stack[stack.length - 1];
      cx = top[0]; cy = top[1];

      // 未訪問の隣を集める
      var opts = [];
      for (var i = 0; i < DIRS.length; i++) {
        var d = DIRS[i];
        var nx = cx + DX[d], ny = cy + DY[d];
        if (this.inBounds(nx, ny) && !visited[this.idx(nx, ny)]) opts.push(d);
      }
      if (opts.length === 0) { stack.pop(); continue; }

      var dir = opts[(Math.random() * opts.length) | 0];
      var ax = cx + DX[dir], ay = cy + DY[dir];
      // 両方のマスの壁を開ける
      this.cells[this.idx(cx, cy)] |= dir;
      this.cells[this.idx(ax, ay)] |= OPP[dir];
      visited[this.idx(ax, ay)] = 1;
      stack.push([ax, ay]);
    }
  };

  // (x,y) から dir 方向に通路が開いているか
  Maze.prototype.openTo = function (x, y, dir) {
    return (this.cells[this.idx(x, y)] & dir) !== 0;
  };

  // 隣り合う2マスの方向（隣でなければ 0）
  Maze.prototype._dirBetween = function (a, b) {
    var dx = b.x - a.x, dy = b.y - a.y;
    if (dx === 1 && dy === 0) return E;
    if (dx === -1 && dy === 0) return W;
    if (dx === 0 && dy === 1) return S;
    if (dx === 0 && dy === -1) return N;
    return 0;
  };

  // 2マスが通路でつながっているか（壁がないか）
  Maze.prototype.areConnected = function (a, b) {
    var d = this._dirBetween(a, b);
    if (!d) return false;
    return this.openTo(a.x, a.y, d);
  };

  // BFS で start→goal の最短（＝唯一の）経路を返す
  Maze.prototype._solve = function (start, goal) {
    var total = this.cols * this.rows;
    var prev = new Int32Array(total).fill(-1);
    var seen = new Uint8Array(total);
    var queue = [];
    var head = 0;
    var s = this.idx(start.x, start.y);
    seen[s] = 1;
    queue.push(s);

    while (head < queue.length) {
      var cur = queue[head++];
      var cxx = cur % this.cols;
      var cyy = (cur / this.cols) | 0;
      if (cxx === goal.x && cyy === goal.y) break;
      for (var i = 0; i < DIRS.length; i++) {
        var d = DIRS[i];
        if (this.openTo(cxx, cyy, d)) {
          var nx = cxx + DX[d], ny = cyy + DY[d];
          var ni = this.idx(nx, ny);
          if (!seen[ni]) { seen[ni] = 1; prev[ni] = cur; queue.push(ni); }
        }
      }
    }

    var path = [];
    var cur2 = this.idx(goal.x, goal.y);
    if (!seen[cur2]) return path;
    while (cur2 !== -1) {
      path.push({ x: cur2 % this.cols, y: (cur2 / this.cols) | 0 });
      if (cur2 === s) break;
      cur2 = prev[cur2];
    }
    path.reverse();
    return path;
  };

  global.Maze = Maze;
  global.MazeDirs = { N: N, E: E, S: S, W: W, DX: DX, DY: DY, OPP: OPP, DIRS: DIRS };
})(window);
