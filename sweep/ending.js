const ENDING_CONFIG = {
    PLATES_PER_100G: 3,
    MUGS_PER_100G: 2,
    MAX_BITES: 40,   // 씹는 횟수와 삼키는 횟수 각각의 상한. 넘는 만큼은 한 번에 더 많이 쌓는다
    ITEMS_PER_ROUND: 6,
    TICK: 0.048,
    START_DELAY: 0.6,
    END_DELAY: 1.2,
    BGM_SRC: 'tavern.mp3',
    MUNCH_SRC: 'munch.mp3',
    GULP_SRC: '../world/char/gulp.mp3'
};

const ENDING_ACTORS = {
    ataho: { x: 24, y: 19 },
    master: { x: 24, y: 24 },
    hostess: { x: 20, y: 26 }
};

// 한 칸이 TICK 하나. 한 번 먹는 동안 두 번 씹고, 잔은 기울일 때마다 하나씩 비운다
const ENDING_EAT_FRAMES = [0, 0, 1, 2, 2, 2, 3, 0];
const ENDING_MUNCH_TICKS = [0, 5];
const ENDING_EMPTY_TICKS = [3, 4, 6, 7];   // 앞에 놓인 접시가 비어 있는 칸
const ENDING_RAISE_FRAMES = [4, 5];
const ENDING_GULP_FRAMES = [6, 7];
const ENDING_LOWER_FRAMES = [5, 4];
const ENDING_HOSTESS_COL = 0;

// 사람보다 앞에 그리는 타일 (카운터 윗면)
const ENDING_FRONT_TILES = new Set(['34,4', '4,5', '7,5']);

window.sweepEnding = (function () {
    const T = CONFIG.TILE_SIZE;
    const map = window.SAKABA_MAP;
    const center = { x: 24 * T, y: 21 * T, width: 3 * T, height: 3 * T, direction: 0 };
    let tileset, sprites, atahoImg;
    let saved = null;
    let t = 0;
    let frames = [];      // 칸마다 아타호 그림 번호
    let bites = [];       // { tick, src } 소리가 나고 접시나 잔이 쌓이는 칸
    let emptyTicks = new Set();
    let played = 0;
    let plateTotal = 0;
    let mugTotal = 0;
    let sound = null;

    function loadImg(src) {
        const img = new Image();
        img.src = src;
        return img;
    }

    function preload() {
        tileset = loadImg(resolvePath(map.assets.tileset));
        sprites = loadImg('sakaba.png');
        atahoImg = loadImg(resolvePath('char/ataho-eat.png'));
        loadSfxBuffer(ENDING_CONFIG.MUNCH_SRC);
        loadSfxBuffer(ENDING_CONFIG.GULP_SRC);
    }

    function buildMeal(itemCount) {
        frames = [];
        bites = [];
        emptyTicks = new Set();
        for (let left = itemCount; left > 0; left -= ENDING_CONFIG.ITEMS_PER_ROUND) {
            const count = Math.min(left, ENDING_CONFIG.ITEMS_PER_ROUND);
            for (let i = 0; i < count; i += ENDING_MUNCH_TICKS.length) {
                ENDING_MUNCH_TICKS.forEach(n => bites.push({ tick: frames.length + n, src: ENDING_CONFIG.MUNCH_SRC }));
                ENDING_EMPTY_TICKS.forEach(n => emptyTicks.add(frames.length + n));
                frames.push(...ENDING_EAT_FRAMES);
            }
            frames.push(...ENDING_RAISE_FRAMES);
            for (let i = 0; i < count; i++) {
                bites.push({ tick: frames.length + 1, src: ENDING_CONFIG.GULP_SRC });
                frames.push(...ENDING_GULP_FRAMES);
            }
            frames.push(...ENDING_LOWER_FRAMES);
        }
    }

    function enter(price) {
        if (saved) leave();
        plateTotal = price / 100 * ENDING_CONFIG.PLATES_PER_100G;
        mugTotal = price / 100 * ENDING_CONFIG.MUGS_PER_100G;
        buildMeal(Math.min(ENDING_CONFIG.MAX_BITES, mugTotal));
        playBgm(ENDING_CONFIG.BGM_SRC);
        saved = { tilesetImg, tileGrid, mapWidth, mapHeight, override: window.getFloorTileOverride };
        const cols = Math.max(...map.tiles.map(tile => tile.gx)) + 1;
        const rows = Math.max(...map.tiles.map(tile => tile.gy)) + 1;
        const grid = Array.from({ length: rows }, () => Array.from({ length: cols }, () => []));
        map.tiles.forEach(tile => grid[tile.gy][tile.gx].push(tile));
        tilesetImg = tileset;
        tileGrid = grid;
        mapWidth = cols * T;
        mapHeight = rows * T;
        window.getFloorTileOverride = undefined;
        t = 0;
        played = 0;
    }

    function leave() {
        tilesetImg = saved.tilesetImg;
        tileGrid = saved.tileGrid;
        mapWidth = saved.mapWidth;
        mapHeight = saved.mapHeight;
        window.getFloorTileOverride = saved.override;
        saved = null;
    }

    const mealTick = () => Math.floor(Math.max(0, t - ENDING_CONFIG.START_DELAY) / ENDING_CONFIG.TICK);
    const mealEnd = () => ENDING_CONFIG.START_DELAY + frames.length * ENDING_CONFIG.TICK;

    // 원작처럼 새 소리가 앞 소리를 끊는다
    function playBite(src) {
        playSfxBuffer(src).then(next => {
            if (sound) sound.stop();
            sound = next;
        });
    }

    function update(dt) {
        t += dt;
        if (t < ENDING_CONFIG.START_DELAY) return;
        const due = bites.filter(bite => bite.tick <= mealTick()).length;
        if (due > played) playBite(bites[due - 1].src);
        played = due;
    }

    function sprite(ctx, sx, sy, w, h, x, y) {
        ctx.drawImage(sprites, sx, sy, w, h, x * T, y * T, w, h);
    }

    function person(ctx, col, pos) {
        sprite(ctx, col * 48, 0, 48, 64, pos.x, pos.y);
    }

    // 한 묶음이 차면 한 타일 위에 새 묶음을 올린다
    function stack(ctx, count, perStack, sx, sy, h, x, y) {
        for (let level = 0; count > 0; level++, count -= perStack) {
            sprite(ctx, sx + (Math.min(count, perStack) - 1) * 48, sy, 48, h, x, y - level);
        }
    }

    function drawFrontTiles(ctx) {
        map.tiles.forEach(tile => {
            if (!ENDING_FRONT_TILES.has(tile.tx + ',' + tile.ty)) return;
            ctx.drawImage(tileset, tile.tx * T, tile.ty * T, T, T, tile.gx * T, tile.gy * T, T, T);
        });
    }

    function draw(ctx) {
        const tick = mealTick();
        const finished = tick >= frames.length;
        const eaten = bites.slice(0, played);
        const munches = eaten.filter(bite => bite.src === ENDING_CONFIG.MUNCH_SRC).length;
        const perKind = bites.length / 2;
        const plates = Math.floor(plateTotal * munches / perKind);
        const mugs = Math.floor(mugTotal * (eaten.length - munches) / perKind);
        const started = played > 0;
        const plateEmpty = finished || emptyTicks.has(tick);
        const eating = started && !finished;

        const { ataho, master, hostess } = ENDING_ACTORS;
        ctx.drawImage(eating ? atahoImg : walkImg, eating ? frames[tick] * 48 : 0, 0, 48, 64, ataho.x * T, ataho.y * T, 48, 64);
        drawFrontTiles(ctx);
        person(ctx, ENDING_HOSTESS_COL, hostess);
        ctx.drawImage(masterImg, 0, 0, 32, 64, master.x * T + 8, master.y * T, 32, 64);

        sprite(ctx, started ? 384 : 288, 112, 48, 32, 18.25, 21.9375);
        sprite(ctx, started ? 384 : 336, 112, 48, 32, 30.0625, 21.9375);
        sprite(ctx, started ? 32 : 0, 144, 32, 32, 22.6875, 21.8125);
        stack(ctx, plates, 8, 48, 64, 48, 20.3125, 20.8125);
        sprite(ctx, plateEmpty ? 48 : 0, 64, 48, 48, 24, 20.8125);
        sprite(ctx, 0, 112, 48, 32, 25.6875, 21.5);
        stack(ctx, mugs, 6, 0, 112, 32, 27.625, 22);
    }

    // 말풍선이 머리 바로 위에 오는 높이
    function bubbleRect(actor) {
        return { x: actor.x * T, y: (actor.y + 3) * T, width: 48, height: 48 };
    }

    return {
        preload, enter, leave, update, draw,
        get active() { return saved !== null; },
        get done() { return t >= mealEnd() + ENDING_CONFIG.END_DELAY; },
        getCameraState: () => center,
        getBubbleRect: (isMaster) => bubbleRect(isMaster ? ENDING_ACTORS.master : ENDING_ACTORS.ataho)
    };
})();
