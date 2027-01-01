#!/usr/bin/env node
const fs = require('fs');
const http = require('http');
const path = require('path');
const { pathToFileURL } = require('url');
const { execSync, execFileSync } = require('child_process');

function loadPlaywright() {
    try {
        return require('playwright');
    } catch (e) {
        return require(path.join(execSync('npm root -g').toString().trim(), 'playwright'));
    }
}

const { chromium } = loadPlaywright();
const ROOT = path.join(__dirname, '..');
const FRAME = 1000 / 60;
const WORKERS = 4;
const DESKTOP = { viewport: { width: 1280, height: 760 } };
const phone = (width, height) => ({ viewport: { width, height }, hasTouch: true, isMobile: true });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml' };

const ROOMS = 20;
const SMALL_ROOM = 15;
const SMALL_ROOM_STEPS = 26;
const INTRO = [
    '마룻바닥에 먼지가 잔뜩 쌓여있지? 그걸 전부 청소하게',
    '방 하나에 100G씩 쳐주지 효율 좋게 척척 해주게',
    '알겠나? 멍청히 같은 곳을 여러 번 치우고 있으면 방 하나 75G로 감봉하겠어',
    '한붓그리기 하듯이 안 겹치도록 방 전체를 청소하면 된다는 것이로구먼',
    '…뭐야 간단하잖아'
];
const OVERSHOOT = ['뭐야 아직 안 끝났어? 빨리 안 끝내면 감봉이야', '알고 있다구'];
const HALF_WARNING = ['이~봐 아직인가~? 요령이 없잖아', '…제길 내가 왜 이런 걸 해야 하지!'];
const CLEAR = {
    perfect: ['호… 벌써 끝냈나? 제법이잖아', '허허 이 정도야 간단하지'],
    success: ['겨우 끝냈나 어쨌든 합격일세', '음… 분발했다면 최단 루트도 가능했는데…'],
    half: ['겨우 끝냈군', '시간을 초과했으니 유감이네만 청소비는 75G일세', '데엥!']
};
const UNDER = ['외상 술값만큼 일하려면 멀었어 다음 방으로 가세', '휴우… 아직 멀었나'];
const PAID = '이제 외상 술값만큼은 일해 줬군';
const FINISHED = '좋아 청소는 끝일세 술집으로 돌아가세';
const BACK_TO_WORK = '좋아 그럼 됐어 술창고로 따라오게나';

const tests = [];
const test = (name, run) => tests.push({ name, run });

function check(condition, message, actual) {
    if (!condition) throw new Error(message + (actual === undefined ? '' : ` (실제: ${JSON.stringify(actual)})`));
}

function same(actual, expected, message) {
    check(JSON.stringify(actual) === JSON.stringify(expected), `${message}, 기대: ${JSON.stringify(expected)}`, actual);
}

function startServer() {
    const server = http.createServer((req, res) => {
        let file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://localhost').pathname));
        if (file.endsWith(path.sep)) file += 'index.html';
        fs.readFile(file, (err, body) => {
            res.writeHead(err ? 404 : 200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
            res.end(err ? '' : body);
        });
    });
    return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

function prepare() {
    let a = 1;
    Math.random = () => {
        a = a + 0x6D2B79F5 | 0;
        let t = Math.imul(a ^ a >>> 15, 1 | a);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
    window.said = [];
    let say;
    Object.defineProperty(window, 'sweepSay', {
        get: () => say && ((text, speaker) => {
            window.said.push(text.replace(/\n/g, ' '));
            say(text, speaker);
        }),
        set: fn => { say = fn; }
    });
}

// 모든 칸을 한 번씩만 밟는 길을 방향키 이름으로 돌려준다
function findRoute(grid, spawn) {
    const moves = [['ArrowRight', 1, 0], ['ArrowLeft', -1, 0], ['ArrowDown', 0, 1], ['ArrowUp', 0, -1]];
    const left = new Set();
    grid.forEach((row, y) => row.forEach((cell, x) => { if (cell !== 'obstacle') left.add(x + ',' + y); }));
    const route = [];
    const walk = (x, y) => {
        left.delete(x + ',' + y);
        if (!left.size) return true;
        for (const [key, dx, dy] of moves) {
            if (!left.has((x + dx) + ',' + (y + dy))) continue;
            route.push(key);
            if (walk(x + dx, y + dy)) return true;
            route.pop();
        }
        left.add(x + ',' + y);
        return false;
    };
    return walk(spawn.cx, spawn.cy) ? route : null;
}

class Game {
    constructor(page) {
        this.page = page;
        this.errors = [];
        page.on('pageerror', e => this.errors.push(e.message));
        page.on('response', r => { if (r.status() >= 400) this.errors.push(`${r.status()} ${r.url()}`); });
        page.on('console', m => { if (m.type() === 'error' && !m.text().includes('net::ERR_FAILED')) this.errors.push(m.text()); });
    }

    async load(url) {
        const { page } = this;
        await page.clock.install({ time: 0 });
        await page.goto(url);
        await page.waitForFunction(() => window.said.length > 0);
        await page.evaluate(() => document.fonts.ready);
        await page.clock.pauseAt(await page.evaluate(() => Date.now()) + 300);
    }

    frames(n) { return this.page.clock.runFor(Math.ceil(n * FRAME)); }
    eval(fn, arg) { return this.page.evaluate(fn, arg); }
    press(key) { return this.page.keyboard.press(key); }

    state() {
        return this.eval(() => ({
            ui: interactionState, player: player.state, direction: player.direction,
            x: (player.x / CONFIG.TILE_SIZE - GRID_ORIGIN.x) / GRID_CELL_TILES,
            y: (player.y / CONFIG.TILE_SIZE - GRID_ORIGIN.y) / GRID_CELL_TILES,
            steps: player.stepCount, dust: sweepGetDustRemaining(), money: sweepGetTotalMoney(),
            room: sweepStage.index, min: sweepGetMinSteps(), master: masterVisible,
            fade: fadePhase, ending: sweepEnding.active, endingStep,
            waiting: dialogueQueue.length > 0 || dialogueOnComplete !== null || masterLeaveT !== null || introPending
        }));
    }

    said() { return this.eval(() => window.said.splice(0)); }

    // 대사를 넘기며 조작할 수 있거나 선택지가 뜨거나 먹기 시작할 때까지 진행한다
    async proceed(advance = () => this.press('Space')) {
        for (let i = 0; i < 300; i++) {
            const s = await this.state();
            if (s.fade === 'done') return 'home';
            if (s.ui === 'MENU') return 'menu';
            if (s.ui === 'DIALOGUE') {
                await this.frames(13);
                await advance();
                await this.frames(2);
            } else if (s.ending && s.endingStep === 'meal' && s.fade === 'none') {
                return 'meal';
            } else if (!s.ending && s.player === 'idle' && s.fade === 'none' && !s.waiting) {
                return 'idle';
            } else {
                await this.frames(6);
            }
        }
        throw new Error('진행이 멈췄다: ' + JSON.stringify(await this.state()));
    }

    async start() {
        check(await this.proceed() === 'idle', '인트로 뒤에 조작할 수 없다', await this.state());
        await this.said();
    }

    async step(key) {
        await this.page.keyboard.down(key);
        await this.frames(2);
        await this.page.keyboard.up(key);
        for (let i = 0; i < 20 && ['moving', 'sweeping'].includes((await this.state()).player); i++) await this.frames(4);
    }

    openDirection() {
        return this.eval(() => {
            const grid = sweepGetCellGrid();
            const cx = (player.x / CONFIG.TILE_SIZE - GRID_ORIGIN.x) / GRID_CELL_TILES;
            const cy = (player.y / CONFIG.TILE_SIZE - GRID_ORIGIN.y) / GRID_CELL_TILES;
            const moves = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
            return Object.keys(moves).find(key => {
                const [dx, dy] = moves[key];
                const cell = grid[cy + dy] && grid[cy + dy][cx + dx];
                return cell && cell !== 'obstacle';
            });
        });
    }

    // 마지막 한 칸만 남겨 두고, 최단보다 extra걸음 더 걸어 방을 끝낸다
    async clearRoom({ extra = 0, money } = {}) {
        const key = await this.openDirection();
        await this.eval(([key, extra, money]) => {
            const [dx, dy] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key];
            const gx = player.x / CONFIG.TILE_SIZE + dx * GRID_CELL_TILES;
            const gy = player.y / CONFIG.TILE_SIZE + dy * GRID_CELL_TILES;
            dustyCells = new Set([gx + ',' + gy]);
            player.stepCount = sweepGetMinSteps() + extra - 1;
            if (money !== null) totalMoney = money;
        }, [key, extra, money === undefined ? null : money]);
        await this.said();
        await this.step(key);
        await this.frames(2);
        check((await this.state()).player === 'cleared', '방이 끝나지 않았다', await this.state());
    }

    menu() {
        return this.eval(() => interactionState === 'MENU' && {
            title: document.getElementById('modal-title').textContent,
            items: [...document.querySelectorAll('#modal-list a')].map(a => a.textContent.trim()),
            focused: [...document.querySelectorAll('#modal-list a')].findIndex(a => a.classList.contains('focused'))
        });
    }

    hud() {
        return this.eval(() => ({
            money: (hudMinus.hidden ? '' : '-') + hudMoney.nums[0].text,
            steps: hudSteps.el.hidden ? null : hudSteps.nums[0].text
        }));
    }

    // 외상을 다 갚은 상태에서 「그만 할래」로 술집까지 간다
    async goToTavern(money = 0) {
        await this.clearRoom({ money: money - 100 });
        check(await this.proceed() === 'menu', '선택지가 나오지 않았다');
        await this.press('ArrowRight');
        await this.press('Space');
        await this.frames(2);
        check(await this.proceed() === 'meal', '술집으로 가지 않았다', await this.state());
    }

    async finishMeal() {
        for (let i = 0; i < 20 && (await this.state()).endingStep === 'meal'; i++) await this.frames(60);
        check((await this.state()).endingStep === 'bill', '먹기가 끝나지 않았다', await this.state());
    }
}

// ----- 청소 -----

test('인트로 대사가 끝나야 움직일 수 있다', async open => {
    const g = await open({ room: SMALL_ROOM });
    check((await g.state()).master, '술집 주인이 없다');
    await g.step('ArrowUp');
    check((await g.state()).steps === 0, '대사 중에 움직였다');
    check(await g.proceed() === 'idle', '인트로가 끝나지 않았다');
    same(await g.said(), INTRO, '인트로 대사가 다르다');
    check(!(await g.state()).master, '술집 주인이 나가지 않았다');
    await g.step('ArrowUp');
    check((await g.state()).steps === 1, '인트로 뒤에 움직이지 않는다');
});

test('한 칸에 한 걸음, 처음 밟는 칸만 먼지가 준다', async open => {
    const g = await open({ room: SMALL_ROOM });
    await g.start();
    const first = await g.state();
    same([first.x, first.y, first.steps, first.dust], [5, 5, 0, SMALL_ROOM_STEPS], '처음 상태가 다르다');
    await g.step('ArrowLeft');
    let s = await g.state();
    same([s.x, s.y, s.steps, s.dust], [4, 5, 1, SMALL_ROOM_STEPS - 1], '새 칸을 밟은 뒤가 다르다');
    await g.step('ArrowRight');
    s = await g.state();
    same([s.x, s.y, s.steps, s.dust], [5, 5, 2, SMALL_ROOM_STEPS - 1], '밟은 칸으로 돌아온 뒤가 다르다');
    await g.frames(5);
    same(await g.hud(), { money: '-1000', steps: '2' }, '위쪽 표시가 다르다');
});

test('벽과 장애물에 막히면 걸음 수가 늘지 않는다', async open => {
    const g = await open({ room: SMALL_ROOM });
    await g.start();
    await g.step('ArrowDown');
    let s = await g.state();
    same([s.x, s.y, s.steps, s.direction], [5, 5, 0, 0], '아래쪽 벽을 지나갔다');
    await g.step('ArrowLeft');
    await g.step('ArrowLeft');
    await g.step('ArrowLeft');
    s = await g.state();
    same([s.x, s.y, s.steps, s.direction], [3, 5, 2, 1], '술통을 지나갔다');
});

test('최단 길로 방 하나를 끝까지 청소한다', async open => {
    const g = await open({ room: SMALL_ROOM });
    await g.start();
    const route = findRoute(await g.eval(() => sweepGetCellGrid()), await g.eval(() => sweepStage.getSpawnCell()));
    check(route && route.length === SMALL_ROOM_STEPS, '최단 길을 찾지 못했다', route);
    for (const key of route) await g.step(key);
    await g.frames(2);
    const s = await g.state();
    same([s.player, s.steps, s.dust], ['cleared', SMALL_ROOM_STEPS, 0], '방이 끝나지 않았다');
    check(await g.proceed() === 'idle', '다음 방으로 가지 않았다');
    same(await g.said(), [...CLEAR.perfect, ...UNDER], '대사가 다르다');
    const next = await g.state();
    check(next.money === -900, '보수가 다르다', next.money);
    check(next.room !== s.room, '같은 방이 다시 나왔다', next.room);
    same([next.steps, next.dust, next.master], [0, next.min, false], '새 방의 처음 상태가 다르다');
    await g.frames(40);
    same(await g.hud(), { money: '-900', steps: '0' }, '위쪽 표시가 다르다');
});

test('최단보다 더 걸은 만큼 등급과 보수가 갈린다', async open => {
    const g = await open({ room: SMALL_ROOM });
    await g.start();
    const cases = [[0, 'perfect', 100], [1, 'success', 100], [3, 'success', 100], [4, 'half', 75], [9, 'half', 75]];
    for (const [extra, grade, pay] of cases) {
        await g.clearRoom({ extra, money: -1000 });
        check((await g.state()).master, `+${extra}걸음: 술집 주인이 나오지 않았다`);
        check(await g.proceed() === 'idle', `+${extra}걸음: 다음 방으로 가지 않았다`);
        const said = await g.said();
        same(said.slice(-CLEAR[grade].length - UNDER.length), [...CLEAR[grade], ...UNDER], `+${extra}걸음: 대사가 다르다`);
        check((await g.state()).money === -1000 + pay, `+${extra}걸음: 보수가 ${pay}G가 아니다`, (await g.state()).money);
    }
});

test('최단 +2걸음에 주인이 재촉하고 +4걸음에 한 번 더 재촉한다', async open => {
    const g = await open({ room: SMALL_ROOM });
    await g.start();
    await g.eval(() => { player.stepCount = sweepGetMinSteps() - 1; });
    const expected = { 0: [], 1: [], 2: OVERSHOOT, 3: [], 4: HALF_WARNING, 5: [], 6: [] };
    for (let extra = 0; extra <= 6; extra++) {
        await g.step(extra % 2 ? 'ArrowRight' : 'ArrowLeft');
        const s = await g.state();
        check(s.steps === s.min + extra, '걸음 수가 어긋났다', s);
        check(s.master === extra >= 2, `+${extra}걸음: 술집 주인이 ${extra >= 2 ? '없다' : '벌써 나왔다'}`);
        check(await g.proceed() === 'idle', `+${extra}걸음: 계속할 수 없다`);
        same(await g.said(), expected[extra], `+${extra}걸음: 대사가 다르다`);
    }
});

// ----- 외상과 술집 -----

test('0G가 되면 선택지가 나오고, 계속하면 방마다 다시 묻는다', async open => {
    const g = await open({ room: SMALL_ROOM });
    await g.start();
    await g.clearRoom({ money: -125 });
    check(await g.proceed() === 'idle', '-25G인데 멈췄다');
    check((await g.said()).includes(UNDER[0]), '-25G인데 외상이 끝났다');

    await g.clearRoom({ money: -100 });
    check(await g.proceed() === 'menu', '0G인데 선택지가 없다');
    same((await g.said()).slice(-1), [PAID], '외상을 갚은 대사가 없다');
    same(await g.menu(), { title: '더 할 거야?', items: ['좋아', '그만 할래'], focused: 0 }, '선택지가 다르다');
    const { room } = await g.state();
    await g.press('Escape');
    check(await g.proceed() === 'idle', 'ESC로 계속되지 않았다');
    check((await g.state()).room !== room, '다음 방으로 가지 않았다');

    await g.clearRoom({ extra: 4 });
    check(await g.proceed() === 'menu', '두 번째 선택지가 없다');
    check(!(await g.said()).includes(PAID), '외상을 갚은 대사가 또 나왔다');
    check((await g.state()).money === 75, '소지금이 다르다', (await g.state()).money);
    await g.press('Space');
    await g.frames(2);
    check(await g.proceed() === 'idle', '「좋아」로 계속되지 않았다');
});

test('선택지는 네 방향키로 고른다', async open => {
    const g = await open({ room: SMALL_ROOM });
    await g.start();
    await g.clearRoom({ money: 0 });
    check(await g.proceed() === 'menu', '선택지가 없다');
    for (const [key, focused] of [['ArrowRight', 1], ['ArrowLeft', 0], ['ArrowDown', 1], ['ArrowUp', 0]]) {
        await g.press(key);
        check((await g.menu()).focused === focused, `${key}로 움직이지 않는다`, await g.menu());
    }
});

test('「그만 할래」면 술집에서 먹고 술값을 낸 뒤 새 외상으로 돌아간다', async open => {
    const g = await open({ room: SMALL_ROOM });
    await g.start();
    check(await g.eval(() => bgm.src.endsWith('/bgm.mp3')), '청소 음악이 아니다');
    await g.goToTavern();
    check((await g.said()).slice(-1)[0] === FINISHED, '청소를 마치는 대사가 없다');
    check(await g.eval(() => bgm.src.endsWith('/tavern.mp3')), '술집 음악으로 바뀌지 않았다');
    check((await g.hud()).steps === null, '술집에서 걸음 수가 보인다');
    await g.finishMeal();

    const price = await g.eval(() => mealPrice);
    const stacked = await g.eval(() => {
        const count = { plates: -1, mugs: -1 };
        sweepEnding.draw({
            drawImage(img, sx, sy, w, h) {
                if (!img.src.endsWith('/sweep/sakaba.png') || w !== 48) return;
                if (sy === 64 && h === 48) count.plates += sx / 48;
                if (sy === 112 && h === 32 && sx < 288) count.mugs += sx / 48 + 1;
            }
        });
        return count;
    });
    same(stacked, { plates: price / 100 * 3, mugs: price / 100 * 2 }, '쌓인 접시와 잔이 술값과 맞지 않다');

    check(await g.proceed() === 'menu', '술값 뒤에 선택지가 없다');
    same(await g.said(), [
        `자네 잘도 마시네 전부 ${price + 200}G이지만 깎아서 ${price}G만 내게`,
        `${price}G!? 뭐, 뭔가 착각이겠지?`,
        '무슨 소리야? 이렇게 먹고 마셨잖아',
        '미안하네만 돈이 모자라는군…',
        '뭐라고!?'
    ], '술값 대사가 다르다');
    same(await g.menu(), { title: '그럼 몸으로 때워야지?', items: ['알았네', '싫네'], focused: 0 }, '선택지가 다르다');
    check((await g.state()).money === -price, '술값이 빠지지 않았다', (await g.state()).money);

    await g.press('Space');
    await g.frames(2);
    check(await g.proceed() === 'idle', '술창고로 돌아가지 않았다');
    same(await g.said(), [BACK_TO_WORK], '돌아가는 대사가 다르다');
    const s = await g.state();
    same([s.ending, s.money, s.steps, s.dust], [false, -price, 0, s.min], '돌아온 뒤 상태가 다르다');
    check(await g.eval(() => bgm.src.endsWith('/bgm.mp3')), '청소 음악으로 돌아오지 않았다');

    await g.clearRoom({ money: -100 });
    check(await g.proceed() === 'menu', '새 외상을 갚아도 선택지가 없다');
    check((await g.said()).includes(PAID), '새 외상을 갚은 대사가 없다');
});

test('「싫네」면 홈으로 나간다', async open => {
    const g = await open({ room: SMALL_ROOM });
    await g.start();
    await g.goToTavern();
    await g.finishMeal();
    check(await g.proceed() === 'menu', '선택지가 없다');
    await g.press('ArrowRight');
    await g.press('Space');
    const home = g.page.waitForURL(url => url.pathname === '/index.html');
    await g.frames(40);
    await home;
});

test('술값은 100G 단위이고 내고 나면 외상이 800~1200G다', async open => {
    const g = await open({ room: SMALL_ROOM });
    const bad = await g.eval(() => {
        const original = Math.random;
        const bad = [];
        for (const money of [0, 25, 50, 75, 1400, 5025, 9975]) {
            for (const r of [0, 0.25, 0.5, 0.75, 0.9999]) {
                Math.random = () => r;
                totalMoney = money;
                const price = pickMealPrice();
                if (price % 100 || price - money < 800 || price - money > 1200) bad.push([money, r, price]);
            }
        }
        Math.random = original;
        return bad;
    });
    same(bad, [], '술값이 범위를 벗어났다');
});

test('다음 보수로 9999G를 넘게 되면 묻지 않고 술집으로 간다', async open => {
    const g = await open({ room: SMALL_ROOM });
    await g.start();
    await g.clearRoom({ money: 0 });
    check(await g.proceed() === 'menu', '선택지가 없다');
    await g.press('Escape');
    await g.proceed();

    await g.clearRoom({ money: 9775 });
    check(await g.proceed() === 'menu', '9875G에서 선택지가 없다');
    await g.press('Escape');
    await g.proceed();

    await g.clearRoom({ money: 9800 });
    check(await g.proceed() === 'meal', '9900G에서 술집으로 가지 않았다', await g.state());
    check((await g.said()).slice(-1)[0] === FINISHED, '청소를 마치는 대사가 없다');
    check((await g.state()).money === 9900, '소지금이 다르다', (await g.state()).money);
});

// ----- 방 -----

test('방 20개가 다 나올 때까지 겹치지 않는다', async open => {
    const g = await open({ room: SMALL_ROOM });
    await g.start();
    const first = (await g.state()).room;
    await g.clearRoom({ money: -1000 });
    await g.proceed();
    const second = (await g.state()).room;
    same(await g.eval(() => [...clearedRooms]), [first], '청소한 방으로 기록되지 않았다');
    const order = await g.eval(count => {
        const rooms = [];
        for (let i = 0; i < count; i++) {
            clearedRooms.add(sweepStage.index);
            const next = pickNextRoom();
            rooms.push(next);
            sweepStage.applyStage(next);
        }
        return rooms;
    }, ROOMS * 3 - 2);
    const all = [first, second, ...order];
    for (let i = 0; i < 3; i++) {
        const round = all.slice(i * ROOMS, (i + 1) * ROOMS);
        check(new Set(round).size === ROOMS, `${i + 1}바퀴째에 같은 방이 나왔다`, round);
    }
    check(all.every((room, i) => !i || room !== all[i - 1]), '같은 방이 잇달아 나왔다', all);
});

test('방마다 최단 걸음 수가 계산값, 실제 칸 수와 맞는다', async open => {
    const lines = execFileSync('node', [path.join(ROOT, 'sweep/calc_minsteps.js')]).toString().trim().split('\n');
    check(lines.length === ROOMS, '방 수가 다르다', lines.length);
    same(lines.filter(line => line.includes('갱신 필요') || line.includes('오류')), [], '계산값과 다르다');
    const g = await open({ room: SMALL_ROOM });
    const bad = await g.eval(() => SWEEP_STAGES.flatMap((stage, i) => {
        sweepStage.applyStage(i);
        loadStage();
        return sweepGetDustRemaining() === stage.minSteps ? [] : [[stage.id, sweepGetDustRemaining(), stage.minSteps]];
    }));
    same(bad, [], '시작할 때 먼지 수가 최단 걸음 수와 다르다');
});

// ----- 화면 -----

const SCREENS = [
    ['데스크톱', DESKTOP, false],
    ['작은 데스크톱 창', { viewport: { width: 1100, height: 620 } }, true],
    ['폰 세로', phone(390, 664), true],
    ['작은 폰 세로', phone(320, 568), true],
    ['폰 가로', phone(844, 340), true]
];

for (const [name, context, minimap] of SCREENS) {
    test(`${name}에서 표시와 말풍선, 선택지가 화면 안에 있다`, async open => {
        const g = await open({ room: SMALL_ROOM, context });
        const inside = async selector => {
            const r = await g.eval(selector => {
                const el = document.querySelector(selector);
                const { left, top, right, bottom, width } = el.getBoundingClientRect();
                return { shown: width > 0 && getComputedStyle(el).visibility === 'visible', left, top, right, bottom, w: innerWidth, h: innerHeight };
            }, selector);
            check(r.shown && r.left >= 0 && r.top >= 0 && r.right <= r.w && r.bottom <= r.h, `${selector}가 화면을 벗어났다`, r);
            return r;
        };
        await g.frames(2);
        await inside('#speech-bubble');
        const hud = await inside('#hud');
        if (minimap) check((await inside('#minimap-wrap')).top >= hud.bottom, '미니맵이 위쪽 표시와 겹친다');
        else check(await g.eval(() => document.getElementById('minimap-wrap').offsetWidth === 0), '미니맵이 필요 없는데 보인다');

        const advance = context.hasTouch ? () => g.page.tap('#speech-bubble') : undefined;
        check(await g.proceed(advance) === 'idle', '인트로를 넘기지 못했다');
        await g.clearRoom({ money: 0 });
        check(await g.proceed(advance) === 'menu', '선택지가 없다');
        await g.frames(2);
        await inside('#dynamic-modal .modal-content');
        const second = g.page.locator('#modal-list li:nth-child(2) a');
        await (context.hasTouch ? second.tap() : second.click());
        await g.frames(2);
        check(await g.proceed(advance) === 'meal', '「그만 할래」가 눌리지 않았다', await g.state());
        check(await g.eval(() => document.getElementById('minimap-wrap').offsetWidth === 0), '술집에서 미니맵이 보인다');
    });
}

for (const width of [320, 360, 375, 390]) {
    test(`폭 ${width}에서 숫자가 길어도 위쪽 표시가 화면 안에 있다`, async open => {
        const g = await open({ room: SMALL_ROOM, context: phone(width, 640) });
        await g.start();
        for (const money of [-1000, 9999]) {
            for (const steps of [0, 888]) {
                await g.eval(([money, steps]) => { totalMoney = money; player.stepCount = steps; }, [money, steps]);
                await g.frames(80);
                same(await g.hud(), { money: String(money), steps: String(steps) }, '숫자가 다르다');
                const r = await g.eval(() => {
                    const [hud, button] = ['#hud', '#hud button'].map(s => document.querySelector(s).getBoundingClientRect());
                    return { hud: [hud.left, hud.right], button: [button.left, button.right], width: innerWidth };
                });
                check(r.hud[0] >= 0 && r.hud[1] <= r.width && r.button[1] <= r.hud[1], `${money}G, ${steps}걸음에서 넘친다`, r);
                const muted = await g.eval(() => audioMuted);
                await g.page.tap('#hud button');
                check(await g.eval(() => audioMuted) === !muted, '음소거 버튼이 눌리지 않는다');
            }
        }
    });
}

test('폰에서 화면을 누르면 그쪽으로 걷는다', async open => {
    const g = await open({ room: SMALL_ROOM, context: phone(390, 664) });
    await g.start();
    await g.eval(() => {
        const rect = canvas.getBoundingClientRect();
        const clientX = rect.left + (player.x + player.width / 2 - camera.x) / canvas.width * rect.width;
        const clientY = rect.top + (player.y + player.height / 2 - camera.y) / canvas.height * rect.height - 150;
        const touches = [new Touch({ identifier: 1, target: canvas, clientX, clientY })];
        canvas.dispatchEvent(new TouchEvent('touchstart', { touches, changedTouches: touches, bubbles: true, cancelable: true }));
    });
    await g.frames(3);
    await g.eval(() => canvas.dispatchEvent(new TouchEvent('touchend', { touches: [], bubbles: true, cancelable: true })));
    await g.frames(40);
    const s = await g.state();
    same([s.x, s.y, s.steps], [5, 4, 1], '위로 한 칸 가지 않았다');
});

test('디버그 창은 ?debug일 때만 나오고 엔딩을 바로 연다', async open => {
    const plain = await open({ room: SMALL_ROOM });
    check(await plain.page.locator('form').count() === 0, '평소에 디버그 창이 나온다');
    const g = await open({ room: SMALL_ROOM, query: '&debug' });
    await g.page.fill('form input', '1500');
    await g.page.click('form button');
    check(await g.proceed() === 'meal', '엔딩이 열리지 않았다', await g.state());
    check((await g.state()).money === 1500, '소지금이 다르다', (await g.state()).money);
});

test('서버 없이 파일로 열어도 시작된다', async open => {
    const g = await open({ url: pathToFileURL(path.join(ROOT, 'sweep/index.html')).href + `?stage=${SMALL_ROOM}`, allowErrors: true });
    await g.start();
    await g.step('ArrowUp');
    check((await g.state()).steps === 1, '움직이지 않는다');
});

// ----- 실행 -----

async function main() {
    const filter = process.argv[2];
    const selected = tests.filter(t => !filter || t.name.includes(filter));
    const server = await startServer();
    const origin = `http://127.0.0.1:${server.address().port}`;
    const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
    const queue = [...selected];
    const began = Date.now();
    let failed = 0;

    async function runOne({ name, run }) {
        const contexts = [];
        const games = [];
        const open = async ({ context = DESKTOP, room, query = '', url, allowErrors } = {}) => {
            const ctx = await browser.newContext(context);
            contexts.push(ctx);
            ctx.setDefaultTimeout(15000);
            await ctx.route('**/*', route => {
                const target = route.request().url();
                if (!target.startsWith(origin) && !target.startsWith('file:')) return route.abort();
                if (target === `${origin}/index.html`) return route.fulfill({ body: '', contentType: 'text/html' });
                return route.continue();
            });
            await ctx.addInitScript(prepare);
            const game = new Game(await ctx.newPage());
            if (!allowErrors) games.push(game);
            await game.load(url || `${origin}/sweep/?stage=${room}${query}`);
            return game;
        };
        const started = Date.now();
        try {
            await run(open);
            const errors = games.flatMap(g => g.errors);
            check(!errors.length, '페이지 오류가 났다', errors);
            console.log(`통과  ${name} (${((Date.now() - started) / 1000).toFixed(1)}초)`);
        } catch (e) {
            failed++;
            console.log(`실패  ${name}\n      ${e.message.split('\n')[0]}`);
        } finally {
            await Promise.all(contexts.map(c => c.close()));
        }
    }

    await Promise.all(Array.from({ length: WORKERS }, async () => {
        while (queue.length) await runOne(queue.shift());
    }));
    await browser.close();
    server.close();
    console.log(`\n${selected.length}개 중 ${selected.length - failed}개 통과 (${((Date.now() - began) / 1000).toFixed(1)}초)`);
    process.exitCode = failed || !selected.length ? 1 : 0;
}

main();
