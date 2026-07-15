// ============ 出气筒 - 暴揍讨厌的人 ============
// 横版格斗游戏核心逻辑

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');

// ============ 游戏状态 ============
const STATE = {
    MENU: 'menu',
    PLAYING: 'playing',
    PAUSED: 'paused',
    WIN: 'win'
};

let gameState = STATE.MENU;

// ============ 玩家数据 ============
let player = {
    x: 200,
    y: 0,
    width: 60,
    height: 120,
    vy: 0,
    health: 100,
    maxHealth: 100,
    facing: 1, // 1=right, -1=left
    attacking: false,
    attackTimer: 0,
    attackCooldown: 0,
    hurt: false,
    hurtTimer: 0,
    animFrame: 0,
    animTimer: 0,
    currentWeapon: 'fist',
    gunCooldown: 0,
};

let enemy = {
    x: 600,
    y: 0,
    width: 55,
    height: 110,
    vy: 0,
    health: 100,
    maxHealth: 100,
    facing: -1,
    attacking: false,
    attackTimer: 0,
    attackCooldown: 0,
    hurt: false,
    hurtTimer: 0,
    animFrame: 0,
    animTimer: 0,
    aiTimer: 0,
    aiState: 'idle', // idle, approach, attack, retreat
    name: '敌人',
};

let score = 0;
let combo = 0;
let maxCombo = 0;
let comboTimer = 0;
let particles = [];
let screenShake = 0;
let hitEffects = [];
let floatingTexts = [];
let bullets = [];
let enemyImage = null;
let groundY = 0;

// ============ 武器数据 ============
const WEAPONS = {
    fist: { name: '拳头', damage: 8, cooldown: 12, range: 70, icon: '👊', knockback: 5 },
    nunchaku: { name: '双节棍', damage: 15, cooldown: 18, range: 80, icon: '🥋', knockback: 8 },
    bat: { name: '棒球棍', damage: 22, cooldown: 25, range: 90, icon: '🏏', knockback: 12 },
    gun: { name: '手枪', damage: 35, cooldown: 45, range: 500, icon: '🔫', knockback: 15, bullet: true },
};

// ============ 键盘状态 ============
const keys = {};
let keyJustPressed = {};

// ============ 音效生成器 ============
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

function playSound(freq, type, duration, vol = 0.1) {
    try {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
        gain.gain.setValueAtTime(vol, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + duration);
    } catch (e) {}
}

function sfxPunch() { playSound(200, 'square', 0.1, 0.15); playSound(80, 'sawtooth', 0.08, 0.08); }
function sfxHeavy() { playSound(120, 'square', 0.15, 0.2); playSound(60, 'sawtooth', 0.12, 0.1); }
function sfxGun() { playSound(300, 'square', 0.05, 0.3); playSound(50, 'sawtooth', 0.15, 0.15); }
function sfxHit() { playSound(400, 'square', 0.08, 0.05); }
function sfxCombo() { playSound(600, 'square', 0.06, 0.1); playSound(800, 'square', 0.04, 0.08); }
function sfxDeath() { playSound(100, 'sawtooth', 0.3, 0.4); playSound(50, 'triangle', 0.2, 0.3); }

// ============ 粒子系统 ============
function spawnParticles(x, y, count, color, speed = 4) {
    for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const spd = Math.random() * speed + 2;
        particles.push({
            x, y,
            vx: Math.cos(angle) * spd,
            vy: Math.sin(angle) * spd - 3,
            life: 1,
            decay: 0.02 + Math.random() * 0.04,
            color,
            size: 2 + Math.random() * 4,
        });
    }
}

function spawnHitEffect(x, y, weapon) {
    hitEffects.push({
        x, y,
        life: 1,
        decay: 0.06,
        weapon,
    });
}

function spawnFloatingText(x, y, text, color = '#ffd700') {
    floatingTexts.push({
        x, y,
        text,
        color,
        life: 1,
        decay: 0.02,
        vy: -3,
    });
}

// ============ 子弹系统 ============
function shootBullet() {
    if (player.gunCooldown > 0) return false;
    bullets.push({
        x: player.x + player.facing * 40,
        y: player.y + player.height / 2 - 5,
        vx: player.facing * 15,
        life: 1,
        decay: 0.008,
    });
    player.gunCooldown = 45;
    sfxGun();
    screenShake = 8;
    spawnParticles(player.x + player.facing * 50, player.y + player.height / 2, 8, '#ffd700', 3);
    return true;
}

// ============ 攻击系统 ============
function playerAttack() {
    if (player.attackCooldown > 0 || player.attacking) return;
    if (player.hurt) return;

    const weapon = WEAPONS[player.currentWeapon];

    if (weapon.bullet) {
        if (!shootBullet()) return;
    }

    player.attacking = true;
    player.attackTimer = 10;
    player.attackCooldown = weapon.cooldown;

    if (weapon.bullet) {
        sfxGun();
    } else if (player.currentWeapon === 'fist') {
        sfxPunch();
    } else {
        sfxHeavy();
    }

    // 检测近战命中
    if (!weapon.bullet) {
        checkMeleeHit(weapon);
    }
}

function checkMeleeHit(weapon) {
    const attackX = player.x + player.facing * weapon.range / 2;
    const attackY = player.y + player.height / 2;
    const enemyCX = enemy.x + enemy.width / 2;
    const enemyCY = enemy.y + enemy.height / 2;

    const dist = Math.abs(attackX - enemyCX);

    if (dist < weapon.range + enemy.width / 2 && Math.abs(attackY - enemyCY) < enemy.height / 2) {
        dealDamageToEnemy(weapon);
    }
}

function dealDamageToEnemy(weapon) {
    const dmg = weapon.damage + Math.floor(Math.random() * 5);
    enemy.health = Math.max(0, enemy.health - dmg);
    enemy.hurt = true;
    enemy.hurtTimer = 15;

    // 击退
    const kb = weapon.knockback;
    enemy.x += player.facing * kb;
    enemy.x = Math.max(50, Math.min(canvas.width - enemy.width - 50, enemy.x));

    // 效果
    spawnParticles(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2, 10, '#ff4444', 5);
    spawnHitEffect(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2, player.currentWeapon);
    spawnFloatingText(enemy.x + enemy.width / 2, enemy.y, `-${dmg}`, '#ffd700');
    screenShake = Math.min(15, weapon.knockback);

    // 连击
    combo++;
    comboTimer = 60;
    if (combo > maxCombo) maxCombo = combo;
    score += dmg * (1 + Math.floor(combo / 5));

    if (combo >= 5 && combo % 5 === 0) sfxCombo();

    updateHUD();

    if (enemy.health <= 0) {
        enemyDeath();
    }
}

function enemyDeath() {
    spawnParticles(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2, 40, '#ff4444', 8);
    spawnParticles(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2, 20, '#ffd700', 6);
    spawnFloatingText(enemy.x + enemy.width / 2, enemy.y - 30, 'KO!', '#ff4444');
    sfxDeath();
    screenShake = 20;

    // 延迟显示胜利
    setTimeout(() => {
        if (gameState === STATE.PLAYING) {
            gameState = STATE.WIN;
            showWinScreen();
        }
    }, 800);
}

// ============ 敌人AI ============
function enemyAI() {
    if (enemy.health <= 0) return;

    enemy.aiTimer--;

    if (enemy.aiTimer <= 0) {
        enemy.aiTimer = 40 + Math.floor(Math.random() * 60);
        const dist = player.x - enemy.x;
        const absDist = Math.abs(dist);

        if (absDist < 100 && Math.random() < 0.4) {
            enemy.aiState = 'attack';
        } else if (absDist > 250) {
            enemy.aiState = 'approach';
        } else if (absDist < 60 && Math.random() < 0.3) {
            enemy.aiState = 'retreat';
        } else {
            enemy.aiState = Math.random() < 0.6 ? 'approach' : 'idle';
        }
    }

    switch (enemy.aiState) {
        case 'approach':
            enemy.facing = player.x > enemy.x ? 1 : -1;
            enemy.x += enemy.facing * 1.5;
            break;
        case 'retreat':
            enemy.facing = player.x > enemy.x ? -1 : 1;
            enemy.x += enemy.facing * 1.2;
            break;
        case 'attack':
            enemy.facing = player.x > enemy.x ? 1 : -1;
            if (enemy.attackCooldown <= 0 && !enemy.attacking) {
                enemy.attacking = true;
                enemy.attackTimer = 12;
                enemy.attackCooldown = 50 + Math.floor(Math.random() * 40);

                // 检测是否击中玩家
                const dist = Math.abs(player.x - enemy.x);
                if (dist < 80) {
                    const dmg = 3 + Math.floor(Math.random() * 4);
                    player.health = Math.max(0, player.health - dmg);
                    player.hurt = true;
                    player.hurtTimer = 12;
                    player.x -= enemy.facing * 8;
                    player.x = Math.max(30, Math.min(canvas.width - player.width - 30, player.x));
                    spawnParticles(player.x + player.width / 2, player.y + player.height / 2, 5, '#4ecdc4', 3);
                    spawnFloatingText(player.x + player.width / 2, player.y, `-${dmg}`, '#ff6b6b');
                    screenShake = 3;
                    sfxHit();
                    updateHUD();
                }
            }
            break;
        case 'idle':
        default:
            // 偶尔微调位置
            if (Math.random() < 0.1) {
                enemy.x += (Math.random() - 0.5) * 2;
            }
            break;
    }

    // 限制敌人位置
    enemy.x = Math.max(50, Math.min(canvas.width - enemy.width - 50, enemy.x));
}

// ============ 更新循环 ============
function update() {
    if (gameState !== STATE.PLAYING) return;

    // 地面
    groundY = canvas.height - 50;

    // 玩家物理
    player.y += player.vy;
    player.vy += 0.6; // 重力
    if (player.y + player.height >= groundY) {
        player.y = groundY - player.height;
        player.vy = 0;
    }

    // 敌人物理
    enemy.y += enemy.vy;
    enemy.vy += 0.6;
    if (enemy.y + enemy.height >= groundY) {
        enemy.y = groundY - enemy.height;
        enemy.vy = 0;
    }

    // 玩家输入
    handleInput();

    // 更新计时器
    if (player.attackCooldown > 0) player.attackCooldown--;
    if (player.attackTimer > 0) {
        player.attackTimer--;
        if (player.attackTimer <= 0) player.attacking = false;
    }
    if (player.hurtTimer > 0) {
        player.hurtTimer--;
        if (player.hurtTimer <= 0) player.hurt = false;
    }
    if (player.gunCooldown > 0) player.gunCooldown--;
    if (comboTimer > 0) {
        comboTimer--;
        if (comboTimer <= 0) combo = 0;
    }

    if (enemy.attackCooldown > 0) enemy.attackCooldown--;
    if (enemy.attackTimer > 0) {
        enemy.attackTimer--;
        if (enemy.attackTimer <= 0) enemy.attacking = false;
    }
    if (enemy.hurtTimer > 0) {
        enemy.hurtTimer--;
        if (enemy.hurtTimer <= 0) enemy.hurt = false;
    }

    // 动画
    player.animTimer++;
    if (player.animTimer > 8) {
        player.animTimer = 0;
        player.animFrame = (player.animFrame + 1) % 4;
    }

    enemy.animTimer++;
    if (enemy.animTimer > 10) {
        enemy.animTimer = 0;
        enemy.animFrame = (enemy.animFrame + 1) % 4;
    }

    // 敌人AI
    enemyAI();

    // 更新子弹
    for (let i = bullets.length - 1; i >= 0; i--) {
        const b = bullets[i];
        b.x += b.vx;
        b.life -= b.decay;
        if (b.life <= 0 || b.x < -50 || b.x > canvas.width + 50) {
            bullets.splice(i, 1);
            continue;
        }
        // 检测子弹击中敌人
        if (enemy.health > 0) {
            const ecx = enemy.x + enemy.width / 2;
            const ecy = enemy.y + enemy.height / 2;
            if (Math.abs(b.x - ecx) < enemy.width / 2 + 15 && Math.abs(b.y - ecy) < enemy.height / 2 + 15) {
                const weapon = WEAPONS.gun;
                dealDamageToEnemy(weapon);
                bullets.splice(i, 1);
            }
        }
    }

    // 更新粒子
    for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.1;
        p.life -= p.decay;
        if (p.life <= 0) particles.splice(i, 1);
    }

    // 更新打击效果
    for (let i = hitEffects.length - 1; i >= 0; i--) {
        hitEffects[i].life -= hitEffects[i].decay;
        if (hitEffects[i].life <= 0) hitEffects.splice(i, 1);
    }

    // 更新浮动文字
    for (let i = floatingTexts.length - 1; i >= 0; i--) {
        const ft = floatingTexts[i];
        ft.y += ft.vy;
        ft.life -= ft.decay;
        if (ft.life <= 0) floatingTexts.splice(i, 1);
    }

    // 屏幕震动衰减
    if (screenShake > 0) screenShake *= 0.85;
    if (screenShake < 0.5) screenShake = 0;

    // 边界限制
    player.x = Math.max(30, Math.min(canvas.width - player.width - 30, player.x));
    enemy.x = Math.max(50, Math.min(canvas.width - enemy.width - 50, enemy.x));

    // 检查玩家死亡
    if (player.health <= 0) {
        player.health = 100;
        enemy.health = 100;
        combo = 0;
        updateHUD();
        spawnFloatingText(player.x + player.width / 2, player.y - 20, '复活!', '#4ecdc4');
    }
}

function handleInput() {
    const speed = 4;

    if (keys['ArrowLeft'] || keys['KeyA'] || keys['a'] || keys['A']) {
        player.x -= speed;
        player.facing = -1;
    }
    if (keys['ArrowRight'] || keys['KeyD'] || keys['d'] || keys['D']) {
        player.x += speed;
        player.facing = 1;
    }
    if ((keys['ArrowUp'] || keys['KeyW'] || keys['w'] || keys['W']) && player.y + player.height >= groundY) {
        player.vy = -10;
    }

    // 攻击
    if (keys['KeyJ'] || keys['j'] || keys['J'] || keys['Space'] || keys[' ']) {
        playerAttack();
    }

    // 武器切换
    if (keyJustPressed['Digit1'] || keyJustPressed['1']) selectWeapon('fist');
    if (keyJustPressed['Digit2'] || keyJustPressed['2']) selectWeapon('nunchaku');
    if (keyJustPressed['Digit3'] || keyJustPressed['3']) selectWeapon('bat');
    if (keyJustPressed['Digit4'] || keyJustPressed['4']) selectWeapon('gun');

    // 清除单次按键
    keyJustPressed = {};
}

function selectWeapon(weapon) {
    player.currentWeapon = weapon;
    document.querySelectorAll('.weapon-btn').forEach(b => b.classList.remove('active'));
    document.querySelector(`[data-weapon="${weapon}"]`)?.classList.add('active');
}

// ============ 渲染 ============
function render() {
    if (gameState !== STATE.PLAYING) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // 屏幕震动偏移
    const shakeX = screenShake > 0 ? (Math.random() - 0.5) * screenShake : 0;
    const shakeY = screenShake > 0 ? (Math.random() - 0.5) * screenShake : 0;

    ctx.save();
    ctx.translate(shakeX, shakeY);

    // 背景
    drawBackground();

    // 地面
    drawGround();

    // 敌人（后面）
    if (enemy.health > 0) drawEnemy();

    // 玩家
    drawPlayer();

    // 子弹
    drawBullets();

    // 打击效果
    drawHitEffects();

    // 粒子
    drawParticles();

    // 浮动文字
    drawFloatingTexts();

    ctx.restore();
}

function drawBackground() {
    // 天空渐变
    const skyGrad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    skyGrad.addColorStop(0, '#0a0a2e');
    skyGrad.addColorStop(0.5, '#1a1a3e');
    skyGrad.addColorStop(1, '#2a1a3e');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // 远处的建筑剪影
    ctx.fillStyle = '#15152a';
    for (let i = 0; i < canvas.width; i += 80) {
        const h = 100 + Math.sin(i * 0.3) * 60 + Math.cos(i * 0.15) * 80;
        ctx.fillRect(i, groundY - h, 60, h);
    }

    // 近处建筑
    ctx.fillStyle = '#1a1a30';
    for (let i = 0; i < canvas.width; i += 120) {
        const h = 60 + Math.sin(i * 0.5 + 1) * 40;
        ctx.fillRect(i + 10, groundY - h, 80, h);
    }

    // 星星
    ctx.fillStyle = '#fff';
    for (let i = 0; i < 30; i++) {
        const sx = (i * 137 + 50) % canvas.width;
        const sy = (i * 89 + 30) % (groundY * 0.6);
        const alpha = 0.3 + Math.sin(Date.now() / 1000 + i) * 0.3;
        ctx.globalAlpha = alpha;
        ctx.fillRect(sx, sy, 1.5, 1.5);
    }
    ctx.globalAlpha = 1;

    // 月亮
    ctx.fillStyle = '#ffeebb';
    ctx.beginPath();
    ctx.arc(canvas.width - 100, 80, 40, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0a0a2e';
    ctx.beginPath();
    ctx.arc(canvas.width - 85, 72, 35, 0, Math.PI * 2);
    ctx.fill();
}

function drawGround() {
    // 地面
    const groundGrad = ctx.createLinearGradient(0, groundY, 0, canvas.height);
    groundGrad.addColorStop(0, '#2a2a3a');
    groundGrad.addColorStop(0.1, '#1a1a2a');
    groundGrad.addColorStop(1, '#0a0a1a');
    ctx.fillStyle = groundGrad;
    ctx.fillRect(0, groundY, canvas.width, canvas.height - groundY);

    // 地面线
    ctx.strokeStyle = '#444';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    ctx.lineTo(canvas.width, groundY);
    ctx.stroke();

    // 地面纹理
    ctx.strokeStyle = '#222';
    ctx.lineWidth = 1;
    for (let i = 0; i < canvas.width; i += 30) {
        ctx.beginPath();
        ctx.moveTo(i, groundY + 2);
        ctx.lineTo(i + 15, groundY + 2);
        ctx.stroke();
    }
}

function drawPlayer() {
    const px = player.x;
    const py = player.y;
    const pw = player.width;
    const ph = player.height;

    // 受伤闪烁
    if (player.hurt && Math.floor(player.hurtTimer / 3) % 2 === 0) {
        ctx.globalAlpha = 0.5;
    }

    // 阴影
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.ellipse(px + pw / 2, groundY, pw / 2, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // 身体
    const bodyColor = '#4ecdc4';
    ctx.fillStyle = bodyColor;

    // 腿
    const legOffset = player.animFrame % 2 === 0 ? 3 : -3;
    ctx.fillRect(px + 10, py + ph - 30, 14, 30);
    ctx.fillRect(px + pw - 24, py + ph - 30, 14, 30);

    // 鞋子
    ctx.fillStyle = '#333';
    ctx.fillRect(px + 8 + legOffset, py + ph - 5, 18, 5);
    ctx.fillRect(px + pw - 26 - legOffset, py + ph - 5, 18, 5);

    // 身体
    ctx.fillStyle = bodyColor;
    ctx.fillRect(px + 12, py + 20, pw - 24, ph - 50);

    // 胸肌线条
    ctx.fillStyle = '#3ab8b0';
    ctx.fillRect(px + 20, py + 25, 8, 25);
    ctx.fillRect(px + pw - 28, py + 25, 8, 25);

    // 头
    ctx.fillStyle = '#ffdaa0';
    ctx.beginPath();
    ctx.arc(px + pw / 2, py + 10, 15, 0, Math.PI * 2);
    ctx.fill();

    // 眼睛
    ctx.fillStyle = '#000';
    const eyeX = player.facing > 0 ? px + pw / 2 + 6 : px + pw / 2 - 6;
    ctx.beginPath();
    ctx.arc(eyeX, py + 7, 2.5, 0, Math.PI * 2);
    ctx.fill();

    // 表情（愤怒）
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    const mouthX = player.facing > 0 ? px + pw / 2 + 3 : px + pw / 2 - 3;
    ctx.arc(mouthX, py + 15, 4, 0, Math.PI);
    ctx.stroke();

    // 头发
    ctx.fillStyle = '#222';
    ctx.beginPath();
    ctx.arc(px + pw / 2, py + 2, 16, Math.PI, Math.PI * 2);
    ctx.fill();

    // 手臂（后手）
    ctx.fillStyle = '#ffdaa0';
    ctx.fillRect(px + 2, py + 28, 10, 30);

    // 手臂（前手 - 攻击动画）
    if (player.attacking) {
        const weapon = WEAPONS[player.currentWeapon];
        const armExtend = player.attackTimer > 5 ? weapon.range * (1 - player.attackTimer / 10) : weapon.range * (player.attackTimer / 5);

        ctx.fillStyle = '#ffdaa0';
        const armX = player.facing > 0 ? px + pw - 12 : px + 2;
        ctx.fillRect(armX, py + 28, 10, 25);

        // 拳头
        ctx.fillStyle = '#ffdaa0';
        const fistX = player.facing > 0 ? armX + armExtend : armX - armExtend;
        ctx.beginPath();
        ctx.arc(fistX + 5, py + 30, 8, 0, Math.PI * 2);
        ctx.fill();

        // 武器绘制
        if (player.currentWeapon !== 'fist') {
            ctx.strokeStyle = player.currentWeapon === 'gun' ? '#555' : '#8B4513';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.moveTo(fistX + 5, py + 28);
            ctx.lineTo(fistX + 5 + player.facing * 20, py + 20);
            ctx.stroke();
            ctx.lineWidth = 1;
        }
    } else {
        ctx.fillStyle = '#ffdaa0';
        const armX = player.facing > 0 ? px + pw - 12 : px + 2;
        ctx.fillRect(armX, py + 28, 10, 28);

        // 拳头
        ctx.fillStyle = '#ffdaa0';
        ctx.beginPath();
        ctx.arc(armX + 5, py + 58, 7, 0, Math.PI * 2);
        ctx.fill();
    }

    ctx.globalAlpha = 1;
}

function drawEnemy() {
    const ex = enemy.x;
    const ey = enemy.y;
    const ew = enemy.width;
    const eh = enemy.height;

    if (enemy.hurt && Math.floor(enemy.hurtTimer / 3) % 2 === 0) {
        ctx.globalAlpha = 0.5;
    }

    // 阴影
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.ellipse(ex + ew / 2, groundY, ew / 2, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    if (enemyImage) {
        // 使用上传的图片作为敌人脸部
        // 身体
        ctx.fillStyle = '#ff6b6b';
        ctx.fillRect(ex + 10, ey + 30, ew - 20, eh - 60);
        ctx.fillRect(ex + 8, ey + eh - 30, 14, 30);
        ctx.fillRect(ex + ew - 22, ey + eh - 30, 14, 30);

        // 鞋子
        ctx.fillStyle = '#333';
        ctx.fillRect(ex + 8, ey + eh - 5, 18, 5);
        ctx.fillRect(ex + ew - 26, ey + eh - 5, 18, 5);

        // 脸（上传的图片）
        ctx.save();
        ctx.beginPath();
        ctx.arc(ex + ew / 2, ey + 15, 16, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(enemyImage, ex + ew / 2 - 16, ey - 1, 32, 32);
        ctx.restore();

        // 脸红框
        ctx.strokeStyle = '#ff4444';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(ex + ew / 2, ey + 15, 16, 0, Math.PI * 2);
        ctx.stroke();

        // 手臂
        ctx.fillStyle = '#ff9999';
        ctx.fillRect(ex + 2, ey + 35, 10, 25);
        ctx.fillRect(ex + ew - 12, ey + 35, 10, 25);

        // 名字
        ctx.fillStyle = '#ff6b6b';
        ctx.font = '12px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(enemy.name, ex + ew / 2, ey - 15);
        ctx.textAlign = 'start';

        // 血条（小）
        const hbw = 40;
        const hbx = ex + ew / 2 - hbw / 2;
        ctx.fillStyle = '#333';
        ctx.fillRect(hbx, ey - 8, hbw, 4);
        ctx.fillStyle = '#ff4444';
        ctx.fillRect(hbx, ey - 8, hbw * (enemy.health / enemy.maxHealth), 4);
    } else {
        // 默认敌人外观
        ctx.fillStyle = '#ff6b6b';
        ctx.fillRect(ex + 10, ey + 30, ew - 20, eh - 60);
        ctx.fillRect(ex + 8, ey + eh - 30, 14, 30);
        ctx.fillRect(ex + ew - 22, ey + eh - 30, 14, 30);

        ctx.fillStyle = '#333';
        ctx.fillRect(ex + 8, ey + eh - 5, 18, 5);
        ctx.fillRect(ex + ew - 26, ey + eh - 5, 18, 5);

        // 默认头部
        ctx.fillStyle = '#ffccaa';
        ctx.beginPath();
        ctx.arc(ex + ew / 2, ey + 15, 15, 0, Math.PI * 2);
        ctx.fill();

        // 愤怒的脸
        ctx.fillStyle = '#000';
        ctx.beginPath();
        ctx.arc(ex + ew / 2 - 5, ey + 10, 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(ex + ew / 2 + 5, ey + 10, 2, 0, Math.PI * 2);
        ctx.fill();

        // 嘴
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(ex + ew / 2, ey + 20, 4, 0, Math.PI);
        ctx.stroke();

        // 头发
        ctx.fillStyle = '#333';
        ctx.beginPath();
        ctx.arc(ex + ew / 2, ey + 2, 15, Math.PI, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ff9999';
        ctx.fillRect(ex + 2, ey + 35, 10, 25);
        ctx.fillRect(ex + ew - 12, ey + 35, 10, 25);

        // 名字
        ctx.fillStyle = '#ff6b6b';
        ctx.font = '12px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(enemy.name, ex + ew / 2, ey - 15);
        ctx.textAlign = 'start';
    }

    ctx.globalAlpha = 1;
}

function drawBullets() {
    for (const b of bullets) {
        ctx.fillStyle = '#ffd700';
        ctx.shadowColor = '#ffd700';
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(b.x, b.y, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;

        // 弹道尾迹
        ctx.fillStyle = `rgba(255,215,0,${b.life * 0.5})`;
        ctx.beginPath();
        ctx.arc(b.x - b.vx * 0.5, b.y, 2, 0, Math.PI * 2);
        ctx.fill();
    }
}

function drawHitEffects() {
    for (const he of hitEffects) {
        const alpha = he.life;
        const size = (1 - he.life) * 60 + 20;

        if (he.weapon === 'gun') {
            ctx.fillStyle = `rgba(255,215,0,${alpha * 0.6})`;
            ctx.beginPath();
            // 爆炸星形
            const cx = he.x, cy = he.y;
            for (let i = 0; i < 8; i++) {
                const angle = (Math.PI * 2 / 8) * i;
                const r = i % 2 === 0 ? size : size * 0.4;
                if (i === 0) ctx.moveTo(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r);
                else ctx.lineTo(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r);
            }
            ctx.closePath();
            ctx.fill();
        } else {
            ctx.strokeStyle = `rgba(255,200,0,${alpha})`;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(he.x, he.y, size, -0.5, 1.5);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(he.x, he.y, size * 0.7, 1.5, -0.5);
            ctx.stroke();
        }
    }
}

function drawParticles() {
    for (const p of particles) {
        ctx.fillStyle = p.color.replace(')', `,${p.life})`).replace('rgb', 'rgba');
        if (p.color.startsWith('#')) {
            const hex = p.color;
            const r = parseInt(hex.slice(1, 3), 16);
            const g = parseInt(hex.slice(3, 5), 16);
            const b = parseInt(hex.slice(5, 7), 16);
            ctx.fillStyle = `rgba(${r},${g},${b},${p.life})`;
        }
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
}

function drawFloatingTexts() {
    for (const ft of floatingTexts) {
        const alpha = ft.life;
        ctx.fillStyle = ft.color.replace(')', `,${alpha})`);
        if (ft.color.startsWith('#')) {
            ctx.fillStyle = ft.color;
            ctx.globalAlpha = alpha;
        }
        ctx.font = 'bold 18px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(ft.text, ft.x, ft.y);
        ctx.textAlign = 'start';
        ctx.globalAlpha = 1;
    }
}

// ============ 游戏循环 ============
function gameLoop() {
    update();
    render();
    requestAnimationFrame(gameLoop);
}

// ============ 更新HUD ============
function updateHUD() {
    document.getElementById('player-health-bar').style.width = `${(player.health / player.maxHealth) * 100}%`;
    document.getElementById('enemy-health-bar').style.width = `${(enemy.health / enemy.maxHealth) * 100}%`;
    document.getElementById('combo-count').textContent = combo;
    document.getElementById('score-value').textContent = score;

    // Combo颜色
    const comboEl = document.getElementById('combo-display');
    if (combo >= 10) {
        comboEl.style.color = '#ff4444';
    } else if (combo >= 5) {
        comboEl.style.color = '#ff8800';
    } else {
        comboEl.style.color = '#ffd700';
    }
}

// ============ 屏幕管理 ============
function showScreen(screenId) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    document.getElementById(screenId).classList.add('active');
}

function showWinScreen() {
    document.getElementById('win-screen').style.display = 'flex';
    document.getElementById('final-score').textContent = score;
    document.getElementById('final-combo').textContent = maxCombo;

    const messages = [
        '爽！解气了吧？😤',
        '打得漂亮！下次再遇到讨厌的人就这样想象！',
        'KO！出气成功！心情好多了吧？',
        '太解气了！这就是惹你的下场！',
    ];
    document.getElementById('win-message').textContent = messages[Math.floor(Math.random() * messages.length)];
}

function hideAllOverlays() {
    document.getElementById('pause-menu').style.display = 'none';
    document.getElementById('win-screen').style.display = 'none';
}

// ============ 事件处理 ============
function setupEvents() {
    // 键盘
    window.addEventListener('keydown', e => {
        keys[e.code] = true;
        keys[e.key] = true;
        keyJustPressed[e.code] = true;
        keyJustPressed[e.key] = true;

        if (e.code === 'Escape' || e.code === 'KeyP') {
            if (gameState === STATE.PLAYING) {
                gameState = STATE.PAUSED;
                document.getElementById('pause-menu').style.display = 'flex';
            } else if (gameState === STATE.PAUSED) {
                gameState = STATE.PLAYING;
                document.getElementById('pause-menu').style.display = 'none';
            }
        }
        e.preventDefault();
    });

    window.addEventListener('keyup', e => {
        keys[e.code] = false;
        keys[e.key] = false;
    });

    // 上传区域
    const uploadArea = document.getElementById('upload-area');
    const photoInput = document.getElementById('photo-input');
    const previewContainer = document.getElementById('preview-container');
    const previewCanvas = document.getElementById('preview-canvas');
    const startBtn = document.getElementById('start-btn');

    uploadArea.addEventListener('click', () => photoInput.click());

    uploadArea.addEventListener('dragover', e => {
        e.preventDefault();
        uploadArea.classList.add('dragover');
    });

    uploadArea.addEventListener('dragleave', () => {
        uploadArea.classList.remove('dragover');
    });

    uploadArea.addEventListener('drop', e => {
        e.preventDefault();
        uploadArea.classList.remove('dragover');
        const file = e.dataTransfer.files[0];
        if (file) handleFile(file);
    });

    photoInput.addEventListener('change', e => {
        const file = e.target.files[0];
        if (file) handleFile(file);
    });

    function handleFile(file) {
        if (!file.type.startsWith('image/')) return;
        const reader = new FileReader();
        reader.onload = e => {
            const img = new Image();
            img.onload = () => {
                const pctx = previewCanvas.getContext('2d');
                const size = 150;
                previewCanvas.width = size;
                previewCanvas.height = size;
                pctx.clearRect(0, 0, size, size);
                // 裁剪为正方形
                const minDim = Math.min(img.width, img.height);
                const sx = (img.width - minDim) / 2;
                const sy = (img.height - minDim) / 2;
                pctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);
                previewContainer.style.display = 'block';
                startBtn.disabled = false;
                uploadArea.querySelector('p').textContent = '点击重新上传照片';
            };
            img.src = e.target.result;
        };
        reader.readAsDataURL(file);
    }

    // 开始按钮
    startBtn.addEventListener('click', startGame);

    // 武器按钮
    document.querySelectorAll('.weapon-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            selectWeapon(btn.dataset.weapon);
        });
    });

    // 暂停/继续
    document.getElementById('resume-btn').addEventListener('click', () => {
        gameState = STATE.PLAYING;
        document.getElementById('pause-menu').style.display = 'none';
    });

    document.getElementById('restart-btn').addEventListener('click', () => {
        document.getElementById('pause-menu').style.display = 'none';
        resetGame();
        gameState = STATE.PLAYING;
    });

    document.getElementById('quit-btn').addEventListener('click', () => {
        document.getElementById('pause-menu').style.display = 'none';
        gameState = STATE.MENU;
        showScreen('start-screen');
    });

    // 胜利界面
    document.getElementById('play-again-btn').addEventListener('click', () => {
        document.getElementById('win-screen').style.display = 'none';
        resetGame();
        gameState = STATE.PLAYING;
    });

    document.getElementById('back-home-btn').addEventListener('click', () => {
        document.getElementById('win-screen').style.display = 'none';
        gameState = STATE.MENU;
        showScreen('start-screen');
    });

    // 移动端攻击按钮
    document.getElementById('mobile-attack-btn').addEventListener('pointerdown', e => {
        e.preventDefault();
        playerAttack();
    });

    // 移动端方向键
    document.querySelectorAll('.dpad-btn').forEach(btn => {
        btn.addEventListener('pointerdown', e => {
            e.preventDefault();
            const dir = btn.dataset.dir;
            if (dir === 'left') { keys['ArrowLeft'] = true; player.facing = -1; player.x -= 4; }
            if (dir === 'right') { keys['ArrowRight'] = true; player.facing = 1; player.x += 4; }
            if (dir === 'up') { keys['ArrowUp'] = true; if (player.y + player.height >= groundY) player.vy = -10; }
        });
        btn.addEventListener('pointerup', e => {
            e.preventDefault();
            const dir = btn.dataset.dir;
            if (dir === 'left') keys['ArrowLeft'] = false;
            if (dir === 'right') keys['ArrowRight'] = false;
            if (dir === 'up') keys['ArrowUp'] = false;
        });
        btn.addEventListener('pointerleave', e => {
            const dir = btn.dataset.dir;
            if (dir === 'left') keys['ArrowLeft'] = false;
            if (dir === 'right') keys['ArrowRight'] = false;
            if (dir === 'up') keys['ArrowUp'] = false;
        });
    });

    // 窗口大小调整
    window.addEventListener('resize', resizeCanvas);
}

function startGame() {
    hideAllOverlays();
    showScreen('game-screen');
    resizeCanvas();
    resetGame();
    gameState = STATE.PLAYING;

    // 读取上传的图片
    const previewCanvas = document.getElementById('preview-canvas');
    if (previewCanvas.width > 0) {
        const img = new Image();
        img.src = previewCanvas.toDataURL();
        img.onload = () => {
            enemyImage = img;
        };
    }

    // 读取敌人名字
    const nameInput = document.getElementById('enemy-name');
    if (nameInput.value.trim()) {
        enemy.name = nameInput.value.trim();
    }
    document.getElementById('enemy-name-label').textContent = enemy.name;

    updateHUD();
}

function resetGame() {
    player.health = player.maxHealth;
    player.x = 150;
    player.y = 0;
    player.vy = 0;
    player.attacking = false;
    player.attackTimer = 0;
    player.attackCooldown = 0;
    player.hurt = false;
    player.hurtTimer = 0;
    player.gunCooldown = 0;
    player.facing = 1;

    enemy.health = enemy.maxHealth;
    enemy.x = canvas.width - 200;
    enemy.y = 0;
    enemy.vy = 0;
    enemy.attacking = false;
    enemy.attackTimer = 0;
    enemy.attackCooldown = 0;
    enemy.hurt = false;
    enemy.hurtTimer = 0;
    enemy.facing = -1;

    score = 0;
    combo = 0;
    maxCombo = 0;
    comboTimer = 0;
    particles = [];
    hitEffects = [];
    floatingTexts = [];
    bullets = [];
    screenShake = 0;

    updateHUD();
}

function resizeCanvas() {
    const gameScreen = document.getElementById('game-screen');
    canvas.width = gameScreen.clientWidth;
    canvas.height = gameScreen.clientHeight - 1;
    groundY = canvas.height - 50;
}

// ============ 初始化 ============
function init() {
    setupEvents();
    resizeCanvas();
    gameLoop();
}

init();
