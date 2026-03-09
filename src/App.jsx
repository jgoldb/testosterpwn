import { useState, useEffect, useRef, useCallback } from "react";

const CANVAS_W = 800;
const CANVAS_H = 500;
const RENDER_W = 1920;
const RENDER_H = 1080;
const SCALE_X = RENDER_W / CANVAS_W;
const SCALE_Y = RENDER_H / CANVAS_H;
const GROUND_Y = CANVAS_H - 60;
const GRAVITY = 0.45;
const JUMP_FORCE = -14.5;
const PLAYER_SPEED = 5.2;
const PUNCH_DURATION = 15;
const PUNCH_RANGE = 50;
const PUNCH_COOLDOWN = 37;
const PUNCH_T_COST = 0.6;
const DASH_SPEED = 20;
const DASH_DURATION = 14;
const DASH_COOLDOWN = 70;
const T_DECAY_RATE = 0.024;
const IDLE_PENALTY = 0.015;
const SPAWN_INTERVAL_BASE = 95;
const POWERUP_INTERVAL = 200;
const TRANSFORM_DURATION = 360;

const ENEMY_TYPES = {
    soyboy: { w: 30, h: 40, hp: 1, speed: 2.1, color: "#b8e986", damage: 8, score: 10, atkInterval: 130 },
    influencer: { w: 28, h: 38, hp: 1, speed: 2.9, color: "#e040fb", damage: 10, score: 15, atkInterval: 90 },
    karen: { w: 35, h: 45, hp: 3, speed: 1.6, color: "#ff69b4", damage: 14, score: 20, atkInterval: 110, canBlock: true },
    taxman: { w: 32, h: 50, hp: 4, speed: 1.2, color: "#4a4a4a", damage: 18, score: 30, atkInterval: 130 },
    therapist: { w: 34, h: 46, hp: 5, speed: 0.8, color: "#80cbc4", damage: 6, score: 40, atkInterval: 80, tDrainAura: 0.06 },
};

const POWERUP_TYPES = {
    steak: { w: 24, h: 20, color: "#c62828", tBoost: 14, label: "🥩" },
    dumbbell: { w: 28, h: 16, color: "#757575", tBoost: 10, label: "🏋" },
    protein: { w: 20, h: 28, color: "#e65100", tBoost: 18, label: "💪" },
    coldShower: { w: 22, h: 26, color: "#0288d1", tBoost: 12, label: "🧊" },
};

const DEBUFF_TYPES = {
    soyMilk: { w: 20, h: 26, color: "#fff9c4", tDrain: 14, label: "🥛" },
    comfortZone: { w: 55, h: 55, color: "rgba(255,182,193,0.35)", tDrain: 0.2, isZone: true, label: "🛋" },
};

function lerp(a, b, t) { return a + (b - a) * t; }
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function rand(min, max) { return Math.random() * (max - min) + min; }
function randInt(min, max) { return Math.floor(rand(min, max + 1)); }
function easeInOut(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
function easeOutBack(t) { const c = 1.70158; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); }

// ─── DRAW PLAYER ───
function drawPlayer(ctx, player, testosterone, transformOverride) {
    const rawT = transformOverride !== undefined ? transformOverride : testosterone;
    const t = rawT / 100;
    const baseH = lerp(30, 52, t);
    const headR = lerp(11, 15, t);
    const bodyW = lerp(12, 26, t);
    const bodyH = lerp(16, 28, t);
    const legLen = lerp(10, 18, t);
    const armLen = lerp(8, 16, t);
    const px = player.x;
    const py = player.y;

    ctx.save();
    const dir = player.facingRight ? 1 : -1;
    ctx.translate(px, py);
    ctx.scale(dir, 1);

    // Shadow
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.beginPath();
    ctx.ellipse(0, legLen + bodyH * 0.3 + 2, bodyW * 0.6, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Alpha aura at high T
    if (t > 0.7) {
        const a = (t - 0.7) / 0.3 * 0.35;
        const g = ctx.createRadialGradient(0, -bodyH * 0.2, 4, 0, -bodyH * 0.2, baseH * 1.8);
        g.addColorStop(0, `rgba(255,120,0,${a})`);
        g.addColorStop(1, "rgba(255,80,0,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, -bodyH * 0.2, baseH * 1.8, 0, Math.PI * 2);
        ctx.fill();
    }

    // Pink aura at low T
    if (t < 0.2) {
        const a = (0.2 - t) / 0.2 * 0.3;
        const g = ctx.createRadialGradient(0, -bodyH * 0.2, 4, 0, -bodyH * 0.2, baseH * 1.5);
        g.addColorStop(0, `rgba(233,30,99,${a})`);
        g.addColorStop(1, "rgba(233,30,99,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, -bodyH * 0.2, baseH * 1.5, 0, Math.PI * 2);
        ctx.fill();
    }

    const skinColor = t > 0.15
        ? `rgb(${Math.floor(lerp(255, 210, t))},${Math.floor(lerp(218, 170, t))},${Math.floor(lerp(205, 140, t))})`
        : `rgb(255,${Math.floor(lerp(200, 218, t / 0.15))},${Math.floor(lerp(195, 205, t / 0.15))})`;
    const shirtColor = t > 0.5 ? `hsl(0,${Math.floor(t * 80)}%,${Math.floor(lerp(50, 32, t))}%)`
        : t > 0.15 ? `hsl(210,${Math.floor(lerp(40, 60, t))}%,${Math.floor(lerp(65, 50, t))}%)`
            : `hsl(330,${Math.floor(lerp(70, 40, t / 0.15))}%,${Math.floor(lerp(72, 65, t / 0.15))}%)`;

    const walk = player.vx !== 0 ? Math.sin(Date.now() * 0.013) * 8 : 0;

    // Legs
    ctx.strokeStyle = t > 0.15 ? "#2a2a5a" : "#6a4a7a";
    ctx.lineWidth = lerp(3, 7, t);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-bodyW * 0.22, bodyH * 0.3);
    ctx.lineTo(-bodyW * 0.22 + walk, bodyH * 0.3 + legLen);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(bodyW * 0.22, bodyH * 0.3);
    ctx.lineTo(bodyW * 0.22 - walk, bodyH * 0.3 + legLen);
    ctx.stroke();

    // Body
    ctx.fillStyle = shirtColor;
    ctx.beginPath();
    ctx.roundRect(-bodyW / 2, -bodyH * 0.45, bodyW, bodyH, 5);
    ctx.fill();

    // Chest definition at high T / bust at very low T
    if (t > 0.55) {
        ctx.strokeStyle = `rgba(0,0,0,${(t - 0.55) / 0.45 * 0.12})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(-bodyW * 0.15, -bodyH * 0.05, bodyW * 0.18, 0.2, Math.PI - 0.2); ctx.stroke();
        ctx.beginPath(); ctx.arc(bodyW * 0.15, -bodyH * 0.05, bodyW * 0.18, 0.2, Math.PI - 0.2); ctx.stroke();
    }
    if (t < 0.12) {
        const bustSize = (0.12 - t) / 0.12;
        ctx.fillStyle = `rgba(255,180,200,${bustSize * 0.4})`;
        ctx.beginPath();
        ctx.ellipse(-bodyW * 0.18, -bodyH * 0.1, bodyW * 0.16 * (1 + bustSize * 0.6), bodyW * 0.12 * (1 + bustSize * 0.8), 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(bodyW * 0.18, -bodyH * 0.1, bodyW * 0.16 * (1 + bustSize * 0.6), bodyW * 0.12 * (1 + bustSize * 0.8), 0, 0, Math.PI * 2);
        ctx.fill();
    }

    // Arms
    const armY = -bodyH * 0.2;
    ctx.strokeStyle = skinColor;
    ctx.lineWidth = lerp(3, 8, t);
    ctx.lineCap = "round";
    if (player.punching > 0 && !player.onGround) {
        // ─── AIR PUNCH: downward strike ───
        const fistY = bodyH * 0.3 + armLen + 10;
        ctx.beginPath(); ctx.moveTo(0, armY);
        ctx.lineTo(0, fistY);
        ctx.stroke();
        ctx.fillStyle = skinColor;
        ctx.beginPath(); ctx.arc(0, fistY + 3, lerp(3.5, 7, t), 0, Math.PI * 2); ctx.fill();
        if (player.punching > PUNCH_DURATION - 5) {
            ctx.strokeStyle = "rgba(255,200,0,0.8)";
            ctx.lineWidth = 2;
            for (let i = 0; i < 5; i++) {
                const a = (i / 5) * Math.PI * 2 + Date.now() * 0.015;
                ctx.beginPath();
                ctx.moveTo(Math.cos(a) * 8, fistY + 3 + Math.sin(a) * 8);
                ctx.lineTo(Math.cos(a) * 18, fistY + 3 + Math.sin(a) * 18);
                ctx.stroke();
            }
        }
        // Other arms relaxed
        ctx.strokeStyle = skinColor;
        ctx.lineWidth = lerp(3, 8, t);
        ctx.beginPath(); ctx.moveTo(-bodyW * 0.4, armY);
        ctx.lineTo(-bodyW * 0.5, armY + armLen * 0.5);
        ctx.stroke();
        ctx.beginPath(); ctx.moveTo(bodyW * 0.4, armY);
        ctx.lineTo(bodyW * 0.5, armY + armLen * 0.5);
        ctx.stroke();
    } else if (player.punching > 0) {
        // ─── GROUND PUNCH: forward strike ───
        ctx.beginPath(); ctx.moveTo(bodyW * 0.5, armY);
        ctx.lineTo(bodyW * 0.5 + armLen + 14, armY - 4);
        ctx.stroke();
        ctx.fillStyle = skinColor;
        ctx.beginPath(); ctx.arc(bodyW * 0.5 + armLen + 17, armY - 4, lerp(3.5, 7, t), 0, Math.PI * 2); ctx.fill();
        if (player.punching > PUNCH_DURATION - 5) {
            ctx.strokeStyle = "rgba(255,200,0,0.8)";
            ctx.lineWidth = 2;
            for (let i = 0; i < 5; i++) {
                const a = (i / 5) * Math.PI * 2 + Date.now() * 0.015;
                ctx.beginPath();
                ctx.moveTo(bodyW * 0.5 + armLen + 17 + Math.cos(a) * 8, armY - 4 + Math.sin(a) * 8);
                ctx.lineTo(bodyW * 0.5 + armLen + 17 + Math.cos(a) * 18, armY - 4 + Math.sin(a) * 18);
                ctx.stroke();
            }
        }
        ctx.strokeStyle = skinColor;
        ctx.lineWidth = lerp(3, 8, t);
        ctx.beginPath(); ctx.moveTo(-bodyW * 0.5, armY);
        ctx.lineTo(-bodyW * 0.5 - armLen * 0.4, armY + armLen * 0.6);
        ctx.stroke();
    } else {
        const sw = player.vx !== 0 ? Math.sin(Date.now() * 0.013) * 5 : 0;
        ctx.beginPath(); ctx.moveTo(bodyW * 0.5, armY);
        ctx.lineTo(bodyW * 0.5 + armLen * 0.35, armY + armLen * 0.7 + sw);
        ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-bodyW * 0.5, armY);
        ctx.lineTo(-bodyW * 0.5 - armLen * 0.35, armY + armLen * 0.7 - sw);
        ctx.stroke();
    }

    // Head
    ctx.fillStyle = skinColor;
    ctx.beginPath();
    ctx.arc(0, -bodyH * 0.45 - headR * 0.7, headR, 0, Math.PI * 2);
    ctx.fill();

    const headCY = -bodyH * 0.45 - headR * 0.7;

    // Hair
    if (t > 0.35) {
        ctx.fillStyle = "#3e2723";
        ctx.beginPath();
        ctx.arc(0, headCY - headR * 0.25, headR * 0.9, Math.PI, Math.PI * 2);
        ctx.fill();
    } else if (t > 0.15) {
        ctx.fillStyle = "#5d4037";
        ctx.beginPath();
        ctx.arc(0, headCY - headR * 0.15, headR * 1.05, Math.PI * 0.85, Math.PI * 2.15);
        ctx.fill();
    } else {
        // Long flowing hair
        const hairLen = lerp(0.5, 1.4, (0.15 - t) / 0.15);
        ctx.fillStyle = t > 0.05 ? "#6d4c41" : "#c9915e";
        ctx.beginPath();
        ctx.arc(0, headCY - headR * 0.1, headR * 1.15, Math.PI * 0.7, Math.PI * 2.3);
        ctx.fill();
        const sway = Math.sin(Date.now() * 0.003) * 3;
        ctx.beginPath();
        ctx.moveTo(-headR * 0.9, headCY + headR * 0.2);
        ctx.quadraticCurveTo(-headR * 1.4 + sway, headCY + headR * 2 * hairLen, -headR * 0.7 + sway, headCY + headR * 3 * hairLen);
        ctx.lineTo(-headR * 0.3, headCY + headR * 0.5);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(headR * 0.9, headCY + headR * 0.2);
        ctx.quadraticCurveTo(headR * 1.4 - sway, headCY + headR * 2 * hairLen, headR * 0.7 - sway, headCY + headR * 3 * hairLen);
        ctx.lineTo(headR * 0.3, headCY + headR * 0.5);
        ctx.fill();
    }

    // Beard at high T
    if (t > 0.65) {
        ctx.fillStyle = "#4e342e";
        const beardSize = (t - 0.65) / 0.35;
        ctx.beginPath();
        ctx.ellipse(0, headCY + headR * 0.55, headR * 0.45 * beardSize, headR * 0.45 * beardSize, 0, 0, Math.PI);
        ctx.fill();
    }

    // Eyes
    const eyeY = headCY - headR * 0.05;
    const eyeSpacing = headR * 0.32;
    const eyeW = lerp(2.8, 3.2, t);
    const eyeH = lerp(3.5, 3, t);
    ctx.fillStyle = "white";
    ctx.beginPath(); ctx.ellipse(-eyeSpacing, eyeY, eyeW, eyeH, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(eyeSpacing, eyeY, eyeW, eyeH, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = t > 0.15 ? "#222" : "#4a2060";
    ctx.beginPath(); ctx.arc(-eyeSpacing + 0.8, eyeY, 1.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(eyeSpacing + 0.8, eyeY, 1.5, 0, Math.PI * 2); ctx.fill();

    // Eyelashes at low T
    if (t < 0.15) {
        ctx.strokeStyle = "#333";
        ctx.lineWidth = 1;
        for (let side = -1; side <= 1; side += 2) {
            const ex = side * eyeSpacing;
            for (let i = -1; i <= 1; i++) {
                ctx.beginPath();
                ctx.moveTo(ex + i * 2, eyeY - eyeH);
                ctx.lineTo(ex + i * 3, eyeY - eyeH - 3);
                ctx.stroke();
            }
        }
    }

    // Eyebrows
    if (t > 0.25) {
        ctx.strokeStyle = "#3e2723";
        ctx.lineWidth = lerp(1, 3.5, t);
        ctx.beginPath(); ctx.moveTo(-eyeSpacing - 4, eyeY - 6 - t * 2);
        ctx.lineTo(-eyeSpacing + 4, eyeY - 5); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(eyeSpacing - 4, eyeY - 5);
        ctx.lineTo(eyeSpacing + 4, eyeY - 6 - t * 2); ctx.stroke();
    } else {
        ctx.strokeStyle = t > 0.15 ? "#5d4037" : "#8d6e63";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-eyeSpacing - 3, eyeY - 5);
        ctx.quadraticCurveTo(-eyeSpacing, eyeY - 8, -eyeSpacing + 3, eyeY - 5);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(eyeSpacing - 3, eyeY - 5);
        ctx.quadraticCurveTo(eyeSpacing, eyeY - 8, eyeSpacing + 3, eyeY - 5);
        ctx.stroke();
    }

    // Lips at very low T
    if (t < 0.1) {
        ctx.fillStyle = `rgba(220,60,100,${(0.1 - t) / 0.1 * 0.7})`;
        ctx.beginPath();
        ctx.ellipse(0, eyeY + headR * 0.5, 3.5, 2, 0, 0, Math.PI * 2);
        ctx.fill();
    }

    // Mouth
    if (player.punching > 0) {
        ctx.fillStyle = "#333";
        ctx.beginPath(); ctx.arc(0, eyeY + headR * 0.45, 3.5, 0, Math.PI * 2); ctx.fill();
    } else if (t > 0.5) {
        ctx.strokeStyle = "#5d4037"; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(0, eyeY + headR * 0.4, 3, 0.1, Math.PI - 0.1); ctx.stroke();
    } else {
        ctx.strokeStyle = t > 0.15 ? "#888" : "#c06080";
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(-3, eyeY + headR * 0.45); ctx.lineTo(3, eyeY + headR * 0.45); ctx.stroke();
    }

    // Dash ghost
    if (player.dashing > 0) {
        ctx.globalAlpha = 0.25;
        ctx.fillStyle = "#ff6600";
        ctx.beginPath(); ctx.ellipse(0, 0, baseH * 0.9, baseH * 0.5, 0, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
    }

    ctx.restore();
}

// ─── DRAW ENEMY ───
function drawEnemy(ctx, enemy) {
    const def = ENEMY_TYPES[enemy.type];
    const { x, y, w, h, flash } = enemy;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = flash > 0 ? "white" : def.color;
    ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 5); ctx.fill();

    ctx.fillStyle = "white";
    ctx.beginPath(); ctx.arc(-5, -h / 4, 3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(5, -h / 4, 3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#222";
    ctx.beginPath(); ctx.arc(-5, -h / 4, 1.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(5, -h / 4, 1.5, 0, Math.PI * 2); ctx.fill();

    if (enemy.type === "karen") {
        ctx.fillStyle = "#ffeb3b";
        ctx.beginPath(); ctx.moveTo(0, -h / 2 - 12); ctx.lineTo(-10, -h / 2); ctx.lineTo(10, -h / 2); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = "#c62828"; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(-5, -h / 4 + 10); ctx.lineTo(0, -h / 4 + 7); ctx.lineTo(5, -h / 4 + 10); ctx.stroke();
        if (enemy.blocking) {
            ctx.strokeStyle = "#fff"; ctx.lineWidth = 3;
            ctx.beginPath(); ctx.arc(0, 0, w * 0.8, 0, Math.PI * 2); ctx.stroke();
            ctx.fillStyle = "rgba(255,255,255,0.15)";
            ctx.beginPath(); ctx.arc(0, 0, w * 0.8, 0, Math.PI * 2); ctx.fill();
        }
    } else if (enemy.type === "taxman") {
        ctx.fillStyle = "#222";
        ctx.fillRect(-8, -h / 2 - 16, 16, 16); ctx.fillRect(-11, -h / 2, 22, 4);
        ctx.fillStyle = "#4caf50"; ctx.font = "bold 12px monospace"; ctx.textAlign = "center"; ctx.fillText("$", 0, 5);
    } else if (enemy.type === "influencer") {
        ctx.fillStyle = "#222"; ctx.fillRect(w / 2 - 2, -h / 4 - 8, 8, 14);
        ctx.fillStyle = "#4fc3f7"; ctx.fillRect(w / 2, -h / 4 - 6, 5, 10);
        ctx.fillStyle = "#fff176"; ctx.font = "8px sans-serif"; ctx.fillText("✨", -w / 2 - 6, -h / 2);
    } else if (enemy.type === "therapist") {
        ctx.fillStyle = "#fff"; ctx.font = "10px sans-serif"; ctx.textAlign = "center"; ctx.fillText("📋", 0, 8);
        ctx.strokeStyle = `rgba(128,203,196,${0.3 + Math.sin(Date.now() * 0.005) * 0.15})`;
        ctx.lineWidth = 2; ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.arc(0, 0, w * 1.5, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
    } else {
        ctx.fillStyle = "#a5d6a7"; ctx.font = "10px sans-serif"; ctx.textAlign = "center"; ctx.fillText("☮", 0, 8);
    }

    if (enemy.hp > 1) {
        for (let i = 0; i < Math.min(enemy.hp, 8); i++) {
            ctx.fillStyle = "#ff1744";
            ctx.beginPath(); ctx.arc(-Math.min(enemy.hp, 8) * 4 + i * 8 + 4, -h / 2 - 6, 3, 0, Math.PI * 2); ctx.fill();
        }
    }
    ctx.restore();
}

// ─── DRAW POWERUP ───
function drawPowerup(ctx, p) {
    const def = { ...POWERUP_TYPES, ...DEBUFF_TYPES }[p.type];
    if (!def) return;
    ctx.save();
    ctx.translate(p.x, p.y + Math.sin(Date.now() * 0.005 + p.x) * 3);
    if (def.isZone) {
        ctx.fillStyle = def.color;
        ctx.beginPath(); ctx.arc(0, 0, def.w, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "rgba(255,105,180,0.4)"; ctx.lineWidth = 2; ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.arc(0, 0, def.w, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
        ctx.font = "16px sans-serif"; ctx.textAlign = "center"; ctx.fillText("🛋️", 0, 6);
    } else {
        const isGood = !!POWERUP_TYPES[p.type];
        ctx.fillStyle = isGood ? "rgba(76,175,80,0.35)" : "rgba(255,235,59,0.35)";
        ctx.beginPath(); ctx.arc(0, 0, 18, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = def.color;
        ctx.beginPath(); ctx.roundRect(-def.w / 2, -def.h / 2, def.w, def.h, 4); ctx.fill();
        ctx.font = "15px sans-serif"; ctx.textAlign = "center"; ctx.fillText(def.label, 0, 5);
    }
    ctx.restore();
}

function drawProjectile(ctx, proj) {
    ctx.save(); ctx.translate(proj.x, proj.y);
    ctx.fillStyle = proj.fromPlayer ? "#ff6600" : "#aa00ff";
    ctx.beginPath(); ctx.arc(0, 0, proj.r || 5, 0, Math.PI * 2); ctx.fill();
    if (!proj.fromPlayer) {
        ctx.fillStyle = "white"; ctx.font = "10px sans-serif"; ctx.textAlign = "center";
        ctx.fillText(proj.emoji || "💢", 0, 4);
    }
    ctx.restore();
}

// ─── DRAW BACKGROUND ───
function drawBackground(ctx, scrollX, wave) {
    const skyGrad = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
    skyGrad.addColorStop(0, "#0d0221"); skyGrad.addColorStop(0.5, "#1a0533"); skyGrad.addColorStop(1, "#2d1b69");
    ctx.fillStyle = skyGrad; ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    ctx.fillStyle = "rgba(255,255,255,0.5)";
    for (let i = 0; i < 50; i++) {
        const sx = ((i * 137.5 + scrollX * 0.05) % (CANVAS_W + 40)) - 20;
        const sy = (i * 97.3) % (CANVAS_H * 0.6);
        ctx.beginPath(); ctx.arc(sx, sy, (Math.sin(Date.now() * 0.003 + i) + 1) * 1, 0, Math.PI * 2); ctx.fill();
    }

    ctx.fillStyle = "#1a0a3e"; ctx.beginPath(); ctx.moveTo(0, GROUND_Y);
    for (let x = 0; x <= CANVAS_W; x += 40) ctx.lineTo(x, GROUND_Y - 80 - Math.sin((x + scrollX * 0.1) * 0.008) * 60 - Math.sin((x + scrollX * 0.1) * 0.02) * 25);
    ctx.lineTo(CANVAS_W, GROUND_Y); ctx.fill();

    ctx.fillStyle = "#120830";
    for (let i = 0; i < 15; i++) {
        const bx = ((i * 67 - scrollX * 0.2) % (CANVAS_W + 100)) - 50;
        const bh = 30 + (i * 37 % 80), bw = 20 + (i * 23 % 30);
        ctx.fillRect(bx, GROUND_Y - bh, bw, bh);
        ctx.fillStyle = `rgba(255,200,50,${0.1 + Math.sin(i + Date.now() * 0.001) * 0.1})`;
        for (let wy = GROUND_Y - bh + 5; wy < GROUND_Y - 5; wy += 10)
            for (let wx = bx + 4; wx < bx + bw - 4; wx += 8) ctx.fillRect(wx, wy, 3, 4);
        ctx.fillStyle = "#120830";
    }

    const gGrad = ctx.createLinearGradient(0, GROUND_Y, 0, CANVAS_H);
    gGrad.addColorStop(0, "#2d1b69"); gGrad.addColorStop(1, "#1a0a3e");
    ctx.fillStyle = gGrad; ctx.fillRect(0, GROUND_Y, CANVAS_W, CANVAS_H - GROUND_Y);
    ctx.strokeStyle = "#7c4dff"; ctx.lineWidth = 2; ctx.shadowColor = "#7c4dff"; ctx.shadowBlur = 10;
    ctx.beginPath(); ctx.moveTo(0, GROUND_Y); ctx.lineTo(CANVAS_W, GROUND_Y); ctx.stroke(); ctx.shadowBlur = 0;
    ctx.strokeStyle = "rgba(124,77,255,0.15)"; ctx.lineWidth = 1;
    for (let x = (-scrollX * 0.5) % 40; x < CANVAS_W; x += 40) { ctx.beginPath(); ctx.moveTo(x, GROUND_Y); ctx.lineTo(x, CANVAS_H); ctx.stroke(); }
    for (let y = GROUND_Y + 15; y < CANVAS_H; y += 15) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(CANVAS_W, y); ctx.stroke(); }

    if (wave > 3) {
        ctx.fillStyle = `rgba(255,0,60,${0.02 + Math.sin(Date.now() * 0.002) * 0.02})`;
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    }
}

// ─── DRAW HUD ───
function drawHUD(ctx, testosterone, score, combo, wave, dashCD, punchCD, gameTime) {
    const t = testosterone / 100;
    ctx.fillStyle = "rgba(0,0,0,0.6)"; ctx.beginPath(); ctx.roundRect(15, 12, 260, 28, 6); ctx.fill();
    const barGrad = ctx.createLinearGradient(18, 0, 18 + 254 * t, 0);
    if (t > 0.5) { barGrad.addColorStop(0, "#ff6d00"); barGrad.addColorStop(1, "#ff1744"); }
    else if (t > 0.2) { barGrad.addColorStop(0, "#ffa726"); barGrad.addColorStop(1, "#ff9100"); }
    else { barGrad.addColorStop(0, "#f48fb1"); barGrad.addColorStop(1, "#ec407a"); }
    ctx.fillStyle = barGrad; ctx.beginPath(); ctx.roundRect(18, 15, Math.max(0, 254 * t), 22, 4); ctx.fill();

    if (t < 0.25) {
        const pulse = (Math.sin(Date.now() * 0.008) + 1) / 2;
        ctx.strokeStyle = `rgba(255,23,68,${pulse * 0.8})`; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.roundRect(15, 12, 260, 28, 6); ctx.stroke();
    }

    ctx.fillStyle = "white"; ctx.font = "bold 14px 'Courier New',monospace"; ctx.textAlign = "left";
    ctx.fillText(`T: ${Math.floor(testosterone)}%`, 24, 32);
    const status = t > 0.8 ? "ALPHA" : t > 0.6 ? "CHAD" : t > 0.4 ? "Average" : t > 0.2 ? "Declining..." : t > 0.05 ? "CRITICAL!" : "💀";
    ctx.textAlign = "right";
    ctx.fillStyle = t > 0.5 ? "#ffeb3b" : t > 0.2 ? "#ff9800" : "#ff1744";
    ctx.fillText(status, 268, 32);

    ctx.fillStyle = "rgba(0,0,0,0.6)"; ctx.beginPath(); ctx.roundRect(CANVAS_W - 160, 12, 148, 28, 6); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.font = "bold 15px 'Courier New',monospace"; ctx.textAlign = "right";
    ctx.fillText(`SCORE: ${score}`, CANVAS_W - 20, 32);

    if (combo > 1) {
        ctx.fillStyle = "#ffeb3b"; ctx.font = `bold ${Math.min(14 + combo * 2, 32)}px 'Courier New',monospace`;
        ctx.textAlign = "center"; ctx.fillText(`${combo}x COMBO!`, CANVAS_W / 2, 35);
    }

    ctx.fillStyle = "rgba(255,255,255,0.5)"; ctx.font = "13px 'Courier New',monospace"; ctx.textAlign = "left";
    ctx.fillText(`WAVE ${wave}`, 18, 56);

    const dashReady = dashCD <= 0;
    ctx.fillStyle = "rgba(0,0,0,0.5)"; ctx.beginPath(); ctx.roundRect(15, 64, 80, 14, 4); ctx.fill();
    ctx.fillStyle = dashReady ? "#4fc3f7" : "#444";
    ctx.beginPath(); ctx.roundRect(17, 66, dashReady ? 76 : 76 * (1 - dashCD / DASH_COOLDOWN), 10, 3); ctx.fill();
    ctx.fillStyle = "white"; ctx.font = "bold 10px 'Courier New',monospace"; ctx.textAlign = "center";
    ctx.fillText(dashReady ? "DASH [SHIFT]" : "COOLDOWN", 55, 74);

    const punchReady = punchCD <= 0;
    ctx.fillStyle = "rgba(0,0,0,0.5)"; ctx.beginPath(); ctx.roundRect(100, 64, 80, 14, 4); ctx.fill();
    ctx.fillStyle = punchReady ? "#ff9800" : "#444";
    ctx.beginPath(); ctx.roundRect(102, 66, punchReady ? 76 : 76 * (1 - punchCD / PUNCH_COOLDOWN), 10, 3); ctx.fill();
    ctx.fillStyle = "white"; ctx.font = "bold 10px 'Courier New',monospace"; ctx.textAlign = "center";
    ctx.fillText(punchReady ? "PUNCH [SPC]" : "RECHARGE", 140, 74);

    const mins = Math.floor(gameTime / 3600), secs = Math.floor((gameTime % 3600) / 60);
    ctx.fillStyle = "rgba(255,255,255,0.4)"; ctx.font = "13px 'Courier New',monospace"; ctx.textAlign = "right";
    ctx.fillText(`${mins}:${secs.toString().padStart(2, "0")}`, CANVAS_W - 18, 56);
}

// ─── TRANSFORMATION CUTSCENE ───
function drawTransformation(ctx, player, frame, scrollX, wave) {
    const progress = clamp(frame / TRANSFORM_DURATION, 0, 1);

    drawBackground(ctx, scrollX, wave);

    // Darkening vignette
    const vigAlpha = easeInOut(clamp(progress * 2, 0, 1)) * 0.75;
    ctx.fillStyle = `rgba(0,0,0,${vigAlpha})`;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Spotlight
    const spotR = lerp(300, 100, easeInOut(clamp(progress * 1.5, 0, 1)));
    const spotGrad = ctx.createRadialGradient(player.x, player.y - 20, 0, player.x, player.y - 20, spotR);
    spotGrad.addColorStop(0, "rgba(0,0,0,0)");
    spotGrad.addColorStop(0.7, "rgba(0,0,0,0)");
    spotGrad.addColorStop(1, `rgba(0,0,0,${vigAlpha * 0.5})`);
    ctx.fillStyle = spotGrad;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Visual T for character morph (slowly goes from ~8 to 0)
    let visualT;
    if (progress < 0.1) visualT = lerp(8, 5, progress / 0.1);
    else if (progress < 0.3) visualT = lerp(5, 3, (progress - 0.1) / 0.2);
    else if (progress < 0.7) visualT = lerp(3, 0, easeInOut((progress - 0.3) / 0.4));
    else visualT = 0;

    // Pink screen pulses
    if (progress > 0.25 && progress < 0.75) {
        const pulseAlpha = Math.sin(((progress - 0.25) / 0.5) * Math.PI * 8) * 0.08;
        ctx.fillStyle = `rgba(233,30,99,${Math.abs(pulseAlpha)})`;
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    }

    // Lightning cracks
    const lightningMoments = [0.30, 0.50, 0.70];
    lightningMoments.forEach(m => {
        if (progress > m - 0.02 && progress < m + 0.02) {
            ctx.strokeStyle = `rgba(233,30,99,${0.4 + Math.random() * 0.4})`;
            ctx.lineWidth = 2;
            const lx = player.x + rand(-60, 60);
            ctx.beginPath(); ctx.moveTo(lx, 0);
            let ly = 0;
            while (ly < player.y - 30) { ly += rand(15, 40); ctx.lineTo(lx + rand(-20, 20), ly); }
            ctx.stroke();
        }
    });

    // Energy rings
    if (progress > 0.3 && progress < 0.8) {
        const ringPhase = ((progress - 0.3) / 0.5) * 6;
        for (let i = 0; i < 3; i++) {
            const rp = (ringPhase + i * 0.7) % 2;
            if (rp < 1) {
                ctx.strokeStyle = `rgba(233,30,99,${(1 - rp) * 0.5})`;
                ctx.lineWidth = 2;
                ctx.beginPath(); ctx.arc(player.x, player.y - 20, rp * 150, 0, Math.PI * 2); ctx.stroke();
            }
        }
    }

    // Particle swirl converging on player
    if (progress > 0.15) {
        const pCount = Math.floor(lerp(5, 35, clamp((progress - 0.15) / 0.5, 0, 1)));
        for (let i = 0; i < pCount; i++) {
            const angle = (i / pCount) * Math.PI * 2 + Date.now() * 0.003;
            const dist = lerp(90, 15, clamp((progress - 0.15) / 0.55, 0, 1)) + Math.sin(Date.now() * 0.01 + i) * 8;
            const px = player.x + Math.cos(angle) * dist;
            const py = (player.y - 20) + Math.sin(angle) * dist * 0.6;
            ctx.fillStyle = i % 3 === 0 ? `rgba(233,30,99,${0.5 + Math.sin(Date.now() * 0.005 + i) * 0.3})`
                : `rgba(255,200,230,${0.3 + Math.sin(Date.now() * 0.007 + i) * 0.2})`;
            ctx.beginPath(); ctx.arc(px, py, rand(1.5, 4), 0, Math.PI * 2); ctx.fill();
        }
    }

    // Big transformation burst
    if (progress > 0.68 && progress < 0.78) {
        const burstP = (progress - 0.68) / 0.1;
        const burstR = easeOutBack(burstP) * 200;
        const burstGrad = ctx.createRadialGradient(player.x, player.y - 20, 0, player.x, player.y - 20, burstR);
        burstGrad.addColorStop(0, `rgba(255,255,255,${(1 - burstP) * 0.8})`);
        burstGrad.addColorStop(0.3, `rgba(233,30,99,${(1 - burstP) * 0.5})`);
        burstGrad.addColorStop(1, "rgba(233,30,99,0)");
        ctx.fillStyle = burstGrad;
        ctx.beginPath(); ctx.arc(player.x, player.y - 20, burstR, 0, Math.PI * 2); ctx.fill();
    }

    // Draw the morphing character with shaking
    const shakeAmt = progress > 0.1 && progress < 0.7 ? Math.sin(Date.now() * 0.05) * lerp(1, 5, clamp((progress - 0.1) / 0.3, 0, 1)) : 0;
    const fakePl = { ...player, x: player.x + shakeAmt, vx: 0, punching: 0, dashing: 0 };
    drawPlayer(ctx, fakePl, 0, visualT);

    // Phase text
    ctx.textAlign = "center";
    const textPhases = [
        { start: 0.05, end: 0.32, text: "TESTOSTERONE DEPLETED", color: "#ff1744", size: 24 },
        { start: 0.30, end: 0.62, text: "The transformation begins...", color: "#f48fb1", size: 20 },
        { start: 0.58, end: 0.82, text: "There's no going back.", color: "#e91e63", size: 22 },
    ];
    textPhases.forEach(({ start, end, text, color, size }) => {
        if (progress > start && progress < end) {
            const fadeIn = clamp((progress - start) / 0.06, 0, 1);
            const fadeOut = clamp((end - progress) / 0.06, 0, 1);
            ctx.globalAlpha = Math.min(fadeIn, fadeOut);
            ctx.fillStyle = color; ctx.font = `bold ${size}px 'Courier New',monospace`;
            ctx.shadowColor = color; ctx.shadowBlur = 20;
            ctx.fillText(text, CANVAS_W / 2, 100);
            ctx.shadowBlur = 0; ctx.globalAlpha = 1;
        }
    });

    // Final title & petals
    if (progress > 0.82) {
        const a = clamp((progress - 0.82) / 0.1, 0, 1);
        ctx.globalAlpha = a;
        ctx.fillStyle = "#fff"; ctx.font = "bold 40px 'Courier New',monospace";
        ctx.shadowColor = "#e91e63"; ctx.shadowBlur = 30;
        ctx.fillText("TESTOSTERPWNED", CANVAS_W / 2, CANVAS_H / 2 - 60);
        ctx.shadowBlur = 0;

        ctx.globalAlpha = a * 0.6;
        for (let i = 0; i < 25; i++) {
            const petalX = ((i * 47 + Date.now() * 0.03) % CANVAS_W);
            const petalY = ((i * 83 + Date.now() * 0.05) % CANVAS_H);
            ctx.save(); ctx.translate(petalX, petalY); ctx.rotate(Date.now() * 0.002 + i);
            ctx.fillStyle = i % 2 === 0 ? "#e91e63" : "#f48fb1";
            ctx.beginPath(); ctx.ellipse(0, 0, 5, 3, 0, 0, Math.PI * 2); ctx.fill();
            ctx.restore();
        }
        ctx.globalAlpha = 1;
    }

    return progress >= 1;
}

// ─── GAME OVER SCREEN ───
function drawGameOver(ctx, score, wave, gameTime) {
    ctx.fillStyle = "rgba(0,0,0,0.9)"; ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    const pulse = (Math.sin(Date.now() * 0.004) + 1) / 2;
    ctx.fillStyle = `rgba(233,30,99,${0.04 + pulse * 0.06})`; ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    for (let i = 0; i < 15; i++) {
        ctx.save();
        ctx.translate(((i * 53 + Date.now() * 0.025) % CANVAS_W), ((i * 79 + Date.now() * 0.04) % CANVAS_H));
        ctx.rotate(Date.now() * 0.001 + i);
        ctx.fillStyle = i % 2 ? "#e91e63" : "#f48fb1"; ctx.globalAlpha = 0.3;
        ctx.beginPath(); ctx.ellipse(0, 0, 5, 3, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
    }

    ctx.globalAlpha = 1;
    ctx.fillStyle = "#ff1744"; ctx.font = "bold 48px 'Courier New',monospace"; ctx.textAlign = "center";
    ctx.shadowColor = "#ff1744"; ctx.shadowBlur = 30;
    ctx.fillText("TESTOSTERPWNED", CANVAS_W / 2, 150); ctx.shadowBlur = 0;

    ctx.fillStyle = "#f48fb1"; ctx.font = "16px 'Courier New',monospace";
    ctx.fillText("Your testosterone has been fully depleted.", CANVAS_W / 2, 195);

    ctx.fillStyle = "#7c4dff"; ctx.font = "bold 22px 'Courier New',monospace";
    ctx.fillText(`FINAL SCORE: ${score}`, CANVAS_W / 2, 260);
    const mins = Math.floor(gameTime / 3600), secs = Math.floor((gameTime % 3600) / 60);
    ctx.fillStyle = "#aaa"; ctx.font = "14px 'Courier New',monospace";
    ctx.fillText(`Survived ${mins}:${secs.toString().padStart(2, "0")} | Reached Wave ${wave}`, CANVAS_W / 2, 295);

    const a2 = (Math.sin(Date.now() * 0.004) + 1) / 2;
    ctx.fillStyle = `rgba(255,255,255,${0.4 + a2 * 0.4})`; ctx.font = "16px 'Courier New',monospace";
    ctx.fillText("[ Press ENTER or Click to Restart ]", CANVAS_W / 2, 370);
}

// ─── TITLE SCREEN ───
function drawTitleScreen(ctx) {
    ctx.fillStyle = "#0d0221"; ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    for (let i = 0; i < 30; i++) {
        ctx.fillStyle = `rgba(124,77,255,${0.2 + Math.sin(Date.now() * 0.003 + i) * 0.15})`;
        ctx.beginPath(); ctx.arc((i * 137.5 + Date.now() * 0.02) % CANVAS_W, (i * 97.3 + Date.now() * 0.01) % CANVAS_H, 2, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = "#ff6d00"; ctx.font = "bold 56px 'Courier New',monospace"; ctx.textAlign = "center";
    ctx.shadowColor = "#ff6d00"; ctx.shadowBlur = 40;
    ctx.fillText("TESTOSTERPWN", CANVAS_W / 2, 120); ctx.shadowBlur = 0;
    ctx.fillStyle = "#ccc"; ctx.font = "15px 'Courier New',monospace";
    ctx.fillText("Keep your testosterone high. Survive. Dominate.", CANVAS_W / 2, 160);

    const lines = [
        "WASD / Arrows — Move & Jump",
        "SPACE — Punch  (has cooldown + costs T!)",
        "SHIFT — Dash  (invincible burst)",
        "",
        "🥩🏋💪🧊  BOOST testosterone",
        "🥛 Soy Milk & 🛋 Comfort Zones DRAIN you",
        "Each wave lasts 15s — new enemies each wave!",
        "Karens BLOCK, Therapists drain your T aura!",
        "Keep moving — standing still costs T!",
    ];
    ctx.fillStyle = "#aaa"; ctx.font = "13px 'Courier New',monospace";
    lines.forEach((l, i) => ctx.fillText(l, CANVAS_W / 2, 205 + i * 20));

    const a = (Math.sin(Date.now() * 0.004) + 1) / 2;
    ctx.fillStyle = `rgba(255,109,0,${0.5 + a * 0.5})`; ctx.font = "bold 20px 'Courier New',monospace";
    ctx.fillText("[ Press ENTER or Click to Start ]", CANVAS_W / 2, 440);
}

// ─── INIT STATE ───
const initState = () => ({
    player: {
        x: 120, y: GROUND_Y - 10, vx: 0, vy: 0,
        onGround: true, facingRight: true,
        punching: 0, punchCooldown: 0, dashing: 0, dashCooldown: 0,
        invincible: 0, hitFlash: 0, idleTimer: 0,
    },
    testosterone: 100,
    score: 0, combo: 0, comboTimer: 0,
    wave: 1, enemies: [], powerups: [], projectiles: [],
    particles: [], floatingTexts: [],
    spawnTimer: 0, powerupTimer: 0, debuffTimer: 0, waveTimer: 0,
    gameTime: 0, scrollX: 0, screenShake: 0,
    transforming: false, transformFrame: 0,
    gameOver: false,
});

export function Testosterpwn() {
    const canvasRef = useRef(null);
    const stateRef = useRef(initState());
    const keysRef = useRef({});
    const [screen, setScreen] = useState("title");
    const screenRef = useRef("title");
    const rafRef = useRef(null);
    const lastTimeRef = useRef(0);
    const accumRef = useRef(0);
    const TICK_MS = 1000 / 60; // fixed 60fps tick rate

    const addParticles = useCallback((s, x, y, color, count, opts = {}) => {
        for (let i = 0; i < count; i++) {
            s.particles.push({
                x, y, vx: rand(-3, 3) + (opts.vx || 0), vy: rand(-4, 1) + (opts.vy || 0),
                life: 1, decay: rand(0.015, 0.04), color, size: rand(1, opts.maxSize || 4),
            });
        }
    }, []);

    const addText = useCallback((s, x, y, text, color, size = 16) => {
        s.floatingTexts.push({ x, y, text, color, life: 1, vy: -1.5, size });
    }, []);

    const spawnEnemy = useCallback((s) => {
        const w = s.wave;
        // Granular enemy pool — new types introduced at specific waves
        let pool;
        if (w <= 1)      pool = ["soyboy"];
        else if (w === 2) pool = ["soyboy", "soyboy", "influencer"];
        else if (w === 3) pool = ["soyboy", "influencer", "influencer"];
        else if (w === 4) pool = ["soyboy", "influencer", "karen"];
        else if (w === 5) pool = ["soyboy", "influencer", "karen", "karen"];
        else if (w === 6) pool = ["influencer", "karen", "karen", "taxman"];
        else if (w === 7) pool = ["influencer", "karen", "taxman", "taxman"];
        else if (w === 8) pool = ["karen", "taxman", "taxman", "therapist"];
        else              pool = ["influencer", "karen", "taxman", "taxman", "therapist", "therapist"];
        const type = pool[randInt(0, pool.length - 1)];
        const def = ENEMY_TYPES[type];
        const right = Math.random() > 0.35;
        // HP and speed scale gently at first, steeper later
        const hpBonus = w <= 2 ? 0 : Math.floor((w - 2) / 3);
        const spdBonus = w <= 1 ? 0 : (w - 1) * 0.06 + rand(0, 0.15);
        s.enemies.push({
            type, x: right ? CANVAS_W + 30 : -30,
            y: GROUND_Y - def.h / 2,
            w: def.w + Math.floor(w / 8) * 2, h: def.h,
            hp: def.hp + hpBonus,
            speed: def.speed + spdBonus,
            flash: 0, attackTimer: randInt(0, 50),
            dir: right ? -1 : 1, blocking: false, blockTimer: 0,
        });
    }, []);

    const startGame = useCallback(() => {
        stateRef.current = initState();
        lastTimeRef.current = 0;
        accumRef.current = 0;
        screenRef.current = "game";
        setScreen("game");
    }, []);

    useEffect(() => {
        const canvas = canvasRef.current;
        const ctx = canvas.getContext("2d");
        const kd = (e) => {
            keysRef.current[e.key.toLowerCase()] = true;
            keysRef.current[e.code] = true;
            if ((e.key === "Enter" || e.key === " ") && screenRef.current === "title") { e.preventDefault(); startGame(); }
            if (e.key === "Enter" && screenRef.current === "gameover") startGame();
            if ([" ", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) e.preventDefault();
        };
        const ku = (e) => { keysRef.current[e.key.toLowerCase()] = false; keysRef.current[e.code] = false; };
        const click = () => { if (screenRef.current === "title") startGame(); if (screenRef.current === "gameover") startGame(); };
        window.addEventListener("keydown", kd);
        window.addEventListener("keyup", ku);
        canvas.addEventListener("click", click);

        const loop = (timestamp) => {
            // ─── FIXED TIMESTEP ───
            if (lastTimeRef.current === 0) lastTimeRef.current = timestamp;
            const delta = Math.min(timestamp - lastTimeRef.current, 100); // cap to avoid spiral after tab switch
            lastTimeRef.current = timestamp;
            accumRef.current += delta;

            const s = stateRef.current;
            const k = keysRef.current;

            // Title & gameover: just draw, no tick needed
            if (screenRef.current === "title") { ctx.save(); ctx.scale(SCALE_X, SCALE_Y); drawTitleScreen(ctx); ctx.restore(); rafRef.current = requestAnimationFrame(loop); return; }
            if (screenRef.current === "gameover") { ctx.save(); ctx.scale(SCALE_X, SCALE_Y); drawGameOver(ctx, s.score, s.wave, s.gameTime); ctx.restore(); rafRef.current = requestAnimationFrame(loop); return; }

            // ─── TRANSFORMATION CUTSCENE (fixed tick) ───
            if (s.transforming) {
                while (accumRef.current >= TICK_MS) {
                    s.transformFrame++;
                    accumRef.current -= TICK_MS;
                }
                ctx.save();
                ctx.scale(SCALE_X, SCALE_Y);
                const done = drawTransformation(ctx, s.player, s.transformFrame, s.scrollX, s.wave);
                ctx.restore();
                if (done && s.transformFrame > TRANSFORM_DURATION + 90) {
                    screenRef.current = "gameover";
                    setScreen("gameover");
                }
                rafRef.current = requestAnimationFrame(loop);
                return;
            }

            // ─── GAME UPDATE (fixed 60fps ticks) ───
            while (accumRef.current >= TICK_MS) {
                accumRef.current -= TICK_MS;
                s.gameTime++;
                const p = s.player;

                let mx = 0;
                if (k["a"] || k["arrowleft"]) mx -= 1;
                if (k["d"] || k["arrowright"]) mx += 1;

                // Idle penalty
                if (mx === 0 && p.onGround && p.dashing <= 0) {
                    p.idleTimer++;
                    if (p.idleTimer > 40) s.testosterone = Math.max(0, s.testosterone - IDLE_PENALTY * (0.3 + s.wave * 0.12));
                } else { p.idleTimer = 0; }

                if (p.dashing > 0) {
                    p.x += (p.facingRight ? 1 : -1) * DASH_SPEED;
                    p.dashing--;
                    p.invincible = Math.max(p.invincible, 2);
                } else {
                    p.vx = mx * PLAYER_SPEED * (s.testosterone / 100 * 0.5 + 0.5);
                    p.x += p.vx;
                }
                if (mx !== 0) p.facingRight = mx > 0;

                if ((k["w"] || k["arrowup"]) && p.onGround) {
                    p.vy = JUMP_FORCE * (0.72 + s.testosterone / 100 * 0.28);
                    p.onGround = false;
                }
                p.vy += GRAVITY;
                p.y += p.vy;
                if (p.y >= GROUND_Y - 10) { p.y = GROUND_Y - 10; p.vy = 0; p.onGround = true; }
                p.x = clamp(p.x, 20, CANVAS_W - 20);

                // Punch with cooldown and T cost
                if (p.punchCooldown > 0) p.punchCooldown--;
                if (k[" "] && p.punching <= 0 && p.punchCooldown <= 0) {
                    p.punching = PUNCH_DURATION;
                    p.punchCooldown = PUNCH_COOLDOWN;
                    s.testosterone = Math.max(0, s.testosterone - PUNCH_T_COST);
                }
                if (p.punching > 0) p.punching--;

                // Dash
                if (p.dashCooldown > 0) p.dashCooldown--;
                if ((k["shift"] || k["ShiftLeft"] || k["ShiftRight"]) && p.dashCooldown <= 0 && p.dashing <= 0) {
                    p.dashing = DASH_DURATION;
                    p.dashCooldown = DASH_COOLDOWN;
                    addParticles(s, p.x, p.y, "#4fc3f7", 8, { vx: p.facingRight ? -3 : 3 });
                }
                if (p.invincible > 0) p.invincible--;
                if (p.hitFlash > 0) p.hitFlash--;

                // T decay — very gentle wave 1, ramps up
                const decayMult = 0.3 + Math.min(s.wave * 0.15, 2.0);
                s.testosterone = Math.max(0, s.testosterone - T_DECAY_RATE * decayMult);

                // Combo
                if (s.comboTimer > 0) { s.comboTimer--; if (s.comboTimer <= 0) s.combo = 0; }

                // Spawning — wave 1 very sparse, ramps up
                s.spawnTimer++;
                const spawnRate = Math.max(25, Math.floor(140 - s.wave * 10));
                if (s.spawnTimer >= spawnRate) {
                    s.spawnTimer = 0;
                    const count = s.wave <= 2 ? 1 : s.wave <= 5 ? 1 + Math.floor((s.wave - 2) / 2) : 2 + Math.floor(s.wave / 5);
                    for (let i = 0; i < count; i++) spawnEnemy(s);
                }

                s.powerupTimer++;
                const powerupRate = s.wave <= 2 ? 150 : Math.max(180, POWERUP_INTERVAL - s.wave * 3);
                if (s.powerupTimer >= powerupRate) {
                    s.powerupTimer = 0;
                    const types = Object.keys(POWERUP_TYPES);
                    const type = types[randInt(0, types.length - 1)];
                    const def = POWERUP_TYPES[type];
                    s.powerups.push({ type, x: rand(60, CANVAS_W - 60), y: GROUND_Y - def.h / 2 - 5, w: def.w, h: def.h });
                }
                s.debuffTimer++;
                const debuffRate = Math.max(160, 350 - s.wave * 15);
                if (s.wave >= 3 && s.debuffTimer >= debuffRate) {
                    s.debuffTimer = 0;
                    const types = Object.keys(DEBUFF_TYPES);
                    const type = types[randInt(0, types.length - 1)];
                    const def = DEBUFF_TYPES[type];
                    s.powerups.push({
                        type, x: rand(80, CANVAS_W - 80),
                        y: def.isZone ? GROUND_Y - 10 : GROUND_Y - def.h / 2 - 5,
                        w: def.w, h: def.h, isDebuff: true, lifetime: def.isZone ? 350 : 500,
                    });
                }

                // Waves — 15 seconds each (900 ticks at 60fps)
                s.waveTimer++;
                if (s.waveTimer >= 900) {
                    s.waveTimer = 0;
                    s.wave++;
                    addParticles(s, CANVAS_W / 2, 60, "#ff6d00", 20, { vy: 2, maxSize: 6 });
                    addText(s, CANVAS_W / 2, 80, `WAVE ${s.wave}`, "#ff6d00", 28);
                }

                // ─── ENEMY UPDATE ───
                s.enemies.forEach((e) => {
                    const def = ENEMY_TYPES[e.type];
                    const dx = p.x - e.x;
                    const dist = Math.abs(dx);

                    // Karen blocking
                    if (def.canBlock) {
                        if (dist < 80 && dist > 35) {
                            e.blockTimer++;
                            e.blocking = e.blockTimer > 20 && e.blockTimer < 60;
                        } else {
                            e.blockTimer = 0;
                            e.blocking = false;
                        }
                    }

                    const targetX = e.type === "therapist" ? p.x + (e.x > p.x ? 70 : -70) : p.x;
                    e.x += Math.sign(targetX - e.x) * e.speed;
                    if (e.flash > 0) e.flash--;

                    // Therapist aura
                    if (def.tDrainAura && Math.hypot(p.x - e.x, p.y - e.y) < 90) {
                        const auraDrain = def.tDrainAura * Math.min(0.5 + s.wave * 0.1, 1.5);
                        s.testosterone = Math.max(0, s.testosterone - auraDrain);
                        if (s.gameTime % 40 === 0) addText(s, p.x, p.y - 50, "Feeling vulnerable...", "#80cbc4", 11);
                    }

                    // Attacks — very slow early, ramps up
                    e.attackTimer++;
                    const atkSpeedUp = Math.min(s.wave * 2.5, 50);
                    const atkInt = Math.max(35, def.atkInterval - atkSpeedUp);
                    if (e.attackTimer >= atkInt && dist < 350) {
                        e.attackTimer = 0;
                        const emoji = e.type === "karen" ? "📢" : e.type === "taxman" ? "💰" : e.type === "influencer" ? "📱" : e.type === "therapist" ? "💭" : "🥬";
                        const spd = 2.5 + Math.min(s.wave * 0.15, 2.0);
                        s.projectiles.push({
                            x: e.x, y: e.y - e.h * 0.3,
                            vx: Math.sign(dx) * spd, vy: rand(-1.5, -0.3),
                            r: 6, damage: def.damage * 0.4 + Math.min(s.wave * 0.25, 4),
                            fromPlayer: false, emoji,
                        });
                        // Burst fire in later waves
                        if ((e.type === "karen" || e.type === "taxman") && s.wave >= 7) {
                            s.projectiles.push({
                                x: e.x, y: e.y - e.h * 0.3,
                                vx: Math.sign(dx) * spd * 0.7, vy: rand(-2.5, -0.5),
                                r: 5, damage: def.damage * 0.4,
                                fromPlayer: false, emoji,
                            });
                        }
                    }

                    // Contact damage
                    if (Math.hypot(p.x - e.x, p.y - e.y) < 32 && p.invincible <= 0 && p.dashing <= 0) {
                        const dmg = def.damage * 0.25 + Math.min(s.wave * 0.25, 3.5);
                        s.testosterone = Math.max(0, s.testosterone - dmg);
                        p.invincible = 30; p.hitFlash = 15; s.screenShake = 8;
                        addParticles(s, p.x, p.y, "#ff1744", 6);
                        addText(s, p.x, p.y - 40, `-${Math.floor(dmg)}T`, "#ff1744", 16);
                    }

                    // Punch hit — ground: forward, air: downward
                    if (p.punching > PUNCH_DURATION - 5 && p.punching <= PUNCH_DURATION) {
                        let punchHit = false;
                        if (p.onGround) {
                            // Ground punch: horizontal in front
                            const punchX = p.x + (p.facingRight ? 1 : -1) * PUNCH_RANGE;
                            punchHit = Math.hypot(punchX - e.x, p.y - e.y) < 42;
                        } else {
                            // Air punch: directly below player
                            const punchY = p.y + 45;
                            punchHit = Math.abs(p.x - e.x) < 30 && Math.abs(punchY - e.y) < 40;
                        }
                        if (punchHit) {
                            if (e.blocking) {
                                s.screenShake = 6;
                                addParticles(s, e.x, e.y, "#ffffff", 4);
                                addText(s, e.x, e.y - 35, "BLOCKED!", "#ffeb3b", 14);
                                s.testosterone = Math.max(0, s.testosterone - 3);
                                addText(s, p.x, p.y - 50, "-3T", "#ff1744", 12);
                            } else {
                                e.hp--;
                                e.flash = 8;
                                e.x += (p.facingRight ? 1 : -1) * 18;
                                s.screenShake = 4;
                                addParticles(s, e.x, e.y, "#ffeb3b", 5);
                                if (e.hp <= 0) {
                                    s.combo++;
                                    s.comboTimer = 90;
                                    const pts = def.score * s.combo;
                                    s.score += pts;
                                    const tGain = Math.min(2.5 + s.combo * 0.6, 10);
                                    s.testosterone = Math.min(100, s.testosterone + tGain);
                                    addParticles(s, e.x, e.y, def.color, 12, { maxSize: 5 });
                                    addText(s, e.x, e.y - 30, `+${pts}`, "#4caf50", 16);
                                    addText(s, e.x, e.y - 50, `+${tGain.toFixed(0)}T`, "#ff6d00", 13);
                                }
                            }
                        }
                    }
                });
                s.enemies = s.enemies.filter((e) => e.hp > 0 && e.x > -100 && e.x < CANVAS_W + 100);

                // Projectiles
                s.projectiles.forEach((pr) => {
                    pr.x += pr.vx; pr.y += pr.vy; pr.vy += 0.04;
                    if (!pr.fromPlayer) {
                        if (Math.hypot(p.x - pr.x, p.y - pr.y) < 18 && p.invincible <= 0 && p.dashing <= 0) {
                            const dmg = pr.damage || 5;
                            s.testosterone = Math.max(0, s.testosterone - dmg);
                            p.invincible = 20; p.hitFlash = 10; pr.dead = true; s.screenShake = 5;
                            addParticles(s, pr.x, pr.y, "#aa00ff", 4);
                            addText(s, p.x, p.y - 40, `-${Math.floor(dmg)}T`, "#ff1744", 14);
                        }
                    }
                });
                s.projectiles = s.projectiles.filter((pr) => !pr.dead && pr.x > -50 && pr.x < CANVAS_W + 50 && pr.y < CANVAS_H + 50);

                // Powerups
                s.powerups.forEach((pw) => {
                    if (pw.lifetime !== undefined) { pw.lifetime--; if (pw.lifetime <= 0) pw.dead = true; }
                    const def = { ...POWERUP_TYPES, ...DEBUFF_TYPES }[pw.type];
                    if (!def) return;
                    if (def.isZone) {
                        if (Math.hypot(p.x - pw.x, p.y - pw.y) < def.w + 15) {
                            s.testosterone = Math.max(0, s.testosterone - def.tDrain);
                            if (s.gameTime % 35 === 0) addText(s, p.x, p.y - 50, "Too comfy...", "#f48fb1", 11);
                        }
                    } else if (Math.hypot(p.x - pw.x, p.y - pw.y) < 24) {
                        if (pw.isDebuff) {
                            s.testosterone = Math.max(0, s.testosterone - def.tDrain);
                            addParticles(s, pw.x, pw.y, "#fff176", 6);
                            addText(s, pw.x, pw.y - 30, `-${def.tDrain}T`, "#ff9800", 14);
                            s.screenShake = 3;
                        } else {
                            s.testosterone = Math.min(100, s.testosterone + def.tBoost);
                            addParticles(s, pw.x, pw.y, "#4caf50", 8, { maxSize: 5 });
                            addText(s, pw.x, pw.y - 30, `+${def.tBoost}T`, "#4caf50", 16);
                            s.score += 5;
                        }
                        pw.dead = true;
                    }
                });
                s.powerups = s.powerups.filter((pw) => !pw.dead);

                // Particles & texts
                s.particles.forEach((pt) => { pt.x += pt.vx; pt.y += pt.vy; pt.vy += 0.05; pt.life -= pt.decay; });
                s.particles = s.particles.filter((pt) => pt.life > 0);
                s.floatingTexts.forEach((ft) => { ft.y += ft.vy; ft.life -= 0.018; });
                s.floatingTexts = s.floatingTexts.filter((ft) => ft.life > 0);

                s.scrollX += 0.5 + s.wave * 0.1;
                if (s.screenShake > 0) s.screenShake *= 0.85;
                if (s.screenShake < 0.5) s.screenShake = 0;

                // ─── TRANSFORMATION TRIGGER ───
                if (s.testosterone <= 0 && !s.transforming && !s.gameOver) {
                    s.transforming = true;
                    s.transformFrame = 0;
                    s.gameOver = true;
                }

            } // ─── END FIXED TICK ───

            // ─── DRAW (once per rAF) ───
            const p = s.player;
            ctx.save();
            ctx.scale(SCALE_X, SCALE_Y);
            if (s.screenShake > 0) ctx.translate(rand(-s.screenShake, s.screenShake), rand(-s.screenShake, s.screenShake));

            drawBackground(ctx, s.scrollX, s.wave);
            s.powerups.filter((pw) => DEBUFF_TYPES[pw.type]?.isZone).forEach((pw) => drawPowerup(ctx, pw));
            s.powerups.filter((pw) => !DEBUFF_TYPES[pw.type]?.isZone).forEach((pw) => drawPowerup(ctx, pw));
            s.enemies.forEach((e) => drawEnemy(ctx, e));
            s.projectiles.forEach((pr) => drawProjectile(ctx, pr));

            if (p.hitFlash > 0 && p.hitFlash % 4 < 2) ctx.globalAlpha = 0.5;
            if (p.invincible > 0 && p.dashing <= 0) ctx.globalAlpha = 0.6 + Math.sin(Date.now() * 0.02) * 0.3;
            drawPlayer(ctx, p, s.testosterone);
            ctx.globalAlpha = 1;

            s.particles.forEach((pt) => {
                ctx.save(); ctx.globalAlpha = pt.life;
                ctx.fillStyle = pt.color;
                ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2); ctx.fill();
                ctx.restore();
            });
            s.floatingTexts.forEach((ft) => {
                ctx.save(); ctx.globalAlpha = ft.life;
                ctx.fillStyle = ft.color; ctx.font = `bold ${ft.size}px 'Courier New',monospace`;
                ctx.textAlign = "center"; ctx.shadowColor = ft.color; ctx.shadowBlur = 6;
                ctx.fillText(ft.text, ft.x, ft.y); ctx.shadowBlur = 0; ctx.restore();
            });

            if (s.testosterone < 20 && s.testosterone > 0) {
                const warnAlpha = (20 - s.testosterone) / 20 * 0.15 * (Math.sin(Date.now() * 0.006) + 1);
                ctx.fillStyle = `rgba(233,30,99,${warnAlpha})`;
                ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
            }

            drawHUD(ctx, s.testosterone, s.score, s.combo, s.wave, p.dashCooldown, p.punchCooldown, s.gameTime);
            ctx.restore();

            rafRef.current = requestAnimationFrame(loop);
        };

        rafRef.current = requestAnimationFrame(loop);
        return () => {
            window.removeEventListener("keydown", kd);
            window.removeEventListener("keyup", ku);
            canvas.removeEventListener("click", click);
            cancelAnimationFrame(rafRef.current);
        };
    }, [startGame, spawnEnemy, addParticles, addText]);

    return (
        <div style={{
            display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
            minHeight: "100vh", background: "#0a0015", fontFamily: "'Courier New',monospace", padding: "10px",
        }}>
            <div style={{
                position: "relative", borderRadius: "8px", overflow: "hidden",
                boxShadow: "0 0 40px rgba(124,77,255,0.3), 0 0 80px rgba(255,109,0,0.15)",
                border: "2px solid rgba(124,77,255,0.4)",
            }}>
                <canvas ref={canvasRef} width={RENDER_W} height={RENDER_H}
                        style={{ display: "block", width: "100%", maxWidth: RENDER_W, height: "auto" }} />
            </div>
            <p style={{ color: "#666", fontSize: "14px", marginTop: "14px", textAlign: "center" }}>
                WASD/Arrows: Move &amp; Jump &nbsp;|&nbsp; SPACE: Punch &nbsp;|&nbsp; SHIFT: Dash
            </p>
        </div>
    );
}

export default function App() {
    return <Testosterpwn />;
}
