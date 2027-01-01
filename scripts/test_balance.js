#!/usr/bin/env node
const fs = require('fs');
const http = require('http');
const path = require('path');
const { pathToFileURL } = require('url');
const { execSync } = require('child_process');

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

const tests = [];
const test = (name, run) => tests.push({ name, run });

function check(condition, message, actual) {
    if (!condition) throw new Error(message + (actual === undefined ? '' : ` (실제: ${JSON.stringify(actual)})`));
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

// 게임 코드는 즉시 실행 함수 안에 있어서, 내려보낼 때 내부 상태를 꺼내는 줄을 끼워 넣는다
function exposeInternals() {
    const source = fs.readFileSync(path.join(ROOT, 'balance/balance.js'), 'utf8');
    const end = source.lastIndexOf('})();');
    return source.slice(0, end) + `
        window.game = {
            ataho, obstacles, recordStats, inputState, records, CONFIG, COURSES, startCourse, generateObstacles,
            get mode() { return mode; },
            get course() { return course; },
            get bgm() { return activeBgm && { id: activeBgm.id, volume: activeBgm.gain.gain.value, loop: activeBgm.source.loop }; },
            fallenSfx
        };
    ` + source.slice(end);
}

function seedRandom() {
    let a = 1;
    Math.random = () => {
        a = a + 0x6D2B79F5 | 0;
        let t = Math.imul(a ^ a >>> 15, 1 | a);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}

class Game {
    constructor(page) {
        this.page = page;
        this.errors = [];
        page.on('pageerror', e => this.errors.push(e.message));
        page.on('console', m => { if (m.type() === 'error' && !m.text().includes('net::ERR_FAILED')) this.errors.push(m.text()); });
    }

    async load(url) {
        const { page } = this;
        await page.clock.install({ time: 0 });
        await page.goto(url);
        await page.waitForSelector('.ui-panel');
        await page.evaluate(() => document.fonts.ready);
        await page.clock.pauseAt(60000);
    }

    frames(n) { return this.page.clock.runFor(Math.ceil(n * FRAME)); }
    eval(fn, arg) { return this.page.evaluate(fn, arg); }
    down(key) { return this.page.keyboard.down(key); }
    up(key) { return this.page.keyboard.up(key); }
    press(key) { return this.page.keyboard.press(key); }

    async choose(label) {
        await this.page.locator('.ui-panel button', { hasText: label }).first().click();
        await this.frames(2);
    }

    panel() {
        return this.eval(() => {
            const panel = document.querySelector('.ui-panel');
            const nums = Object.values(window.game ? window.game.recordStats : {}).flatMap(s => s.nums);
            const textOf = el => el.tagName === 'CANVAS' ? nums.find(n => n.el === el).text
                : el.children.length ? [...el.children].map(textOf).join('') : el.textContent;
            return panel && {
                text: panel.innerText.replace(/\s+/g, ' ').trim(),
                items: [...panel.querySelectorAll('button')].map(b => [...b.children].map(textOf))
            };
        });
    }

    state() {
        return this.eval(() => {
            const { ataho, mode, course } = window.game;
            return {
                mode, course: course.label, tile: ataho.tile, position: ataho.position,
                action: ataho.actionState, lean: ataho.balanceLevel, jumpLevel: ataho.jumpLevel
            };
        });
    }

    async start(id, setup = {}) {
        await this.eval(([id, { tile = 0, obstacles, steady = true }]) => {
            const { game } = window;
            clearInterval(window.steadyTimer);
            game.startCourse(game.COURSES[id]);
            game.ataho.tile = game.ataho.position = tile;
            if (obstacles) {
                game.obstacles.clear();
                obstacles.forEach(o => game.obstacles.add(o));
            }
            if (steady) window.steadyTimer = setInterval(() => {
                if (game.mode !== 'play') clearInterval(window.steadyTimer);
                else game.ataho.balanceLevel = game.ataho.balanceVelocity = 0;
            }, 16);
        }, [id, setup]);
    }

    async finish(id) {
        await this.start(id, { tile: await this.eval(id => window.game.COURSES[id].length - 2, id) });
        await this.down('ArrowDown');
        await this.frames(30);
        await this.up('ArrowDown');
        await this.frames(120);
    }

    async fall(key = 'ArrowRight') {
        await this.down(key);
        for (let i = 0; i < 20 && (await this.state()).mode === 'play'; i++) await this.frames(30);
        await this.up(key);
        check((await this.state()).mode === 'fallen', '넘어지지 않았다', await this.state());
    }

    async jump(chargeFrames) {
        await this.down('Space');
        await this.frames(chargeFrames);
        await this.up('Space');
        await this.frames(1);
    }
}

// ----- 코스 선택과 결과 창 -----

test('처음에는 네 코스만 고를 수 있다', async open => {
    const g = await open();
    const { text, items } = await g.panel();
    check(text.startsWith('「여긴 동작수련을 하는 곳 시험삼아 해보고 가시죠？'), '첫 대사가 다르다', text);
    check(items.join() === '초급,중급,상급,최상급,그만둔다', '항목이 다르다', items);
});

test('기록이 있으면 시간과 무한이 보인다', async open => {
    const g = await open({ records: { times: { beginner: 65000, expert: 130000 }, endless: 57 } });
    const { items } = await g.panel();
    check(items.map(i => i.join(' ')).join() === '초급 01:05,중급,상급,최상급 02:10,무한 57걸음,그만둔다', '항목이 다르다', items);
});

test('키보드로 코스를 고른다', async open => {
    const g = await open();
    await g.press('ArrowDown');
    await g.press('ArrowDown');
    await g.press('Enter');
    await g.frames(2);
    const s = await g.state();
    check(s.mode === 'play' && s.course === '상급', '상급이 시작되지 않았다', s);
    check(await g.panel() === null, '창이 닫히지 않았다');
});

test('떨어지면 실패 창이 나오고 다시 도전하거나 돌아간다', async open => {
    const g = await open();
    await g.start('intermediate', { steady: false });
    await g.fall();
    check(await g.panel() === null, '창이 바로 떴다');
    await g.frames(100);
    const { text } = await g.panel();
    check(text === '「유감이네요 그럼 다음에 다시 다시 도전 그만둔다', '실패 창이 다르다', text);
    await g.choose('다시 도전');
    let s = await g.state();
    check(s.mode === 'play' && s.course === '중급' && s.tile === 0 && Math.abs(s.lean) < 5, '처음부터 시작하지 않았다', s);
    await g.fall('ArrowLeft');
    await g.frames(100);
    await g.choose('그만둔다');
    check((await g.panel()).text.includes('최상급'), '코스 선택으로 돌아가지 않았다');
});

test('코스마다 원작 대사가 나온다', async open => {
    const g = await open();
    for (const [id, line] of [
        ['beginner', '「호오… 뭐 이 정도면 클리어는 당연하겠죠'],
        ['intermediate', '「호오… 제법이군요…'],
        ['advanced', '「이렇게 대단할 수가'],
        ['expert', '「오우！ 원더풀！ 믿을 수 없군요']
    ]) {
        await g.finish(id);
        const { text } = await g.panel();
        check(text.startsWith(`${line} 시간`), `${id} 클리어 창이 다르다`, text);
    }
});

test('최상급을 깨면 무한이 열리고 새로고침해도 남는다', async open => {
    const g = await open();
    await g.finish('expert');
    await g.choose('그만둔다');
    check((await g.panel()).text.includes('무한'), '무한이 없다');
    await g.page.reload();
    await g.page.waitForSelector('.ui-panel');
    check((await g.panel()).text.includes('무한'), '새로고침 뒤 무한이 사라졌다');
});

test('깨면 다음 단계로 이어지고, 최상급 다음은 무한이다', async open => {
    const g = await open();
    await g.finish('beginner');
    for (const next of ['중급', '상급', '최상급', '무한']) {
        const { items } = await g.panel();
        check(items.join() === '다음 단계,그만둔다', '선택지가 다르다', items);
        await g.choose('다음 단계');
        const s = await g.state();
        check(s.mode === 'play' && s.course === next && s.tile === 0, `${next}으로 이어지지 않았다`, s);
        if (next !== '무한') await g.finish({ 중급: 'intermediate', 상급: 'advanced', 최상급: 'expert' }[next]);
    }
});

test('더 좋은 기록만 저장한다', async open => {
    const g = await open({ records: { times: { beginner: 100, intermediate: 999000 }, endless: 50 } });
    await g.finish('beginner');
    await g.finish('intermediate');
    await g.start('endless', { tile: 30, steady: false });
    await g.fall();
    let r = await g.eval(() => JSON.parse(localStorage.getItem('ataho-balance')));
    check(r.times.beginner === 100, '느린 시간이 덮어썼다', r);
    check(r.times.intermediate < 999000, '빠른 시간이 저장되지 않았다', r);
    check(r.endless === 50, '짧은 거리가 덮어썼다', r);
    await g.start('endless', { tile: 200, steady: false });
    await g.fall();
    r = await g.eval(() => JSON.parse(localStorage.getItem('ataho-balance')));
    check(r.endless === 200, '긴 거리가 저장되지 않았다', r);
});

test('누른 채로 있던 Enter가 창의 버튼을 누르지 않는다', async open => {
    const g = await open();
    await g.start('beginner', { tile: 82 });
    await g.down('ArrowDown');
    await g.down('Enter');
    await g.frames(140);
    await g.down('Enter');
    await g.frames(2);
    check((await g.state()).mode === 'finished', '창이 넘어갔다', await g.state());
    await g.up('Enter');
    await g.press('Enter');
    await g.frames(2);
    check((await g.state()).mode === 'play', '새로 누른 Enter가 듣지 않는다', await g.state());
});

// ----- 이동, 점프, 판정 -----

test('초급을 키보드로 끝까지 간다', async open => {
    const g = await open();
    await g.choose('초급');
    await g.start('beginner');
    let walking = false;
    for (let i = 0; i < 400; i++) {
        const s = await g.eval(() => {
            const { ataho, obstacles, mode } = window.game;
            let ahead = 0;
            while (obstacles.has(ataho.tile + 1 + ahead)) ahead++;
            return { mode, ahead, idle: ataho.actionState === 'idle' };
        });
        if (s.mode !== 'play') break;
        if (s.ahead && s.idle) {
            await g.up('ArrowDown');
            walking = false;
            await g.jump((s.ahead - 1) * 24 + 8);
            await g.frames(20);
        } else if (!walking) {
            await g.down('ArrowDown');
            walking = true;
        } else {
            await g.frames(9);
        }
    }
    const s = await g.state();
    check(s.mode === 'finished' && s.tile === 84, '결승에 도착하지 못했다', s);
});

test('전진은 한 칸에 9프레임이고 장애물 앞에서 막힌다', async open => {
    const g = await open();
    await g.start('expert', { obstacles: [5] });
    await g.down('ArrowDown');
    await g.frames(20);
    check((await g.state()).tile === 2, '20프레임에 두 칸을 가지 않았다', await g.state());
    await g.frames(60);
    const s = await g.state();
    check(s.tile === 4 && s.mode === 'play', '장애물 앞에서 멈추지 않았다', s);
});

test('점프는 모은 만큼 2·3·4칸을 뛰고 힘이 오간다', async open => {
    const g = await open();
    for (const [charge, tiles] of [[8, 2], [32, 3], [56, 4], [80, 3], [104, 2]]) {
        await g.start('expert', { obstacles: [] });
        await g.jump(charge);
        await g.frames(20);
        const s = await g.state();
        check(s.tile === tiles && s.mode === 'play', `${charge}프레임을 모으면 ${tiles}칸이어야 한다`, s);
    }
});

test('점프는 장애물을 넘고, 위에 내리면 떨어진다', async open => {
    const g = await open();
    await g.start('expert', { obstacles: [1, 2, 3] });
    await g.jump(56);
    await g.frames(20);
    let s = await g.state();
    check(s.tile === 4 && s.mode === 'play', '세 칸을 넘지 못했다', s);
    await g.start('expert', { obstacles: [1, 2] });
    await g.jump(8);
    await g.frames(60);
    s = await g.state();
    check(s.tile === 2 && s.mode === 'fallen', '장애물 위에 내렸는데 떨어지지 않았다', s);
});

test('착지하면 기운 쪽으로 더 기운다', async open => {
    const g = await open();
    for (const [charge, lean] of [[8, 44], [32, 56], [56, 67]]) {
        for (const side of [-1, 1]) {
            await g.start('expert', { obstacles: [], steady: false });
            await g.eval(side => { window.game.ataho.balanceLevel = side; }, side);
            await g.down('Space');
            await g.frames(charge);
            const held = (await g.state()).lean;
            check(held === side, '모으는 동안 기울기가 변했다', held);
            await g.up('Space');
            for (let i = 0; i < 30 && (await g.state()).action !== 'landing'; i++) await g.frames(1);
            const s = await g.state();
            check(s.lean === side * (lean + 1), `${charge}프레임 점프의 충격이 다르다`, s);
        }
    }
});

test('점프로 끝을 넘겨도 마지막 칸에 선다', async open => {
    const g = await open();
    await g.start('beginner', { tile: 83 });
    await g.jump(56);
    await g.frames(20);
    const s = await g.state();
    check(s.mode === 'finished' && s.tile === 84 && s.position === 84, '마지막 칸이 아니다', s);
});

test('창을 벗어나면 점프 모으기를 취소한다', async open => {
    const g = await open();
    await g.start('beginner');
    await g.down('Space');
    await g.frames(10);
    check((await g.state()).action === 'jump_charging', '모으지 않았다');
    await g.eval(() => window.dispatchEvent(new Event('blur')));
    await g.frames(3);
    const s = await g.state();
    check(s.action === 'idle' && s.tile === 0, '취소되지 않았다', s);
});

test('코스 규칙이 원작과 같다', async open => {
    const g = await open();
    const result = await g.eval(() => {
        const { game } = window;
        const build = (course, end) => {
            game.startCourse(course);
            const found = new Set();
            for (let tile = 0; tile < end; tile += 10) {
                game.ataho.tile = tile;
                game.generateObstacles();
                game.obstacles.forEach(o => found.add(o));
            }
            return found;
        };
        const measure = (course, from, to, end) => {
            let count = 0, longest = 0, first = Infinity, last = 0;
            for (let i = 0; i < 300; i++) {
                const found = build(course, end);
                let run = 0;
                for (let tile = from; tile <= to; tile++) {
                    run = found.has(tile) ? run + 1 : 0;
                    longest = Math.max(longest, run);
                    if (run) { count++; first = Math.min(first, tile); last = Math.max(last, tile); }
                }
            }
            return { ratio: count / 300 / (to - from + 1), longest, first, last };
        };
        const { beginner, intermediate, advanced, expert, endless } = game.COURSES;
        return {
            fixed: [beginner, intermediate, advanced, expert].map(c => ({ length: c.length, ...measure(c, 0, c.length, c.length) })),
            endless: [[20, 80], [95, 185], [200, 310], [330, 450]].map(([a, b]) => measure(endless, a, b, 460))
        };
    });
    const lengths = [84, 105, 126, 147], longest = [1, 2, 3, 3];
    result.fixed.forEach((c, i) => {
        check(c.length === lengths[i] && c.longest === longest[i], `${i + 1}번째 코스의 길이나 연속 개수가 다르다`, c);
        check(c.first === 11 && c.last === lengths[i] - 11, `${i + 1}번째 코스의 빈 구간이 다르다`, c);
    });
    const ratio = [1 / 5, 4 / 13, 13 / 40, 7 / 15];
    result.endless.forEach((c, i) => {
        check(c.longest === longest[i] && Math.abs(c.ratio - ratio[i]) < 0.03, `무한의 ${i + 1}번째 구간 규칙이 다르다`, c);
    });
});

test('난이도가 정해 둔 수준이다', async open => {
    const g = await open();
    const rates = await g.eval(() => {
        const { game } = window;
        const { ataho, inputState: input, CONFIG } = game;
        const play = course => {
            game.startCourse(course);
            const seen = [];
            let delay = 18, correcting = 0, jump = null;
            for (let frame = 0; game.mode === 'play' && frame < 20000; frame++) {
                if (frame % 30 === 0) delay = Math.round(18 + (Math.random() - 0.5) * 8);
                input.left = input.right = input.down = input.downHeld = false;
                if (jump === null && ataho.actionState === 'idle' && ataho.stepProgress === 0) {
                    const lean = seen[Math.max(0, seen.length - delay)] ?? 0;
                    let ahead = 0;
                    while (game.obstacles.has(ataho.tile + 1 + ahead)) ahead++;
                    const limit = ahead ? Math.min(30, Math.max(18, 80 - CONFIG.JUMP.LANDING_LEANS[ahead - 1])) : 35;
                    if (Math.abs(lean) > limit || (correcting && Math.abs(lean) > 12 && Math.sign(lean) === -correcting)) {
                        correcting = -Math.sign(lean);
                        input[correcting < 0 ? 'left' : 'right'] = true;
                    } else {
                        correcting = 0;
                        if (ahead) { input.space = true; jump = ahead - 1; } else input.down = true;
                    }
                } else if (ataho.actionState === 'jump_charging' && ataho.jumpLevel === jump && ataho.stateTimer > 8) {
                    input.space = false;
                }
                const before = ataho.actionState;
                ataho.update(1);
                game.generateObstacles();
                if (before === 'jumping' && ataho.actionState === 'landing') {
                    jump = null;
                    seen.push(...Array(30).fill(ataho.balanceLevel));
                }
                seen.push(ataho.balanceLevel);
            }
            return game.mode === 'finished';
        };
        return ['beginner', 'intermediate', 'advanced', 'expert'].map(id => {
            let wins = 0;
            for (let i = 0; i < 300; i++) if (play(game.COURSES[id])) wins++;
            return Math.round(wins / 3);
        });
    });
    const expected = [94, 76, 55, 28];
    check(rates.every((r, i) => Math.abs(r - expected[i]) <= 10), `가상 플레이어 완주율이 ${expected}에서 벗어났다`, rates);
});

// ----- 터치 -----

for (const [width, height] of [[390, 844], [390, 664], [375, 553]]) {
    test(`터치 조작 ${width}×${height}`, async open => {
        const g = await open({ context: phone(width, height) });
        const box = await g.page.locator('.ui-panel').boundingBox();
        check(box.x >= 0 && box.x + box.width <= width && box.y >= 0 && box.y + box.height <= height, '창이 화면을 벗어난다', box);
        await g.page.tap('text=초급');
        await g.frames(2);
        check((await g.state()).mode === 'play', '터치로 시작되지 않았다');

        const cdp = await g.page.context().newCDPSession(g.page);
        const hold = async (x, y, frames) => {
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
            await g.frames(frames);
            const s = { ...await g.state(), input: await g.eval(() => ({ ...window.game.inputState })) };
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
            await g.frames(12);
            return s;
        };
        const edge = Math.min(640, height) * 0.75;

        await g.start('beginner', { obstacles: [] });
        check((await hold(width / 2, edge - 10, 20)).tile === 0, '전진 영역 위를 눌렀는데 전진했다');
        check((await hold(width / 2, edge + 10, 20)).tile === 2, '전진 영역을 눌렀는데 전진하지 않았다');
        const left = await hold(width * 0.2, edge - 60, 2);
        check(left.input.left && !left.input.right, '왼쪽이 눌리지 않았다', left.input);
        const both = await hold(width * 0.8, edge + 10, 2);
        check(both.input.right && both.input.downHeld, '전진하면서 오른쪽이 눌리지 않았다', both.input);
        const after = await g.eval(() => Object.values(window.game.inputState).some(Boolean));
        check(!after, '손을 떼도 입력이 남았다');

        await g.start('beginner', { obstacles: [] });
        const button = await g.page.locator('.ui-touch-btn').boundingBox();
        await hold(button.x + button.width / 2, button.y + button.height / 2, 8);
        await g.frames(20);
        check((await g.state()).tile === 2, '점프 버튼이 듣지 않는다', await g.state());
    });
}

// ----- 화면, 소리, 환경 -----

test('거리 표시와 평균대 끝이 코스에 맞는다', async open => {
    const g = await open();
    await g.eval(() => {
        const draw = CanvasRenderingContext2D.prototype.drawImage;
        CanvasRenderingContext2D.prototype.drawImage = function (image, ...args) {
            if (String(image.src).endsWith('beam_end.png')) window.beamEndY = args[1];
            return draw.call(this, image, ...args);
        };
    });
    const measure = async (id, tile) => {
        await g.start(id, { tile });
        await g.eval(() => { window.beamEndY = null; });
        await g.frames(2);
        return g.eval(() => window.beamEndY);
    };
    const hud = () => g.eval(() => [...document.querySelectorAll('#hud-stats .ui-stat')].filter(e => e.style.display !== 'none').length);
    for (const [id, length] of [['beginner', 84], ['intermediate', 105], ['advanced', 126], ['expert', 147]]) {
        const y = await measure(id, length - 1);
        check(y === 320 + 16 + 48, `${id} 평균대 끝의 위치가 다르다`, y);
    }
    check(await measure('endless', 83) === null, '무한에 평균대 끝이 보인다');
    check(await hud() === 2, '시간과 거리만 보여야 한다');
});

test('배경음악, 낙하 소리, 결승 팡파레가 상황에 맞게 바뀐다', async open => {
    const g = await open();
    await g.press('Enter');
    const bgm = async id => {
        for (let i = 0; i < 100; i++) {
            const now = await g.eval(() => window.game.bgm);
            if ((now && now.id) === id) return now;
            await new Promise(r => setTimeout(r, 50));
        }
        throw new Error(`배경음악이 ${id}가 되지 않았다`);
    };
    check((await bgm('bgm')).volume === 0.5, '음량이 다르다');
    await g.eval(() => window.debug.toggleMute());
    check((await bgm('bgm')).volume === 0, '음소거되지 않았다');
    await g.eval(() => window.debug.toggleMute());
    check((await bgm('bgm')).volume === 0.5, '음소거가 풀리지 않았다');
    await g.start('beginner', { steady: false });
    await g.fall();
    await bgm(null);
    await g.page.waitForFunction(() => window.game.fallenSfx.currentTime > 0, null, { polling: 50, timeout: 5000 })
        .catch(() => { throw new Error('낙하 소리가 나지 않았다'); });
    await g.frames(100);
    await bgm('overBgm');
    await g.choose('다시 도전');
    check((await bgm('bgm')).loop, '배경음악이 반복되지 않는다');
    await g.start('beginner', { tile: 82 });
    await g.down('ArrowDown');
    await g.frames(30);
    await g.up('ArrowDown');
    check(!(await bgm('clear')).loop, '팡파레가 반복된다');
    check(await g.panel() === null, '팡파레가 끝나기 전에 창이 떴다');
    await g.frames(120);
    check(await g.panel() !== null, '클리어 창이 뜨지 않았다');
    await bgm('bgm');
});

test('저장소를 못 쓰는 브라우저에서도 열린다', async open => {
    const g = await open({
        init: () => { Storage.prototype.getItem = Storage.prototype.setItem = () => { throw new Error('막힘'); }; },
        allowErrors: true
    });
    await g.finish('beginner');
    check((await g.panel()).text.includes('클리어는 당연하겠죠'), '클리어 창이 뜨지 않았다');
    check(g.errors.every(e => e === '막힘'), '다른 오류가 났다', g.errors);
});

test('서버 없이 파일로 열어도 시작된다', async open => {
    const g = await open({ url: pathToFileURL(path.join(ROOT, 'balance/index.html')).href, allowErrors: true });
    await g.press('Enter');
    await g.frames(2);
    check(await g.panel() === null, '시작되지 않았다');
});

// ----- 실행 -----

async function main() {
    const filter = process.argv[2];
    const selected = tests.filter(t => !filter || t.name.includes(filter));
    const server = await startServer();
    const origin = `http://127.0.0.1:${server.address().port}`;
    const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
    const source = exposeInternals();
    const queue = [...selected];
    let failed = 0;

    async function runOne({ name, run }) {
        const contexts = [];
        const games = [];
        const open = async ({ context = DESKTOP, records, init, url, allowErrors } = {}) => {
            const ctx = await browser.newContext(context);
            contexts.push(ctx);
            ctx.setDefaultTimeout(15000);
            await ctx.route('**/*', route => {
                const target = route.request().url();
                if (!target.startsWith(origin) && !target.startsWith('file:')) return route.abort();
                if (target.startsWith(origin) && target.endsWith('/balance/balance.js')) {
                    return route.fulfill({ body: source, contentType: 'text/javascript' });
                }
                return route.continue();
            });
            await ctx.addInitScript(seedRandom);
            if (records) await ctx.addInitScript(r => localStorage.setItem('ataho-balance', r), JSON.stringify(records));
            if (init) await ctx.addInitScript(init);
            const game = new Game(await ctx.newPage());
            if (!allowErrors) games.push(game);
            await game.load(url || `${origin}/balance/`);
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
    console.log(`\n${selected.length}개 중 ${selected.length - failed}개 통과`);
    process.exitCode = failed || !selected.length ? 1 : 0;
}

main();
