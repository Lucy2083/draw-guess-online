// 你画我猜 · 联机版服务端
// 纯内存房间，无数据库、无外部服务。部署到 Zeabur 时只需 Node 服务，监听 process.env.PORT。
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

// ---------------- 词库：10 类，每类 32 个，共 320 个 ----------------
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

// ---------------- 房间状态（内存） ----------------
// room: { code, codeExpiresAt, hostId, players: Map<ws, player>, drawerId, word, category,
//         round, roundTime, timeLeft, timer, started, guessed:Set<ws>, roundEndAt }
const roomsByCode = new Map(); // code -> room
const roomsByHost = new Map(); // host ws -> room
let nextPlayerId = 1;

function genCode() {
  let code;
  do { code = String(Math.floor(100000 + Math.random() * 900000)); } while (roomsByCode.has(code));
  return code;
}
function pickWord() {
  const category = CATEGORIES[Math.floor(Math.random() * CATEGORIES.length)];
  const list = WORDS[category];
  return { category, word: list[Math.floor(Math.random() * list.length)] };
}
function send(ws, obj) { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj)); }
function broadcast(room, obj, except) {
  for (const ws of room.players.keys()) if (ws !== except) send(ws, obj);
}
function publicPlayers(room) {
  return [...room.players.values()].map(p => ({ id: p.id, nickname: p.nickname, score: p.score, isHost: p.isHost }));
}
function sendRoomState(room) {
  const state = {
    type: 'room_state', code: room.code,
    codeExpiresAt: room.codeExpiresAt,
    players: publicPlayers(room),
    started: room.started, round: room.round,
    roundTime: room.roundTime, timeLeft: room.timeLeft,
    drawerId: room.drawerId,
  };
  broadcast(room, state);
}
function startRound(room) {
  const players = [...room.players.entries()];
  if (players.length < 2) { room.started = false; broadcast(room, { type: 'error', message: '至少需要 2 名玩家才能开始游戏' }); sendRoomState(room); return; }
  room.round += 1;
  const idx = (room.round - 1) % players.length;
  const [drawerWs, drawer] = players[idx];
  room.drawerId = drawer.id;
  room.guessed = new Set();
  const { category, word } = pickWord();
  room.category = category; room.word = word;
  room.timeLeft = room.roundTime;
  // 画手看到词，其他人看到下划线
  for (const [ws, p] of players) {
    send(ws, {
      type: 'round_start', round: room.round, drawerId: drawer.id,
      category, timeLeft: room.timeLeft, roundTime: room.roundTime,
      word: p.id === drawer.id ? word : null,
      masked: p.id === drawer.id ? word : '＿'.repeat(word.length),
      players: publicPlayers(room),
    });
  }
  clearInterval(room.timer);
  room.timer = setInterval(() => {
    room.timeLeft -= 1;
    broadcast(room, { type: 'tick', timeLeft: room.timeLeft });
    if (room.timeLeft <= 0) endRound(room, '时间到');
  }, 1000);
}
function endRound(room, reason) {
  clearInterval(room.timer);
  const word = room.word;
  broadcast(room, { type: 'round_end', reason, word, players: publicPlayers(room) });
  room.word = null;
  // 3 秒后自动进入下一轮（房主仍在且人数够）
  setTimeout(() => {
    if (!roomsByCode.has(room.code) && ![...roomsByCode.values()].includes(room)) return;
    if (room.players.size >= 2 && room.started) startRound(room);
    else { room.started = false; sendRoomState(room); }
  }, 3000);
}

wss.on('connection', (ws) => {
  ws._playerId = nextPlayerId++;
  ws._room = null;

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }

    // ---- 创建房间 ----
    if (msg.type === 'create') {
      const nickname = String(msg.nickname || '房主').slice(0, 12) || '房主';
      const roundTime = [60, 90, 120].includes(msg.roundTime) ? msg.roundTime : 90;
      const code = genCode();
      const room = {
        code, codeExpiresAt: Date.now() + 5 * 60 * 1000,
        hostId: ws._playerId, players: new Map(),
        drawerId: null, word: null, category: null,
        round: 0, roundTime, timeLeft: roundTime, timer: null,
        started: false, guessed: new Set(),
      };
      const player = { id: ws._playerId, nickname, score: 0, isHost: true };
      room.players.set(ws, player);
      roomsByCode.set(code, room); roomsByHost.set(ws, room);
      ws._room = room;
      send(ws, { type: 'created', code, codeExpiresAt: room.codeExpiresAt, roundTime, playerId: player.id });
      sendRoomState(room);
      return;
    }

    // ---- 加入房间（6 位邀请码，5 分钟有效） ----
    if (msg.type === 'join') {
      const code = String(msg.code || '').trim();
      const nickname = String(msg.nickname || '玩家').slice(0, 12) || '玩家';
      const room = roomsByCode.get(code);
      if (!room || Date.now() > room.codeExpiresAt) {
        send(ws, { type: 'error', message: '邀请码无效或已过期' }); return;
      }
      if ([...room.players.values()].some(p => p.nickname === nickname)) {
        send(ws, { type: 'error', message: '这个昵称已被使用，请换一个' }); return;
      }
      const player = { id: ws._playerId, nickname, score: 0, isHost: false };
      room.players.set(ws, player);
      ws._room = room;
      send(ws, { type: 'joined', code, codeExpiresAt: room.codeExpiresAt, roundTime: room.roundTime, playerId: player.id });
      broadcast(room, { type: 'chat', nickname: '系统', text: `${nickname} 加入了房间`, system: true });
      // 如果游戏已在进行，给新玩家补发当前轮次信息
      if (room.started && room.word) {
        send(ws, { type: 'round_start', round: room.round, drawerId: room.drawerId, category: room.category, timeLeft: room.timeLeft, roundTime: room.roundTime, word: null, masked: '＿'.repeat(room.word.length), players: publicPlayers(room) });
      }
      sendRoomState(room);
      return;
    }

    const room = ws._room;
    if (!room) { send(ws, { type: 'error', message: '请先创建或加入房间' }); return; }
    const me = room.players.get(ws);
    if (!me) return;

    // ---- 房主重新生成邀请码 ----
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

    // ---- 开始游戏 / 再来一局 ----
    if (msg.type === 'start') {
      if (!me.isHost) return;
      room.started = true; room.round = 0;
      for (const p of room.players.values()) p.score = 0;
      broadcast(room, { type: 'clear' });
      startRound(room);
      return;
    }
    if (msg.type === 'play_again') {
      if (!me.isHost) return;
      room.started = true; room.round = 0;
      for (const p of room.players.values()) p.score = 0;
      broadcast(room, { type: 'clear' });
      startRound(room);
      return;
    }

    // ---- 画画同步（仅画手） ----
    if (msg.type === 'draw') {
      if (room.drawerId !== me.id || !room.started) return;
      broadcast(room, { type: 'draw', draw: msg.draw }, ws);
      return;
    }
    if (msg.type === 'clear') {
      if (room.drawerId !== me.id) return;
      broadcast(room, { type: 'clear' });
      return;
    }

    // ---- 猜词聊天 ----
    if (msg.type === 'chat') {
      const text = String(msg.text || '').trim().slice(0, 100);
      if (!text) return;
      if (room.started && room.word && room.drawerId !== me.id && !room.guessed.has(ws) && text === room.word) {
        room.guessed.add(ws);
        const points = Math.max(5, room.timeLeft); // 按剩余时间计分
        me.score += points;
        const drawer = [...room.players.values()].find(p => p.id === room.drawerId);
        if (drawer) drawer.score += 10;
        broadcast(room, { type: 'chat', nickname: '系统', text: `${me.nickname} 猜对了！+${points} 分`, system: true });
        broadcast(room, { type: 'score_update', players: publicPlayers(room) });
        if (room.guessed.size >= room.players.size - 1) endRound(room, '全部猜对');
      } else {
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
      clearInterval(room.timer);
      broadcast(room, { type: 'room_closed', message: '房主已离开，房间解散' });
      roomsByCode.delete(room.code);
      roomsByHost.delete(ws);
      for (const other of room.players.keys()) other._room = null;
    } else {
      if (me) broadcast(room, { type: 'chat', nickname: '系统', text: `${me.nickname} 离开了房间`, system: true });
      if (room.started && room.drawerId === (me && me.id)) endRound(room, '画手离开了');
      sendRoomState(room);
    }
  });
  ws.on('error', () => {});
});

server.listen(PORT, () => {
  console.log(`你画我猜服务已启动：http://localhost:${PORT} （词库 ${TOTAL_WORDS} 个，${CATEGORIES.length} 类）`);
});
