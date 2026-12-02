// 你画我猜 · 联机版服务端 v2
// Node + ws，纯内存房间，无数据库、无外部服务。部署：CloudBase CloudRun / Zeabur，监听 process.env.PORT。
// 玩法（借鉴 skribbl.io 等成熟玩法）：三选一、随时间揭示提示字、画手可跳过换词、
// 轮后点赞、表情回应、局末称号；6 位邀请码 5 分钟有效。
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

// ---------------- 词库：10 类，每类 32 个 ----------------
const WORDS = {
  '日常物品': ['雨伞','牙刷','毛巾','镜子','闹钟','台灯','书包','水杯','剪刀','胶水','橡皮','铅笔','钢笔','书桌','椅子','沙发','电视','冰箱','洗衣机','空调','电风扇','手机','电脑','耳机','充电器','钥匙','钱包','手表','眼镜','帽子','围巾','口罩'],
  '动物': ['大熊猫','长颈鹿','袋鼠','企鹅','北极熊','老虎','狮子','大象','猴子','兔子','松鼠','刺猬','孔雀','鸵鸟','海豚','鲸鱼','章鱼','乌龟','蜗牛','蝴蝶','蜜蜂','蚂蚁','蜘蛛','青蛙','蛇','鳄鱼','河马','犀牛','斑马','骆驼','考拉','猫头鹰'],
  '成语': ['画龙点睛','守株待兔','井底之蛙','亡羊补牢','掩耳盗铃','刻舟求剑','狐假虎威','对牛弹琴','拔苗助长','叶公好龙','南辕北辙','胸有成竹','一箭双雕','一石二鸟','水落石出','水到渠成','雪中送炭','锦上添花','画蛇添足','杞人忧天','愚公移山','精卫填海','夸父追日','女娲补天','嫦娥奔月','后羿射日','大禹治水','卧薪尝胆','破釜沉舟','指鹿为马','纸上谈兵','望梅止渴'],
  '职业': ['医生','护士','老师','警察','消防员','厨师','司机','农民','工人','科学家','工程师','建筑师','设计师','画家','歌手','演员','运动员','记者','律师','法官','飞行员','列车员','快递员','理发师','清洁工','门卫','面点师','服务员','销售员','程序员','外交官','宇航员'],
  '食物': ['饺子','包子','馒头','面条','米饭','炒饭','火锅','烧烤','汉堡','披萨','薯条','炸鸡','寿司','拉面','粽子','月饼','汤圆','油条','豆浆','豆腐','红烧肉','宫保鸡丁','糖醋排骨','西红柿炒蛋','麻婆豆腐','烤鸭','小笼包','煎饼','凉皮','冰淇淋','蛋糕','巧克力'],
  '交通': ['火车','高铁','地铁','公交车','出租车','自行车','摩托车','电动车','飞机','轮船','帆船','游艇','救护车','消防车','警车','货车','拖拉机','直升机','热气球','缆车','过山车','滑板车','三轮车','马车','独木舟','潜水艇','火箭','飞艇','轻轨','校车','救生艇','挖掘机'],
  '运动': ['跑步','游泳','跳绳','篮球','足球','排球','乒乓球','羽毛球','网球','高尔夫','滑雪','滑冰','滑板','骑自行车','爬山','登山','马拉松','跳高','跳远','举重','拳击','跆拳道','太极拳','瑜伽','体操','跳水','冲浪','帆船','射箭','击剑','保龄球','拔河'],
  '自然': ['太阳','月亮','星星','彩虹','闪电','雷声','雨','雪','冰雹','雾','云','风','海浪','沙漠','森林','草原','高山','瀑布','河流','湖泊','海洋','岛屿','火山','冰川','极光','日出','日落','春天','秋天','冬天','雷阵雨','台风'],
  '地点': ['学校','医院','图书馆','博物馆','电影院','公园','动物园','游乐场','超市','市场','银行','邮局','火车站','飞机场','码头','餐厅','咖啡馆','书店','体育馆','游泳馆','广场','天安门','长城','故宫','西湖','黄山','泰山','长江','黄河','海滩','沙滩','游乐园'],
  '动作': ['跑步','跳舞','唱歌','游泳','爬树','钓鱼','放风筝','堆雪人','打雪仗','骑马','开车','做饭','洗衣服','扫地','拖地','浇花','读书','写字','画画','弹钢琴','拉小提琴','踢足球','打篮球','拍照片','打电话','发短信','刷牙','洗脸','梳头','穿衣服','系鞋带','戴帽子'],
};
const CATEGORIES = Object.keys(WORDS);
const TOTAL_WORDS = CATEGORIES.reduce((n, c) => n + WORDS[c].length, 0);

const REACTIONS = {
  egg: { emoji: '🥚', label: '鸡蛋' }, rose: { emoji: '🌹', label: '玫瑰花' },
  pan: { emoji: '🍳', label: '平底锅' }, slipper: { emoji: '🩴', label: '拖鞋' },
  heart: { emoji: '❤️', label: '爱心' }, clap: { emoji: '👏', label: '掌声' },
  laugh: { emoji: '😂', label: '大笑' }, fire: { emoji: '🔥', label: '666' },
  veg: { emoji: '🥬', label: '菜' }, cow: { emoji: '🐮', label: '牛' },
};
const CHOICE_TIMEOUT = 15; // 画手选词限时 15 秒，超时自动选第一个
const INTERMISSION_MS = 8000; // 每轮结束后的点赞/表情时间
const REACTION_COOLDOWN_MS = 5000;

// ---------------- 静态文件服务 ----------------
const server = http.createServer((req, res) => {
  try {
    let urlPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (urlPath === '/') urlPath = '/index.html';
    const filePath = path.join(PUBLIC_DIR, urlPath);
    if (!filePath.startsWith(PUBLIC_DIR)) { res.writeHead(403); res.end('Forbidden'); return; }
    fs.readFile(filePath, (err, data) => {
      if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Not Found'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
      res.end(data);
    });
  } catch (e) { res.writeHead(400); res.end('Bad Request'); }
});

const wss = new WebSocket.Server({ server });

// room: { code, codeExpiresAt, hostId, players: Map<ws, player>, drawerId, word, category,
//   round, totalRounds, roundTime, timeLeft, timer, choiceTimer, interTimer, started, phase,
//   guessed:Set, settings:{categories, customWords}, pool, options, skipUsed, likes, likedBy,
//   hintRevealed:Set, hintStage }
// player: { id, nickname, score, isHost, stats:{correct, wrong, fastest, drawn, drawnGuessed, likes, eggs, reactions} }
const roomsByCode = new Map();
let nextPlayerId = 1;

function genCode() {
  let code;
  do { code = String(Math.floor(100000 + Math.random() * 900000)); } while (roomsByCode.has(code));
  return code;
}
function newStats() { return { correct: 0, wrong: 0, fastest: 0, drawn: 0, drawnGuessed: 0, likes: 0, eggs: 0, reactions: 0 }; }
function buildPool(settings) {
  const pool = [];
  const cats = (settings.categories && settings.categories.length) ? settings.categories : CATEGORIES;
  for (const c of cats) for (const w of (WORDS[c] || [])) pool.push({ word: w, category: c });
  for (const cw of (settings.customWords || [])) {
    if (cw && cw.word) pool.push({ word: String(cw.word).slice(0, 12), category: String(cw.category || '自定义').slice(0, 8) });
  }
  return pool;
}
function pickOptions(room) {
  const pool = room.pool.length ? room.pool : buildPool({ categories: CATEGORIES, customWords: [] });
  const shuffled = [...pool].sort(() => Math.random() - 0.5);
  const seen = new Set(); const opts = [];
  for (const it of shuffled) { if (!seen.has(it.word)) { seen.add(it.word); opts.push(it); } if (opts.length >= 3) break; }
  return opts.length ? opts : [{ word: '太阳', category: '自然' }];
}
function maskedWord(room) {
  if (!room.word) return '';
  return [...room.word].map((ch, i) => (room.hintRevealed && room.hintRevealed.has(i)) ? ch : '＿').join('');
}
function send(ws, obj) { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj)); }
function broadcast(room, obj, except) { for (const ws of room.players.keys()) if (ws !== except) send(ws, obj); }
function publicPlayers(room) {
  return [...room.players.values()].map(p => ({ id: p.id, nickname: p.nickname, score: p.score, isHost: p.isHost, stats: p.stats }));
}
function settingsSummary(room) {
  return { categories: room.settings.categories, customCount: room.settings.customWords.length, roundTime: room.roundTime, roundsPerPlayer: room.roundsPerPlayer };
}
function sendRoomState(room) {
  broadcast(room, {
    type: 'room_state', code: room.code, codeExpiresAt: room.codeExpiresAt,
    players: publicPlayers(room), started: room.started, round: room.round,
    totalRounds: room.totalRounds, roundTime: room.roundTime, timeLeft: room.timeLeft,
    drawerId: room.drawerId, phase: room.phase, settings: settingsSummary(room),
    roundsPerPlayer: room.roundsPerPlayer,
  });
}
function clearTimers(room) {
  clearInterval(room.timer); clearTimeout(room.choiceTimer); clearTimeout(room.interTimer);
  room.timer = null; room.choiceTimer = null; room.interTimer = null;
}
function computeTitles(room) {
  const ps = [...room.players.values()];
  const sorted = [...ps].sort((a, b) => b.score - a.score);
  const titleOf = new Map();
  const give = (p, title) => { if (p && !titleOf.has(p.id)) titleOf.set(p.id, title); };
  const giveFirst = (candidates, title) => { for (const p of candidates) if (!titleOf.has(p.id)) { titleOf.set(p.id, title); return; } };
  if (sorted[0]) give(sorted[0], '🏆 猜词之王');
  const drawerRate = p => p.stats.drawn >= 1 ? p.stats.drawnGuessed / p.stats.drawn : -1;
  giveFirst([...ps].filter(p => p.stats.drawn >= 1 && p.stats.drawnGuessed > 0 && drawerRate(p) >= 0.5).sort((a, b) => drawerRate(b) - drawerRate(a)), '🎨 灵魂画手');
  giveFirst([...ps].filter(p => p.stats.fastest > 0).sort((a, b) => b.stats.fastest - a.stats.fastest), '⚡ 手速之王');
  giveFirst([...ps].filter(p => p.stats.correct > 0).sort((a, b) => b.stats.correct - a.stats.correct), '🔍 火眼金睛');
  giveFirst([...ps].filter(p => p.stats.wrong >= 3).sort((a, b) => b.stats.wrong - a.stats.wrong), '😂 快乐源泉');
  giveFirst([...ps].filter(p => p.stats.likes > 0).sort((a, b) => b.stats.likes - a.stats.likes), '🌟 人气画家');
  giveFirst([...ps].filter(p => p.stats.eggs >= 2).sort((a, b) => b.stats.eggs - a.stats.eggs), '🥚 鸡蛋收割机');
  giveFirst(ps.filter(p => p.stats.drawn >= 1 && p.stats.drawnGuessed === 0), '🖌️ 人体描边大师');
  giveFirst(ps.filter(p => p.stats.correct === 0 && p.stats.wrong >= 1), '🤔 思路清奇奖');
  for (const p of ps) if (!titleOf.has(p.id)) give(p, '✨ 气氛担当');
  return sorted.map((p, i) => ({ rank: i + 1, id: p.id, nickname: p.nickname, score: p.score, isHost: p.isHost, title: titleOf.get(p.id), stats: p.stats }));
}
function gameEnd(room) {
  clearTimers(room);
  room.started = false; room.phase = 'ended'; room.word = null;
  broadcast(room, { type: 'game_end', results: computeTitles(room), players: publicPlayers(room), totalRounds: room.totalRounds, roundsPerPlayer: room.roundsPerPlayer });
  sendRoomState(room);
}
function startRound(room) {
  const players = [...room.players.entries()];
  if (players.length < 2) { room.started = false; room.phase = 'lobby'; broadcast(room, { type: 'error', message: '至少需要 2 名玩家才能开始游戏' }); sendRoomState(room); return; }
  if (room.round >= room.totalRounds) { gameEnd(room); return; }
  room.round += 1;
  const idx = (room.round - 1) % players.length;
  const [drawerWs, drawer] = players[idx];
  room.drawerId = drawer.id;
  room.guessed = new Set(); room.likes = 0; room.likedBy = new Set(); room.skipUsed = false;
  room.options = pickOptions(room); room.phase = 'choosing'; room.word = null;
  send(drawerWs, { type: 'choose_word', round: room.round, totalRounds: room.totalRounds, options: room.options, timeout: CHOICE_TIMEOUT });
  broadcast(room, { type: 'choosing', round: room.round, totalRounds: room.totalRounds, drawerId: drawer.id, drawerNickname: drawer.nickname }, drawerWs);
  clearTimeout(room.choiceTimer);
  room.choiceTimer = setTimeout(() => { if (room.phase === 'choosing') chooseWord(room, room.options[0]); }, CHOICE_TIMEOUT * 1000);
}
function chooseWord(room, opt) {
  if (room.phase !== 'choosing' || !opt) return;
  clearTimeout(room.choiceTimer);
  room.word = opt.word; room.category = opt.category; room.phase = 'drawing';
  room.timeLeft = room.roundTime; room.hintRevealed = new Set(); room.hintStage = 0;
  const drawer = [...room.players.values()].find(p => p.id === room.drawerId);
  if (drawer) drawer.stats.drawn += 1;
  for (const [ws, p] of room.players) {
    send(ws, {
      type: 'round_start', round: room.round, totalRounds: room.totalRounds, drawerId: room.drawerId,
      category: room.category, timeLeft: room.timeLeft, roundTime: room.roundTime,
      word: p.id === room.drawerId ? room.word : null,
      masked: maskedWord(room), players: publicPlayers(room),
    });
  }
  clearInterval(room.timer);
  room.timer = setInterval(() => {
    room.timeLeft -= 1;
    // 提示：进行到 1/3、2/3 时各揭示一个字（skribbl 式渐进提示）
    const elapsed = room.roundTime - room.timeLeft;
    const stage = elapsed >= Math.floor(room.roundTime * 2 / 3) ? 2 : elapsed >= Math.floor(room.roundTime / 3) ? 1 : 0;
    if (stage > room.hintStage && room.word) {
      room.hintStage = stage;
      const hidden = [...room.word].map((_, i) => i).filter(i => !room.hintRevealed.has(i));
      if (hidden.length > 1) { // 至少留一个字不揭示
        room.hintRevealed.add(hidden[Math.floor(Math.random() * hidden.length)]);
        broadcast(room, { type: 'hint', masked: maskedWord(room) });
      }
    }
    broadcast(room, { type: 'tick', timeLeft: room.timeLeft });
    if (room.timeLeft <= 0) endRound(room, '时间到');
  }, 1000);
}
function endRound(room, reason) {
  if (room.phase !== 'drawing') return;
  clearTimers(room);
  room.phase = 'intermission';
  const drawer = [...room.players.values()].find(p => p.id === room.drawerId);
  if (drawer) drawer.stats.drawnGuessed += room.guessed.size;
  const success = room.guessed.size > 0;
  broadcast(room, { type: 'round_end', reason, word: room.word, category: room.category, success, likes: room.likes, round: room.round, totalRounds: room.totalRounds, players: publicPlayers(room) });
  room.word = null;
  room.interTimer = setTimeout(() => {
    if (room.players.size >= 2 && room.started) startRound(room);
    else { room.started = false; room.phase = 'lobby'; sendRoomState(room); }
  }, INTERMISSION_MS);
}
function startGame(room) {
  room.started = true; room.round = 0; room.phase = 'lobby';
  room.totalRounds = room.players.size * room.roundsPerPlayer; // 每人画 roundsPerPlayer 次
  room.pool = buildPool(room.settings);
  for (const p of room.players.values()) { p.score = 0; p.stats = newStats(); }
  broadcast(room, { type: 'clear' });
  broadcast(room, { type: 'chat', nickname: '系统', text: `游戏开始！共 ${room.totalRounds} 轮，每人画 ${room.roundsPerPlayer} 次，轮流当画手。`, system: true });
  startRound(room);
}

wss.on('connection', (ws) => {
  ws._playerId = nextPlayerId++;
  ws._room = null; ws._lastReactionAt = 0;

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }

    if (msg.type === 'create') {
      const nickname = String(msg.nickname || '房主').slice(0, 12) || '房主';
      const roundTime = [60, 90, 120].includes(msg.roundTime) ? msg.roundTime : 90;
      const categories = Array.isArray(msg.categories) ? msg.categories.filter(c => CATEGORIES.includes(c)) : [];
      const customWords = Array.isArray(msg.customWords)
        ? msg.customWords.filter(c => c && String(c.word || '').trim()).slice(0, 200)
            .map(c => ({ word: String(c.word).trim().slice(0, 12), category: String(c.category || '自定义').trim().slice(0, 8) || '自定义' }))
        : [];
      const code = genCode();
      const settings = { categories, customWords };
      const roundsPerPlayer = [1, 2, 3].includes(msg.roundsPerPlayer) ? msg.roundsPerPlayer : 1;
      const room = {
        code, codeExpiresAt: Date.now() + 5 * 60 * 1000,
        hostId: ws._playerId, players: new Map(),
        drawerId: null, word: null, category: null,
        round: 0, totalRounds: 0, roundTime, roundsPerPlayer, timeLeft: roundTime,
        timer: null, choiceTimer: null, interTimer: null,
        started: false, phase: 'lobby', guessed: new Set(),
        settings, pool: buildPool(settings), options: [], skipUsed: false,
        likes: 0, likedBy: new Set(), hintRevealed: new Set(), hintStage: 0,
      };
      const player = { id: ws._playerId, nickname, score: 0, isHost: true, stats: newStats() };
      room.players.set(ws, player);
      roomsByCode.set(code, room);
      ws._room = room;
      send(ws, { type: 'created', code, codeExpiresAt: room.codeExpiresAt, roundTime, playerId: player.id, settings: settingsSummary(room) });
      sendRoomState(room);
      return;
    }

    if (msg.type === 'join') {
      const code = String(msg.code || '').trim();
      const nickname = String(msg.nickname || '玩家').slice(0, 12) || '玩家';
      const room = roomsByCode.get(code);
      if (!room || Date.now() > room.codeExpiresAt) { send(ws, { type: 'error', message: '邀请码无效或已过期' }); return; }
      if ([...room.players.values()].some(p => p.nickname === nickname)) { send(ws, { type: 'error', message: '这个昵称已被使用，请换一个' }); return; }
      const player = { id: ws._playerId, nickname, score: 0, isHost: false, stats: newStats() };
      room.players.set(ws, player);
      ws._room = room;
      send(ws, { type: 'joined', code, codeExpiresAt: room.codeExpiresAt, roundTime: room.roundTime, playerId: player.id, settings: settingsSummary(room) });
      broadcast(room, { type: 'chat', nickname: '系统', text: `${nickname} 加入了房间`, system: true });
      if (room.started && room.word) {
        send(ws, { type: 'round_start', round: room.round, totalRounds: room.totalRounds, drawerId: room.drawerId, category: room.category, timeLeft: room.timeLeft, roundTime: room.roundTime, word: null, masked: maskedWord(room), players: publicPlayers(room) });
      }
      sendRoomState(room);
      return;
    }

    const room = ws._room;
    if (!room) { send(ws, { type: 'error', message: '请先创建或加入房间' }); return; }
    const me = room.players.get(ws);
    if (!me) return;

    if (msg.type === 'regenerate') {
      if (!me.isHost) return;
      roomsByCode.delete(room.code);
      room.code = genCode();
      room.codeExpiresAt = Date.now() + 5 * 60 * 1000;
      roomsByCode.set(room.code, room);
      broadcast(room, { type: 'code_updated', code: room.code, codeExpiresAt: room.codeExpiresAt });
      sendRoomState(room);
      return;
    }

    // 房主在开局前修改词库设置 / 局数（开局后不可改）
    if (msg.type === 'update_settings') {
      if (!me.isHost || room.started) return;
      const changed = [];
      if (Array.isArray(msg.categories)) {
        room.settings.categories = msg.categories.filter(c => CATEGORIES.includes(c));
        changed.push('词库');
      }
      if (Array.isArray(msg.customWords)) {
        room.settings.customWords = msg.customWords.filter(c => c && String(c.word || '').trim()).slice(0, 200)
          .map(c => ({ word: String(c.word).trim().slice(0, 12), category: String(c.category || '自定义').trim().slice(0, 8) || '自定义' }));
        changed.push('词库');
      }
      if ([1, 2, 3].includes(msg.roundsPerPlayer)) {
        room.roundsPerPlayer = msg.roundsPerPlayer;
        changed.push('局数');
      }
      room.pool = buildPool(room.settings);
      broadcast(room, { type: 'chat', nickname: '系统', text: changed.length ? `房主更新了${[...new Set(changed)].join('、')}设置` : '房主更新了房间设置', system: true });
      sendRoomState(room);
      return;
    }

    if (msg.type === 'start' || msg.type === 'play_again') {
      if (!me.isHost) return;
      startGame(room);
      return;
    }

    // 画手选词 / 跳过换词（每轮限跳过 1 次）
    if (msg.type === 'choose_word') {
      if (room.drawerId !== me.id || room.phase !== 'choosing') return;
      const opt = room.options.find(o => o.word === String(msg.word || ''));
      if (opt) chooseWord(room, opt);
      return;
    }
    if (msg.type === 'skip_word') {
      if (room.drawerId !== me.id || room.phase !== 'choosing' || room.skipUsed) return;
      room.skipUsed = true;
      clearTimeout(room.choiceTimer);
      room.options = pickOptions(room);
      send(ws, { type: 'choose_word', round: room.round, totalRounds: room.totalRounds, options: room.options, timeout: CHOICE_TIMEOUT });
      room.choiceTimer = setTimeout(() => { if (room.phase === 'choosing') chooseWord(room, room.options[0]); }, CHOICE_TIMEOUT * 1000);
      return;
    }

    if (msg.type === 'draw') {
      if (room.drawerId !== me.id || !room.started || room.phase !== 'drawing') return;
      broadcast(room, { type: 'draw', draw: msg.draw }, ws);
      return;
    }
    if (msg.type === 'clear') {
      if (room.drawerId !== me.id) return;
      broadcast(room, { type: 'clear' });
      return;
    }

    // 轮后点赞（每人每轮限 1 次，仅非画手，在轮间可点）
    if (msg.type === 'like') {
      if (room.phase !== 'intermission' || room.drawerId === me.id || room.likedBy.has(ws)) return;
      room.likedBy.add(ws); room.likes += 1;
      const drawer = [...room.players.values()].find(p => p.id === room.drawerId);
      if (drawer) drawer.stats.likes += 1;
      broadcast(room, { type: 'like_update', likes: room.likes });
      broadcast(room, { type: 'chat', nickname: '系统', text: `${me.nickname} 给这幅画点了个赞 👍`, system: true });
      return;
    }

    // 表情回应（猜词者发给画手，5 秒冷却防刷）
    if (msg.type === 'reaction') {
      const r = REACTIONS[msg.icon];
      if (!r) return;
      if (room.drawerId === me.id) return;
      if (Date.now() - ws._lastReactionAt < REACTION_COOLDOWN_MS) { send(ws, { type: 'error', message: '表情发得太快了，歇 5 秒再发' }); return; }
      ws._lastReactionAt = Date.now();
      const drawer = [...room.players.values()].find(p => p.id === room.drawerId);
      if (drawer) { drawer.stats.reactions += 1; if (msg.icon === 'egg') drawer.stats.eggs += 1; }
      broadcast(room, { type: 'reaction', from: me.nickname, fromId: me.id, icon: msg.icon, emoji: r.emoji, label: r.label });
      broadcast(room, { type: 'chat', nickname: '系统', text: `${me.nickname} 给画手送了一个 ${r.emoji}${r.label}`, system: true });
      return;
    }

    if (msg.type === 'chat') {
      const text = String(msg.text || '').trim().slice(0, 100);
      if (!text) return;
      if (room.started && room.phase === 'drawing' && room.word && room.drawerId !== me.id && !room.guessed.has(ws) && text === room.word) {
        room.guessed.add(ws);
        const points = Math.max(5, room.timeLeft);
        me.score += points; me.stats.correct += 1;
        me.stats.fastest = Math.max(me.stats.fastest, room.timeLeft);
        const drawer = [...room.players.values()].find(p => p.id === room.drawerId);
        if (drawer) drawer.score += 10;
        broadcast(room, { type: 'guess_correct', nickname: me.nickname, points, players: publicPlayers(room) });
        broadcast(room, { type: 'chat', nickname: '系统', text: `${me.nickname} 猜对了！+${points} 分`, system: true });
        broadcast(room, { type: 'score_update', players: publicPlayers(room) });
        if (room.guessed.size >= room.players.size - 1) endRound(room, '全部猜对');
      } else {
        if (room.started && room.phase === 'drawing' && room.word && room.drawerId !== me.id && !room.guessed.has(ws)) {
          me.stats.wrong += 1;
          send(ws, { type: 'guess_wrong' }); // 仅发给猜错的人：抖动 + 红闪
        }
        broadcast(room, { type: 'chat', nickname: me.nickname, text });
      }
      return;
    }
  });

  ws.on('close', () => {
    const room = ws._room;
    if (!room) return;
    const me = room.players.get(ws);
    room.players.delete(ws);
    if (me && me.isHost) {
      clearTimers(room);
      broadcast(room, { type: 'room_closed', message: '房主已离开，房间解散' });
      roomsByCode.delete(room.code);
      for (const other of room.players.keys()) other._room = null;
    } else {
      if (me) broadcast(room, { type: 'chat', nickname: '系统', text: `${me.nickname} 离开了房间`, system: true });
      if (room.started && room.phase === 'drawing' && room.drawerId === (me && me.id)) endRound(room, '画手离开了');
      else if (room.started && room.phase === 'choosing' && room.drawerId === (me && me.id)) { clearTimers(room); room.started = false; room.phase = 'lobby'; sendRoomState(room); }
      else sendRoomState(room);
    }
  });
  ws.on('error', () => {});
});

server.listen(PORT, () => {
  console.log(`你画我猜服务已启动：http://localhost:${PORT} （词库 ${TOTAL_WORDS} 个，${CATEGORIES.length} 类）`);
});
