(function () {
    if (window.ATAHO_BALANCE_GAME_LOADED) return;
    window.ATAHO_BALANCE_GAME_LOADED = true;

    // --- 캔버스 ---
    const canvas = document.getElementById('gameCanvas');
    const ctx = canvas.getContext('2d');
    canvas.width = 960;
    canvas.height = 640;

    ctx.imageSmoothingEnabled = false;

    // --- 상수 ---
    const TILE_SIZE = 16;
    const FRAME_MS = 1000 / 60;

    const CONFIG = {
        BALANCE: {
            INPUT_FORCE: 0.4,
            DAMPING: 0.8,
            MAX_SPEED: 3.5,
            PULL: 0.09,
            PULL_RANGE: 10,
            THRESHOLDS: { SLIGHT: 22, MEDIUM: 44, LARGE: 67, MAX: 100 }
        },
        SWAY: {
            INTENSITY: 0.15,
            LERP_SPEED: 0.035,
            CHANGE_PROB: 0.5,
            INTERVAL_MIN: 40,
            INTERVAL_MAX: 120,
            JITTER: 0.015
        },
        WALK: {
            STEP_TIME: 9,
            LEAN: 6
        },
        JUMP: {
            CHARGE_TIME: 24,
            CHARGE_SEQUENCE: [0, 1, 2, 1],
            TILES: [2, 3, 4],
            AIR_TIMES: [6, 9, 12],
            HEIGHTS: [5, 11, 20],
            LANDING_TIME: 3,
            LANDING_LEANS: [44, 56, 67],
            ROTATION: 0.2
        },
        COURSE: {
            CLEAR_START: 10,
            CLEAR_END: 10,
            BEAM_END_OFFSET: 48,
            SPIKE_LIFT: 4
        }
    };

    const COURSES = {
        beginner: {
            id: 'beginner', label: '초급', length: 84, chance: 1 / 4, maxRun: 1,
            clearLine: '「호오…뭐 이 정도면\n클리어는 당연하겠죠',
            reward: '１００Ｇ를 받았다'
        },
        intermediate: {
            id: 'intermediate', label: '중급', length: 105, chance: 1 / 3, maxRun: 2,
            clearLine: '「호오…제법이군요…\n감투상을 드리지요！',
            reward: '「회복의 두루마리」를 받았다'
        },
        advanced: {
            id: 'advanced', label: '상급', length: 126, chance: 1 / 3, maxRun: 3,
            clearLine: '「이렇게 대단할 수가\n상품을 드리지요！',
            reward: '「탈출의 두루마리」를 받았다'
        },
        expert: {
            id: 'expert', label: '최상급', length: 147, chance: 1 / 2, maxRun: 3,
            clearLine: '「오우！ 원더풀！\n믿을 수 없군요'
        },
        endless: { id: 'endless', label: '무한', length: Infinity }
    };
    const FINITE_COURSES = [COURSES.beginner, COURSES.intermediate, COURSES.advanced, COURSES.expert];

    const BALANCE_THRESHOLD = CONFIG.BALANCE.THRESHOLDS;

    const STATE = {
        IDLE: 'idle',
        WALKING: 'walking',
        JUMP_CHARGING: 'jump_charging',
        JUMPING: 'jumping',
        LANDING: 'landing',
        FALLING: 'falling',
        FALLEN: 'fallen'
    };

    const SPRITE_WIDTH = 80;
    const SPRITE_HEIGHT = 96;
    const FALLEN_OFFSET_X = 47;
    const FALLING_OFFSET_X = 20;
    const FALLEN_OFFSET_Y = 13;

    const ANIMATIONS = {
        balanced: [{ x: 0, y: 0 }, { x: 80, y: 0 }, { x: 160, y: 0 }],
        jumping_charge: [{ x: 240, y: 0 }, { x: 480, y: 192 }, { x: 480, y: 288 }],
        jumping: { x: 320, y: 0 },
        falling_left: { x: 400, y: 0 },
        falling_right: { x: 480, y: 0 },
        fallen: { x: 480, y: 96 },
        leaning_left_slight: [{ x: 0, y: 96 }, { x: 80, y: 96 }, { x: 160, y: 96 }],
        leaning_left_medium: [{ x: 0, y: 192 }, { x: 80, y: 192 }, { x: 160, y: 192 }],
        leaning_left_large: [{ x: 0, y: 288 }, { x: 80, y: 288 }, { x: 160, y: 288 }],
        leaning_right_slight: [{ x: 240, y: 96 }, { x: 320, y: 96 }, { x: 400, y: 96 }],
        leaning_right_medium: [{ x: 240, y: 192 }, { x: 320, y: 192 }, { x: 400, y: 192 }],
        leaning_right_large: [{ x: 240, y: 288 }, { x: 320, y: 288 }, { x: 400, y: 288 }],
    };

    const WALK_SEQUENCE = [0, 1, 2, 1];

    const TOUCH_DEADZONE = 0.05;
    const TOUCH_LOWER_ZONE = 0.75;

    const FALL_TIME = 30;
    const RESULT_SCREEN_DELAY = 90;

    // --- 게임 상태 ---
    let mode = 'select';              // 'select' | 'play' | 'fallen' | 'finished'
    let course = COURSES.beginner;
    let jumpTouchBtn = null;
    let resultScreenTimer = 0;
    let elapsedTime = 0;
    let lastTimestamp = 0;
    const obstacles = new Set();
    let generatedTo = 0;
    let obstacleRun = 0;

    // --- 에셋 ---
    const imagePaths = {
        spriteSheet: 'balance_char.png',
        tileset: '../world/maps/abyss/assets/abyss_tile.png',
        beamStart: 'beam_start.png',
        beamMid: 'beam_mid.png',
        beamEnd: 'beam_end.png',
        beamSpike: 'beam_spike.png'
    };

    const images = {};
    const mapTileGrid = [];

    // --- 입력 상태 ---
    const inputState = {};

    // --- 유틸 ---
    function clamp(value, min, max) {
        return Math.max(min, Math.min(max, value));
    }

    // --- 에셋 로딩 ---
    function loadImages() {
        const promises = Object.keys(imagePaths).map(key => {
            return new Promise((resolve, reject) => {
                const img = new Image();
                img.onload = () => {
                    images[key] = img;
                    resolve();
                };
                img.onerror = reject;
                img.src = imagePaths[key];
            });
        });
        return Promise.all(promises);
    }

    // --- 오디오 ---
    const BGM_VOLUME = 0.5;
    const BGM_PATHS = { bgm: 'showdown_cut.mp3', overBgm: 'over.mp3' };

    const fallenSfx = new Audio();
    fallenSfx.muted = true;
    fallenSfx.preload = 'auto';
    fallenSfx.src = 'fallen.mp3';

    const bgmRaw = {};
    const bgmBuffers = {};
    let soundEnabled = true;
    let audioContext = null;
    let audioUnlocked = false;
    let wantedBgmId = null;
    let activeBgm = null;

    function getAudioContext() {
        if (!audioContext) {
            audioContext = new (window.AudioContext || window.webkitAudioContext)();
        }
        return audioContext;
    }

    function loadBgm(id) {
        const src = BGM_PATHS[id];
        const xhr = new XMLHttpRequest();
        xhr.open('GET', src, true);
        xhr.responseType = 'arraybuffer';
        xhr.onload = () => {
            if ((xhr.status === 200 || xhr.status === 0) && xhr.response) {
                bgmRaw[id] = xhr.response;
                if (audioUnlocked) decodeBgm(id);
            } else {
                console.warn(`BGM fetch failed (${xhr.status}): ${src}`);
            }
        };
        xhr.onerror = () => console.warn(`BGM network error: ${src}`);
        xhr.send();
    }

    function decodeBgm(id) {
        const raw = bgmRaw[id];
        delete bgmRaw[id];
        getAudioContext().decodeAudioData(
            raw,
            (decoded) => {
                bgmBuffers[id] = decoded;
                if (wantedBgmId === id) playMusic(id);
            },
            (e) => console.warn(`BGM decode failed: ${id}`, e)
        );
    }

    function unlockAudio() {
        if (audioUnlocked) return;
        audioUnlocked = true;
        // iOS는 제스처 핸들러 안에서 동기로 resume()을 불러야 소리가 난다
        getAudioContext().resume().then(() => {
            fallenSfx.play().then(() => fallenSfx.pause()).catch(() => { });
        });
        Object.keys(bgmRaw).forEach(decodeBgm);
    }

    function playMusic(id) {
        if (activeBgm && activeBgm.id === id) return;
        stopMusic();
        wantedBgmId = id;
        if (!bgmBuffers[id]) return;

        const actx = getAudioContext();
        const gain = actx.createGain();
        gain.gain.value = soundEnabled ? BGM_VOLUME : 0;
        gain.connect(actx.destination);

        const source = actx.createBufferSource();
        source.buffer = bgmBuffers[id];
        source.loop = true;
        source.connect(gain);
        activeBgm = { id, source, gain };

        actx.resume().then(() => {
            if (activeBgm && activeBgm.source === source) source.start(0);
        });
    }

    function stopMusic() {
        wantedBgmId = null;
        if (!activeBgm) return;
        try { activeBgm.source.stop(); } catch (e) { }
        activeBgm.source.disconnect();
        activeBgm.gain.disconnect();
        activeBgm = null;
    }

    function playFallenSfx() {
        if (!soundEnabled) return;
        fallenSfx.muted = false;
        fallenSfx.currentTime = 0;
        getAudioContext().resume().then(() => {
            if (mode === 'fallen') fallenSfx.play().catch(() => { });
        });
    }

    // --- HUD ---
    const hudTime = new UIStat(['시간 ', { num: true }, ':', { num: true }]);
    const hudDist = new UIStat(['거리 ', { num: true }, '/', { num: true }]);
    const hudDistEndless = new UIStat(['거리 ', { num: true }]);
    const clearTime = new UIStat(['시간 ', { num: true }, ':', { num: true }]);
    const hudEl = document.getElementById('hud');
    document.getElementById('hud-stats').append(hudTime.el, hudDist.el, hudDistEndless.el);
    hudEl.style.visibility = 'visible';

    const muteBtn = new UIMuteButton({
        parent: hudEl,
        onToggle: (muted) => {
            soundEnabled = !muted;
            fallenSfx.muted = muted;
            if (activeBgm) activeBgm.gain.gain.value = muted ? 0 : BGM_VOLUME;
        }
    });

    function formatTime(ms) {
        const totalSeconds = Math.floor(ms / 1000);
        return [
            String(Math.floor(totalSeconds / 60)).padStart(2, '0'),
            String(totalSeconds % 60).padStart(2, '0')
        ];
    }

    function updateHUD() {
        const endless = course === COURSES.endless;
        hudTime.setNums(...formatTime(elapsedTime));
        hudDist.el.style.display = endless ? 'none' : '';
        hudDistEndless.el.style.display = endless ? '' : 'none';
        if (endless) hudDistEndless.setNums(ataho.tile);
        else hudDist.setNums(ataho.tile, course.length);
    }

    // --- 맵 ---
    function buildMapGrid() {
        window.MAP_DATA.tiles.forEach(({ gx, gy, tx, ty }) => {
            if (!mapTileGrid[gy]) mapTileGrid[gy] = [];
            mapTileGrid[gy][gx] = { tx, ty };
        });
    }

    // --- 플레이어 ---
    const ataho = {
        reset() {
            this.setState(STATE.IDLE);
            this.tile = 0;
            this.stepProgress = 0;
            this.position = 0;
            this.balanceLevel = 0;
            this.balanceVelocity = 0;
            this.swayCurrent = 0;
            this.swayTarget = 0;
            this.swayTimer = 0;
            this.swayChangeInterval = 80;
            this.forces = { input: 0, sway: 0, pull: 0 };
            this.jumpLevel = 0;
            this.visualY = 0;
        },

        setState(state) {
            this.actionState = state;
            this.stateTimer = 0;
        },

        update(dt) {
            this.stateTimer += dt;
            switch (this.actionState) {
                case STATE.JUMP_CHARGING:
                    this.updateCharge();
                    return;
                case STATE.JUMPING:
                    this.updateJump();
                    return;
                case STATE.LANDING:
                    if (this.stateTimer >= CONFIG.JUMP.LANDING_TIME) this.setState(STATE.IDLE);
                    return;
                case STATE.FALLING:
                    if (this.stateTimer >= FALL_TIME) finishFall();
                    return;
            }

            if (inputState.space && this.stepProgress === 0) {
                inputState.down = false;
                this.jumpLevel = 0;
                this.setState(STATE.JUMP_CHARGING);
                return;
            }

            this.updateMovement(dt);
            if (mode === 'play') this.updateBalance(dt);
        },

        leanSign() {
            if (this.balanceLevel === 0) return Math.random() < 0.5 ? -1 : 1;
            return Math.sign(this.balanceLevel);
        },

        leanPose() {
            const amount = Math.abs(this.balanceLevel);
            if (amount < BALANCE_THRESHOLD.SLIGHT) return 'balanced';
            let size = 'slight';
            if (amount >= BALANCE_THRESHOLD.LARGE) size = 'large';
            else if (amount >= BALANCE_THRESHOLD.MEDIUM) size = 'medium';
            return `leaning_${this.balanceLevel < 0 ? 'left' : 'right'}_${size}`;
        },

        fallIfUnbalanced() {
            if (Math.abs(this.balanceLevel) >= BALANCE_THRESHOLD.MAX) this.setState(STATE.FALLING);
        },

        updateCharge() {
            if (!inputState.space) {
                this.balanceVelocity = 0;
                this.setState(STATE.JUMPING);
                return;
            }
            const sequence = CONFIG.JUMP.CHARGE_SEQUENCE;
            this.jumpLevel = sequence[Math.floor(this.stateTimer / CONFIG.JUMP.CHARGE_TIME) % sequence.length];
        },

        updateJump() {
            const target = Math.min(this.tile + CONFIG.JUMP.TILES[this.jumpLevel], course.length);
            const progress = Math.min(this.stateTimer / CONFIG.JUMP.AIR_TIMES[this.jumpLevel], 1);
            this.visualY = -4 * CONFIG.JUMP.HEIGHTS[this.jumpLevel] * progress * (1 - progress);
            this.position = Math.min(this.tile + CONFIG.JUMP.TILES[this.jumpLevel] * progress, target);
            if (progress < 1) return;

            this.visualY = 0;
            this.tile = target;
            inputState.down = false;
            if (this.tile === course.length) {
                finishCourse();
                return;
            }

            this.balanceLevel += CONFIG.JUMP.LANDING_LEANS[this.jumpLevel] * this.leanSign();
            this.setState(obstacles.has(this.tile) ? STATE.FALLING : STATE.LANDING);
            this.fallIfUnbalanced();
        },

        updateBalance(dt) {
            const { INPUT_FORCE, DAMPING, MAX_SPEED, PULL, PULL_RANGE } = CONFIG.BALANCE;

            let inputForce = 0;
            if (inputState.left) inputForce = -INPUT_FORCE;
            else if (inputState.right) inputForce = INPUT_FORCE;

            this.swayTimer += dt;
            if (this.swayTimer > this.swayChangeInterval && Math.random() < CONFIG.SWAY.CHANGE_PROB) {
                this.swayTarget = (Math.random() - 0.5) * 2;
                this.swayChangeInterval = CONFIG.SWAY.INTERVAL_MIN + Math.random() * (CONFIG.SWAY.INTERVAL_MAX - CONFIG.SWAY.INTERVAL_MIN);
                this.swayTimer = 0;
            }
            this.swayCurrent += (this.swayTarget - this.swayCurrent) * (1 - Math.pow(1 - CONFIG.SWAY.LERP_SPEED, dt));

            const swayForce = this.swayCurrent * CONFIG.SWAY.INTENSITY + (Math.random() - 0.5) * CONFIG.SWAY.JITTER;
            const pullForce = PULL * clamp(this.balanceLevel / PULL_RANGE, -1, 1);

            this.forces = { input: inputForce, sway: swayForce, pull: pullForce };

            const decay = Math.pow(DAMPING, dt);
            const gain = (1 - decay) * DAMPING / (1 - DAMPING);
            this.balanceVelocity = clamp(
                this.balanceVelocity * decay + (inputForce + swayForce + pullForce) * gain,
                -MAX_SPEED, MAX_SPEED
            );
            this.balanceLevel += this.balanceVelocity * dt;
            this.fallIfUnbalanced();
        },

        updateMovement(dt) {
            if (this.stepProgress === 0) {
                const wantsStep = inputState.down || inputState.downHeld;
                inputState.down = false;
                if (!wantsStep || obstacles.has(this.tile + 1)) {
                    this.actionState = STATE.IDLE;
                    return;
                }
            }

            this.actionState = STATE.WALKING;
            const progress = Math.min(dt / CONFIG.WALK.STEP_TIME, 1 - this.stepProgress);
            this.stepProgress += progress;
            this.balanceLevel += CONFIG.WALK.LEAN * progress * this.leanSign();

            if (this.stepProgress >= 1 - 1e-6) {
                this.tile += 1;
                this.stepProgress = 0;
            }
            this.position = this.tile + this.stepProgress;
            if (this.tile === course.length) finishCourse();
        },

        draw() {
            const fallsLeft = this.balanceLevel < 0;
            let frame;
            let x = (canvas.width - SPRITE_WIDTH) / 2;
            let y = (canvas.height - SPRITE_HEIGHT) / 2 + this.visualY;
            let rotation = 0;

            switch (this.actionState) {
                case STATE.FALLING:
                    frame = fallsLeft ? ANIMATIONS.falling_left : ANIMATIONS.falling_right;
                    x += fallsLeft ? -FALLING_OFFSET_X : FALLING_OFFSET_X / 2;
                    break;
                case STATE.FALLEN:
                    frame = ANIMATIONS.fallen;
                    x += fallsLeft ? -FALLEN_OFFSET_X : FALLEN_OFFSET_X;
                    y += FALLEN_OFFSET_Y;
                    break;
                case STATE.JUMP_CHARGING:
                    frame = ANIMATIONS.jumping_charge[this.jumpLevel];
                    break;
                case STATE.JUMPING:
                    frame = ANIMATIONS.jumping;
                    rotation = (this.balanceLevel / BALANCE_THRESHOLD.MAX) * CONFIG.JUMP.ROTATION;
                    break;
                default: {
                    const step = this.actionState === STATE.WALKING ? WALK_SEQUENCE[this.tile % WALK_SEQUENCE.length] : 0;
                    frame = ANIMATIONS[this.leanPose()][step];
                }
            }

            ctx.save();
            ctx.translate(x + SPRITE_WIDTH / 2, y + SPRITE_HEIGHT);
            ctx.rotate(rotation);
            ctx.drawImage(
                images.spriteSheet,
                frame.x, frame.y, SPRITE_WIDTH, SPRITE_HEIGHT,
                -SPRITE_WIDTH / 2, -SPRITE_HEIGHT, SPRITE_WIDTH, SPRITE_HEIGHT
            );
            ctx.restore();
        }
    };

    // --- 게임 로직 ---
    const STORAGE_KEY = 'ataho-balance';
    const records = loadRecords();

    function loadRecords() {
        try {
            return { times: {}, endless: 0, hasStone: false, ...JSON.parse(localStorage.getItem(STORAGE_KEY)) };
        } catch (e) {
            return { times: {}, endless: 0, hasStone: false };
        }
    }

    function saveRecords() {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(records)); } catch (e) { }
    }

    function resetStage(nextCourse) {
        course = nextCourse;
        elapsedTime = 0;
        obstacles.clear();
        generatedTo = CONFIG.COURSE.CLEAR_START;
        obstacleRun = 0;
        ataho.reset();
        resetInput();
        generateObstacles();
    }

    function startCourse(nextCourse) {
        closePanel();
        resetStage(nextCourse);
        mode = 'play';
        playMusic('bgm');
        if (jumpTouchBtn) jumpTouchBtn.show();
    }

    function endPlay(nextMode) {
        mode = nextMode;
        resultScreenTimer = 0;
        if (jumpTouchBtn) jumpTouchBtn.hide();
    }

    function finishCourse() {
        ataho.setState(STATE.IDLE);
        ataho.balanceLevel = 0;
        const best = records.times[course.id];
        if (!best || elapsedTime < best) records.times[course.id] = Math.round(elapsedTime);
        saveRecords();
        endPlay('finished');
    }

    function finishFall() {
        ataho.setState(STATE.FALLEN);
        if (course === COURSES.endless && ataho.tile > records.endless) {
            records.endless = ataho.tile;
            saveRecords();
        }
        endPlay('fallen');
        stopMusic();
        playFallenSfx();
    }

    function obstacleRule(tile) {
        if (course !== COURSES.endless) return course;
        let end = 0;
        return FINITE_COURSES.find(({ length }) => tile <= (end += length)) || COURSES.expert;
    }

    function generateObstacles() {
        const visibleTiles = Math.ceil(canvas.height / TILE_SIZE);
        const last = Math.min(ataho.tile + visibleTiles, course.length - CONFIG.COURSE.CLEAR_END - 1);
        while (generatedTo < last) {
            generatedTo += 1;
            const rule = obstacleRule(generatedTo);
            if (Math.random() >= rule.chance || obstacleRun >= rule.maxRun) {
                obstacleRun = 0;
                continue;
            }
            obstacleRun += 1;
            obstacles.add(generatedTo);
        }
        obstacles.forEach(tile => {
            if (tile < ataho.tile - visibleTiles) obstacles.delete(tile);
        });
    }

    // --- 렌더링 ---
    function startLineY() {
        return canvas.height / 2 - ataho.position * TILE_SIZE;
    }

    function drawBackgroundTiles() {
        const startY = startLineY();
        const left = canvas.width / 4;
        const firstRow = Math.floor((canvas.height / 4 - startY) / TILE_SIZE);
        const lastRow = Math.ceil((3 * canvas.height / 4 - startY) / TILE_SIZE);
        const mapHeight = mapTileGrid.length;

        for (let row = firstRow; row <= lastRow; row++) {
            const tileRow = mapTileGrid[((row % mapHeight) + mapHeight) % mapHeight];
            tileRow.forEach(({ tx, ty }, col) => {
                if (tx === 1 && ty === 0) return;
                ctx.drawImage(
                    images.tileset,
                    tx * TILE_SIZE, ty * TILE_SIZE, TILE_SIZE, TILE_SIZE,
                    left + col * TILE_SIZE, startY + row * TILE_SIZE, TILE_SIZE, TILE_SIZE
                );
            });
        }
    }

    function drawBeam() {
        const beamX = canvas.width / 2 - images.beamStart.width / 2;
        const startY = startLineY();
        const endY = startY + course.length * TILE_SIZE + CONFIG.COURSE.BEAM_END_OFFSET;
        const midHeight = images.beamMid.height;

        if (startY > -images.beamStart.height) {
            ctx.drawImage(images.beamStart, beamX, Math.floor(startY));
        }

        let midY = startY + images.beamStart.height;
        if (midY < 0) midY += Math.floor(-midY / midHeight) * midHeight;
        const bottom = Math.min(canvas.height, endY);
        for (; midY < bottom; midY += midHeight) {
            const h = Math.min(midHeight, bottom - midY);
            ctx.drawImage(images.beamMid, 0, 0, images.beamMid.width, h, beamX, Math.floor(midY), images.beamMid.width, h);
        }

        if (endY < canvas.height) ctx.drawImage(images.beamEnd, beamX, Math.floor(endY));
    }

    function drawObstacles() {
        const spikeX = canvas.width / 2 - images.beamSpike.width / 2;
        obstacles.forEach(tile => {
            const drawY = startLineY() + (tile + 1) * TILE_SIZE - CONFIG.COURSE.SPIKE_LIFT;
            if (drawY <= -images.beamSpike.height || drawY >= canvas.height) return;
            ctx.drawImage(tile === ataho.tile ? images.beamSpikeRed : images.beamSpike, spikeX, drawY);
        });
    }

    function renderWorld() {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.save();
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.scale(2, 2);
        ctx.translate(-canvas.width / 2, -canvas.height / 2);
        drawBackgroundTiles();
        drawBeam();
        drawObstacles();
        ataho.draw();
        ctx.restore();
    }

    // --- 패널 ---
    let activePanel = null;

    function closePanel() {
        if (!activePanel) return;
        activePanel.menu.disable();
        activePanel.overlay.remove();
        activePanel = null;
    }

    function openPanel({ lines, actions, vertical }) {
        closePanel();

        const overlay = document.createElement('div');
        overlay.className = 'ui-panel-overlay';
        const panel = document.createElement('div');
        panel.className = 'frame-box ui-panel';
        const cursor = document.createElement('div');
        cursor.className = 'ui-cursor';
        cursor.hidden = true;
        panel.appendChild(cursor);

        lines.forEach(line => {
            if (line instanceof Node) {
                panel.appendChild(line);
                return;
            }
            const p = document.createElement('p');
            p.className = 'ui-panel-title';
            p.textContent = line;
            panel.appendChild(p);
        });

        const actionsEl = document.createElement('div');
        actionsEl.className = 'ui-panel-actions' + (vertical ? ' balance-list' : '');
        const buttons = actions.map(({ label, record, onSelect }) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            const name = document.createElement('span');
            name.textContent = label;
            btn.appendChild(name);
            if (record) {
                const value = document.createElement('span');
                value.textContent = record;
                btn.appendChild(value);
            }
            btn.addEventListener('click', onSelect);
            actionsEl.appendChild(btn);
            return btn;
        });
        panel.appendChild(actionsEl);
        overlay.appendChild(panel);
        document.getElementById('ui-overlay').appendChild(overlay);

        const menu = new UIKeyboardMenu(panel, cursor, buttons);
        menu.enable();
        menu.selectFirst();
        activePanel = { overlay, menu };
    }

    function realignCursor() {
        const menu = activePanel && activePanel.menu;
        if (menu && menu.idx >= 0) menu._place(menu.buttons[menu.idx]);
    }

    function recordLabel({ id }) {
        if (id === 'endless') return records.endless ? String(records.endless) : '';
        return records.times[id] ? formatTime(records.times[id]).join(':') : '';
    }

    function openSelect() {
        mode = 'select';
        resetStage(course === COURSES.endless ? COURSES.beginner : course);
        playMusic('bgm');

        const courses = records.times.expert ? [...FINITE_COURSES, COURSES.endless] : FINITE_COURSES;
        openPanel({
            lines: ['「여긴 동작수련을 하는 곳\n시험삼아 해보고 가시죠？'],
            actions: [
                ...courses.map(c => ({ label: c.label, record: recordLabel(c), onSelect: () => startCourse(c) })),
                { label: '그만둔다', onSelect: () => { window.location.href = '../index.html'; } }
            ],
            vertical: true
        });
    }

    function openRetry(lines, quitLabel) {
        openPanel({
            lines,
            actions: [
                { label: '다시 도전한다', onSelect: () => startCourse(course) },
                { label: quitLabel, onSelect: openSelect }
            ]
        });
    }

    function openClear(reward) {
        clearTime.setNums(...formatTime(elapsedTime));
        openRetry([course.clearLine, reward, clearTime.el].filter(Boolean), '그만둔다');
    }

    function takeStone() {
        records.hasStone = true;
        saveRecords();
        openClear('「마수석」을 입수했다');
    }

    function openExpertReward() {
        openPanel({
            lines: [course.clearLine, '이 중에서 맘에 드는 걸\n하나만 골라 가세요'],
            actions: [
                { label: '회복의 두루마리', onSelect: () => openClear(COURSES.intermediate.reward) },
                { label: '탈출의 두루마리', onSelect: () => openClear(COURSES.advanced.reward) },
                records.hasStone
                    ? { label: '１０００Ｇ', onSelect: () => openClear('１０００Ｇ를 받았다') }
                    : { label: '마수석', onSelect: takeStone },
                { label: '필요없다', onSelect: () => openClear() }
            ],
            vertical: true
        });
    }

    function openResult() {
        if (mode === 'fallen') {
            playMusic('overBgm');
            openRetry(['「유감이네요\n그럼 다음에 다시'], '때려치운다');
        } else if (course === COURSES.expert) {
            openExpertReward();
        } else {
            openClear(course.reward);
        }
    }

    // --- 디버그 패널 ---
    let debugPanel = null;

    function toggleDebugPanel() {
        if (debugPanel) {
            debugPanel.remove();
            debugPanel = null;
            return;
        }
        debugPanel = document.createElement('pre');
        Object.assign(debugPanel.style, {
            position: 'fixed',
            top: '10px',
            right: '10px',
            background: 'rgba(0,0,0,0.75)',
            color: '#0f0',
            font: '12px/1.6 monospace',
            padding: '10px 14px',
            borderRadius: '6px',
            pointerEvents: 'none',
            zIndex: '9999',
            whiteSpace: 'pre',
            minWidth: '220px'
        });
        document.body.appendChild(debugPanel);
    }

    function updateDebugPanel() {
        const bar = (val, max, width = 20) => {
            const pct = Math.abs(val) / max;
            const filled = Math.round(pct * width);
            const dir = val >= 0 ? '>' : '<';
            return dir.repeat(filled).padEnd(width, '·');
        };

        const lines = [
            `state        ${ataho.actionState}`,
            `lean         ${ataho.leanPose()}`,
            ``,
            `balance      ${ataho.balanceLevel.toFixed(2).padStart(7)} / ${BALANCE_THRESHOLD.MAX}`,
            `             [${bar(ataho.balanceLevel, BALANCE_THRESHOLD.MAX)}]`,
            `velocity     ${ataho.balanceVelocity.toFixed(3).padStart(7)}`,
            ``,
            `inputForce   ${ataho.forces.input.toFixed(3).padStart(7)}`,
            `swayForce    ${ataho.forces.sway.toFixed(4).padStart(7)}`,
            `swayCurrent  ${ataho.swayCurrent.toFixed(3).padStart(7)}`,
            `swayTarget   ${ataho.swayTarget.toFixed(3).padStart(7)}`,
            `swayNext     ${Math.max(0, ataho.swayChangeInterval - ataho.swayTimer).toFixed(0).padStart(4)}f`,
            ``,
            `pullForce    ${ataho.forces.pull.toFixed(3).padStart(7)}`,
            `tile         ${ataho.tile} / ${course.length}`,
        ];

        if (ataho.actionState === STATE.FALLING) {
            lines.push(`fallTimer    ${ataho.stateTimer.toFixed(1).padStart(4)} / ${FALL_TIME}`);
        }
        if (ataho.actionState === STATE.JUMP_CHARGING) {
            lines.push(`chargeTimer  ${ataho.stateTimer.toFixed(0).padStart(4)}f  lv${ataho.jumpLevel}`);
        }
        debugPanel.textContent = lines.join('\n');
    }

    // --- 입력 핸들러 ---
    const KEY_ACTIONS = {
        KeyS: 'down', ArrowDown: 'down',
        KeyA: 'left', ArrowLeft: 'left',
        KeyD: 'right', ArrowRight: 'right',
        Space: 'space'
    };

    function setInput(action, pressed) {
        inputState[action] = pressed;
        if (action === 'down') inputState.downHeld = pressed;
    }

    const handleKeyDown = (e) => {
        if (e.repeat || mode !== 'play') return;
        if (KEY_ACTIONS[e.code]) setInput(KEY_ACTIONS[e.code], true);
    };

    const handleKeyUp = (e) => {
        if (KEY_ACTIONS[e.code]) setInput(KEY_ACTIONS[e.code], false);
    };

    const handleTouchEnd = (e) => {
        e.preventDefault();
        ['left', 'right', 'down'].forEach(action => setInput(action, false));
    };

    const handleTouch = (e) => {
        e.preventDefault();
        if (mode !== 'play') return;

        const { clientX, clientY } = e.touches[0];
        const offset = clientX / window.innerWidth * 2 - 1;
        inputState.left = offset <= -TOUCH_DEADZONE;
        inputState.right = offset >= TOUCH_DEADZONE;
        const { top, bottom } = canvas.getBoundingClientRect();
        const visibleBottom = Math.min(bottom, window.innerHeight);
        inputState.downHeld = clientY > top + (visibleBottom - top) * TOUCH_LOWER_ZONE;
        inputState.down = inputState.downHeld && e.type === 'touchstart';
    };

    function resetInput() {
        Object.keys(inputState).forEach(key => inputState[key] = false);
    }

    function clearInput() {
        resetInput();
        if (ataho.actionState === STATE.JUMP_CHARGING) ataho.setState(STATE.IDLE);
    }

    const blockHeldKeys = (e) => {
        if (e.repeat && mode !== 'play' && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            e.stopPropagation();
        }
    };

    // --- 게임 루프 ---
    function byFrame(timestamp) {
        requestAnimationFrame(byFrame);

        const dt = lastTimestamp ? Math.min((timestamp - lastTimestamp) / FRAME_MS, 3) : 1;
        lastTimestamp = timestamp;

        if (mode === 'play') {
            elapsedTime += dt * FRAME_MS;
            ataho.update(dt);
            generateObstacles();
        } else if (mode !== 'select' && !activePanel) {
            resultScreenTimer += dt;
            if (resultScreenTimer >= RESULT_SCREEN_DELAY) openResult();
        }

        renderWorld();
        updateHUD();
        if (debugPanel) updateDebugPanel();
    }

    // --- 초기화 ---
    window.addEventListener('keydown', blockHeldKeys, true);
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', clearInput);
    window.addEventListener('resize', realignCursor);
    document.fonts.ready.then(realignCursor);

    canvas.addEventListener('touchstart', handleTouch, { passive: false });
    canvas.addEventListener('touchmove', handleTouch, { passive: false });
    canvas.addEventListener('touchend', handleTouchEnd, { passive: false });
    canvas.addEventListener('touchcancel', handleTouchEnd, { passive: false });

    ['touchstart', 'click', 'keydown'].forEach(evt =>
        window.addEventListener(evt, unlockAudio, { once: true, passive: false })
    );

    if (UITouchButton.supported) {
        jumpTouchBtn = new UITouchButton({
            icon: UITouchButton.ICONS.space,
            wideIcon: true,
            label: 'Space',
            onPress: () => { inputState.space = true; },
            onRelease: () => { inputState.space = false; }
        });
    }

    buildMapGrid();

    canvas.style.touchAction = 'none';

    window.debug = {
        toggleStats: toggleDebugPanel,
        toggleMute() { muteBtn.toggle(); }
    };

    console.log(
        '%c[디버그 명령어]%c\n' +
        '  debug.toggleStats()   — 수치 패널 ON/OFF\n' +
        '  debug.toggleMute()    — 오디오 ON/OFF',
        'color:#000;font-weight:bold', 'color:inherit'
    );

    Object.keys(BGM_PATHS).forEach(loadBgm);
    loadImages().then(() => {
        const redSpike = document.createElement('canvas');
        redSpike.width = images.beamSpike.width;
        redSpike.height = images.beamSpike.height;
        const redCtx = redSpike.getContext('2d');
        redCtx.filter = 'sepia(1) hue-rotate(-50deg) saturate(5) brightness(0.8)';
        redCtx.drawImage(images.beamSpike, 0, 0);
        images.beamSpikeRed = redSpike;

        openSelect();
        requestAnimationFrame(byFrame);
    }).catch(error => {
        console.error('리소스 로드 중 오류 발생:', error);
    });
})();
