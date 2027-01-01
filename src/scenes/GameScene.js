import Phaser from 'phaser';
window.Phaser = Phaser;

import { COLORS, NEON_COLORS } from '@shared/config/gameConfig.js';
import { Utils } from '@shared/utils/Utils.js';
import { SoundManager } from '@shared/utils/SoundManager.js';

const COLORS_ARRAY = [NEON_COLORS.NEON_PINK, NEON_COLORS.NEON_BLUE, NEON_COLORS.NEON_GREEN, NEON_COLORS.NEON_YELLOW];

export class GameScene extends Phaser.Scene {
    constructor() { super({ key: 'GameScene' }); }

    init() {
        this.ball = null;
        this.ballColor = 0;
        this.obstacles = null;
        this.score = 0;
        this.gameOver = false;
        this.jumpCooldown = 0;
        this.paused = false;
    }

    create() {
        this.soundManager = new SoundManager(this);
        this.add.rectangle(0, 0, this.cameras.main.width, this.cameras.main.height, COLORS.BACKGROUND).setOrigin(0);

        // UI
        this.scoreText = this.add.text(20, 20, 'Score: 0', {
            fontSize: '24px', fill: NEON_COLORS.NEON_YELLOW, fontFamily: 'Arial Black, sans-serif'
        });
        this.colorText = this.add.text(this.cameras.main.width - 20, 20, 'Color: ?', {
            fontSize: '20px', fill: '#ffffff', fontFamily: 'Arial, sans-serif'
        }).setOrigin(1, 0);

        // Ball - start higher with grace period
        this.ball = this.add.circle(this.cameras.main.centerX, this.cameras.main.height / 2 - 60, 14, COLORS_ARRAY[0]);
        this.physics.add.existing(this.ball);
        this.ball.body.setCollideWorldBounds(true);
        this.ball.body.setGravityY(350);  // Reduced from 600
        this.ball.body.allowRotation = false;
        this.ballColor = 0;
        this.ball.setFillStyle(COLORS_ARRAY[this.ballColor]);
        this.updateColorText();

        this.obstacles = this.add.group();
        this.graceTimer = 120;  // ~2 seconds grace at start (120 frames at 60fps)

        // Ready text
        this.readyText = this.add.text(this.cameras.main.centerX, this.cameras.main.centerY - 80, 'GET READY', {
            fontSize: '48px', fill: NEON_COLORS.NEON_GREEN, fontFamily: 'Arial Black, sans-serif'
        }).setOrigin(0.5);
        this.tweens.add({
            targets: this.readyText,
            alpha: { from: 1, to: 0 },
            duration: 2000,
            ease: 'Power2',
            delay: 500
        });

        // Input
        this.input.keyboard.on('keydown-SPACE', this.jump, this);
        this.input.keyboard.on('keydown-UP', this.jump, this);
        this.input.on('pointerdown', this.jump, this);

        // Pause menu (ESC)
        this.input.keyboard.on('keydown-ESC', this.togglePause, this);

        this.time.addEvent({ delay: 900, loop: true, callback: this.spawnObstacle, callbackScope: this });
        this.time.addEvent({ delay: 16, loop: true, callback: this.updateGame, callbackScope: this });
    }

    jump() {
        if (this.gameOver || this.jumpCooldown > 0) return;
        this.jumpCooldown = 8;
        this.ball.body.setVelocityY(-420);  // Increased from -320
        this.soundManager.playJumpSound();
    }

    spawnObstacle() {
        if (this.gameOver) return;
        const type = Phaser.Math.Between(0, 2);
        const color = COLORS_ARRAY[Phaser.Math.Between(0, COLORS_ARRAY.length - 1)];
        let obstacle;

        if (type === 0) {
            // Horizontal line barrier with a gap
            obstacle = this.add.graphics();
            obstacle.lineStyle(6, color);
            const gapX = Phaser.Math.Between(100, this.cameras.main.width - 200);
            obstacle.lineBetween(0, 0, gapX, 0);
            obstacle.lineBetween(gapX + 80, 0, this.cameras.main.width, 0);
            obstacle.x = 0;
            obstacle.y = -50;
            obstacle.gapX = gapX;
            obstacle.gapWidth = 80;
        } else if (type === 1) {
            // Rotating line
            obstacle = this.add.line(0, 0, -100, 0, 100, 0, color);
            obstacle.setLineWidth(6);
            obstacle.x = this.cameras.main.centerX;
            obstacle.y = Phaser.Math.Between(100, this.cameras.main.height - 100);
            obstacle.rotationSpeed = Phaser.Math.Between(0.5, 2) * (Phaser.Math.Between(0, 1) ? 1 : -1);
        } else {
            // Color switcher - changes ball color when passed
            obstacle = this.add.circle(this.cameras.main.centerX, -50, 60, 0x000000);
            obstacle.setStrokeStyle(6, color);
            obstacle.switchColor = color;
        }

        this.physics.add.existing(obstacle);
        obstacle.body.setAllowGravity(false);
        obstacle.body.setVelocityY(60);
        obstacle.type = type;
        obstacle.color = color;
        this.obstacles.add(obstacle);
    }

    updateGame() {
        if (this.gameOver || this.paused) return;
        if (this.jumpCooldown > 0) this.jumpCooldown--;
        const inGrace = this.graceTimer > 0;
        if (inGrace) this.graceTimer--;

        // Ball wraps color? No. Update ball text based on velocity direction visual

        // Obstacles
        this.obstacles.getChildren().forEach(ob => {
            ob.y += ob.body.velocity.y * 0.016;
            if (ob.type === 1) ob.rotation += ob.rotationSpeed * 0.016;
            if (ob.y > this.cameras.main.height + 100) {
                ob.destroy();
                this.score += 10;
                this.scoreText.setText(`Score: ${this.score}`);
                this.soundManager.playScoreSound();
            }
        });

        // Collision: ball vs obstacle (skip during grace)
        if (!inGrace) {
            this.obstacles.getChildren().forEach(ob => {
                if (ob.type === 0) {
                    // Line barrier - check if ball crosses at gap
                    const ballX = this.ball.x;
                    const ballY = this.ball.y;
                    const lineY = ob.y;
                    const gapX = ob.gapX;
                    const gapW = ob.gapWidth;
                    const atLine = Math.abs(ballY - lineY) < 16;
                    if (atLine) {
                        const inGap = ballX > gapX && ballX < gapX + gapW;
                        // Ball color must match line color if crossing outside gap
                        if (!inGap && COLORS_ARRAY[this.ballColor] !== ob.color) {
                            this.die();
                        }
                        // Passing through gap scores
                        if (inGap && this.ball.body.velocity.y > 0) {
                            ob.destroy();
                            this.score += 5;
                            this.scoreText.setText(`Score: ${this.score}`);
                            this.createParticles(this.ball.x, this.ball.y, COLORS_ARRAY[this.ballColor]);
                        }
                    }
                } else if (ob.type === 1) {
                    // Rotating line - distance check
                    const d = Phaser.Math.Distance.Between(this.ball.x, this.ball.y, ob.x, ob.y);
                    if (d < 120) {
                        // Approximate: if ball touches line area and color mismatch
                        const angle = Math.atan2(this.ball.y - ob.y, this.ball.x - ob.x);
                        const lineAngle = ob.rotation;
                        const diff = Math.abs(((angle - lineAngle + Math.PI) % (2 * Math.PI)) - Math.PI);
                        if (diff < 0.3 || diff > Math.PI - 0.3) {
                            if (COLORS_ARRAY[this.ballColor] !== ob.color) {
                                this.die();
                            }
                        }
                    }
                } else if (ob.type === 2) {
                    // Color switcher circle
                    const d = Phaser.Math.Distance.Between(this.ball.x, this.ball.y, ob.x, ob.y);
                    if (d < 74 && this.ball.body.velocity.y > 0) {
                        ob.destroy();
                        this.ballColor = COLORS_ARRAY.indexOf(ob.switchColor);
                        this.ball.setFillStyle(ob.switchColor);
                        this.updateColorText();
                        this.soundManager.playCollectSound();
                        this.createParticles(ob.x, ob.y, ob.switchColor);
                        this.cameras.main.shake(80, 0.01);
                    }
                }
            });
        }

        // Ball bottom - only die after grace period
        if (this.graceTimer <= 0 && this.ball.y > this.cameras.main.height + 20) this.die();
    }

    updateColorText() {
        const names = ['PINK', 'BLUE', 'GREEN', 'YELLOW'];
        this.colorText.setText(`Color: ${names[this.ballColor]}`);
        this.colorText.setFill(COLORS_ARRAY[this.ballColor]);
    }

    togglePause() {
        if (this.gameOver) return;
        this.paused = !this.paused;

        if (this.paused) {
            this.pauseText = this.add.text(
                this.cameras.main.centerX,
                this.cameras.main.centerY,
                'PAUSED\nPress ESC to resume',
                { fontSize: '28px', fill: NEON_COLORS.NEON_YELLOW, fontFamily: 'Arial Black, sans-serif', align: 'center', stroke: '#000000', strokeThickness: 3 }
            ).setOrigin(0.5).setDepth(101);
            this.pauseOverlay = this.add.rectangle(0, 0, this.cameras.main.width, this.cameras.main.height, 0x000000, 0.5).setOrigin(0).setDepth(100);
        } else {
            if (this.pauseText) this.pauseText.destroy();
            if (this.pauseOverlay) this.pauseOverlay.destroy();
        }
    }

    createParticles(x, y, color) {
        const particles = this.add.particles(x, y, {
            lifespan: 400,
            quantity: 12,
            color: color,
            alpha: { start: 1, end: 0 },
            scale: { start: 0.4, end: 0 },
            speed: { min: 40, max: 150 },
            angle: { min: 0, max: 360 },
            blendMode: 'ADD'
        });
        this.time.addEvent({ delay: 400, callback: () => particles.destroy() });
    }

    die() {
        this.gameOver = true;
        this.cameras.main.shake(300, 0.03);
        this.createParticles(this.ball.x, this.ball.y, COLORS_ARRAY[this.ballColor]);
        const highScore = this.registry.get('highScore') || 0;
        if (this.score > highScore) this.registry.set('highScore', this.score);
        this.soundManager.playGameOverSound();
        this.time.addEvent({
            delay: 500,
            callback: () => {
                this.scene.start('GameOverScene', { score: this.score });
            }
        });
    }
}
