// 자리·그림 번호는 원작 장면 데이터의 값이다.
const ENDING_CONFIG = {
    ITEMS_PER_100G: 2,
    ITEMS_PER_ROUND: 6,
    FRAME_TIME: 0.11,
    START_DELAY: 0.6,
    END_DELAY: 1.2,
    GULP_SRC: '../world/char/gulp.mp3'
};

const ENDING_ACTORS = {
    ataho: { x: 24, y: 19 },
    master: { x: 24, y: 24 },
    hostess: { x: 20, y: 26 }
};

const ENDING_EAT_SEQUENCE = [0, 1, 2, 3, 2, 1];
const ENDING_DRINK_SEQUENCE = [4, 5, 6, 7, 7, 6, 5, 4];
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
    let gulps = 0;
    let itemCount = 0;
    let rounds = 0;

    function loadImg(src) {
        const img = new Image();
        img.src = src;
        return img;
    }

    function preload() {
        tileset = loadImg(resolvePath(map.assets.tileset));
        sprites = loadImg('sakaba.png');
        atahoImg = loadImg(resolvePath('char/ataho-eat.png'));
        loadSfxBuffer(ENDING_CONFIG.GULP_SRC);
    }

    function enter(price) {
        itemCount = price / 100 * ENDING_CONFIG.ITEMS_PER_100G;
        rounds = Math.ceil(itemCount / ENDING_CONFIG.ITEMS_PER_ROUND);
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
        gulps = 0;
    }

    function leave() {
        tilesetImg = saved.tilesetImg;
        tileGrid = saved.tileGrid;
        mapWidth = saved.mapWidth;
        mapHeight = saved.mapHeight;
        window.getFloorTileOverride = saved.override;
        saved = null;
    }

    const mealTime = () => Math.max(0, t - ENDING_CONFIG.START_DELAY);
    const eatFrames = ENDING_EAT_SEQUENCE.length;
    const drinkFrames = ENDING_DRINK_SEQUENCE.length;
    const roundFrames = eatFrames + drinkFrames;
    const roundTime = roundFrames * ENDING_CONFIG.FRAME_TIME;
    const mealLength = () => rounds * roundTime;

    function update(dt) {
        t += dt;
        const nextGulp = gulps * roundTime + (eatFrames + 2) * ENDING_CONFIG.FRAME_TIME;
        if (gulps < rounds && mealTime() >= nextGulp) {
            gulps++;
            playSfxBuffer(ENDING_CONFIG.GULP_SRC);
        }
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
        const elapsed = mealTime();
        const finished = elapsed >= mealLength();
        const totalFrames = Math.min(Math.floor(elapsed / ENDING_CONFIG.FRAME_TIME), rounds * roundFrames);
        const round = Math.floor(totalFrames / roundFrames);
        const frame = totalFrames % roundFrames;

        // 먹는 동안에는 접시가, 마시는 동안에는 잔이 쌓인다
        const perRound = ENDING_CONFIG.ITEMS_PER_ROUND;
        const plates = Math.min(itemCount, round * perRound + Math.floor(Math.min(1, frame / eatFrames) * perRound));
        const mugs = Math.min(itemCount, round * perRound + Math.floor(Math.max(0, (frame - eatFrames) / drinkFrames) * perRound));
        const atahoFrame = finished ? 0 : [...ENDING_EAT_SEQUENCE, ...ENDING_DRINK_SEQUENCE][frame];

        const { ataho, master, hostess } = ENDING_ACTORS;
        ctx.drawImage(atahoImg, atahoFrame * 48, 0, 48, 64, ataho.x * T, ataho.y * T, 48, 64);
        drawFrontTiles(ctx);
        person(ctx, ENDING_HOSTESS_COL, hostess);
        ctx.drawImage(masterImg, 0, 0, 32, 64, master.x * T + 8, master.y * T, 32, 64);

        sprite(ctx, finished ? 384 : 288, 112, 48, 32, 18, 22);
        sprite(ctx, finished ? 384 : 336, 112, 48, 32, 31, 22);
        sprite(ctx, finished ? 32 : 0, 144, 32, 32, 25, 22);
        sprite(ctx, finished ? 48 : 0, 64, 48, 48, 22, 21);
        sprite(ctx, 0, 112, 48, 32, 26, 21);
        stack(ctx, plates, 8, 48, 64, 48, 20, 21);
        stack(ctx, mugs, 6, 0, 112, 32, 28, 22);
    }

    // 말풍선이 머리 바로 위에 오는 높이
    function bubbleRect(actor) {
        return { x: actor.x * T, y: (actor.y + 3) * T, width: 48, height: 48 };
    }

    return {
        preload, enter, leave, update, draw,
        get active() { return saved !== null; },
        get done() { return mealTime() >= mealLength() + ENDING_CONFIG.END_DELAY; },
        getCameraState: () => center,
        getBubbleRect: (isMaster) => bubbleRect(isMaster ? ENDING_ACTORS.master : ENDING_ACTORS.ataho)
    };
})();
