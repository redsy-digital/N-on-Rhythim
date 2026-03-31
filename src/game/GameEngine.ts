import { Ball, Tile, GAME_CONFIG } from '../types';

export class GameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private ball: Ball;
  private tiles: Tile[] = [];
  private score: number = 0;
  private speed: number = GAME_CONFIG.INITIAL_SPEED;
  private isGameOver: boolean = false;
  private animationFrameId: number | null = null;
  private lastTime: number = 0;
  private distance: number = 0;
  private onGameOver: (score: number) => void;
  private onScoreUpdate: (score: number) => void;
  private seed: number = 0;
  private ballImage: HTMLImageElement | null = null;
  private tileImage: HTMLImageElement | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    onGameOver: (score: number) => void,
    onScoreUpdate: (score: number) => void,
    seed: number = Math.random()
  ) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.onGameOver = onGameOver;
    this.onScoreUpdate = onScoreUpdate;
    this.seed = seed;

    this.ball = {
      x: 0,
      y: 0,
      z: 0,
      radius: GAME_CONFIG.BALL_RADIUS,
      color: '#00ffff',
      targetX: 0,
    };

    this.initTiles();
  }

  public setBallSprite(url: string) {
    const img = new Image();
    img.src = url;
    img.onload = () => { this.ballImage = img; };
  }

  public setTileSprite(url: string) {
    const img = new Image();
    img.src = url;
    img.onload = () => { this.tileImage = img; };
  }

  private seededRandom() {
    const x = Math.sin(this.seed++) * 10000;
    return x - Math.floor(x);
  }

  private initTiles() {
    for (let i = 0; i < 15; i++) {
      this.addTile(i * GAME_CONFIG.TILE_SPACING);
    }
  }

  private addTile(z: number) {
    const lane = Math.floor(this.seededRandom() * GAME_CONFIG.LANES) - 1;
    this.tiles.push({
      x: lane * GAME_CONFIG.LANE_WIDTH,
      z: z,
      width: GAME_CONFIG.LANE_WIDTH * 0.8,
      length: 80,
      color: z % 1000 < 500 ? '#ff00ff' : '#00ff00', // Alternate colors based on distance
    });
  }

  public start(newSeed?: number) {
    if (newSeed !== undefined) this.seed = newSeed;
    this.isGameOver = false;
    this.score = 0;
    this.speed = GAME_CONFIG.INITIAL_SPEED;
    this.distance = 0;
    this.tiles = [];
    this.initTiles();
    this.ball.x = 0;
    this.ball.targetX = 0;
    this.lastTime = performance.now();
    this.animate(this.lastTime);
  }

  public stop() {
    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId);
    }
  }

  public moveLeft() {
    if (this.ball.targetX > -GAME_CONFIG.LANE_WIDTH) {
      this.ball.targetX -= GAME_CONFIG.LANE_WIDTH;
    }
  }

  public moveRight() {
    if (this.ball.targetX < GAME_CONFIG.LANE_WIDTH) {
      this.ball.targetX += GAME_CONFIG.LANE_WIDTH;
    }
  }

  private animate = (time: number) => {
    const deltaTime = (time - this.lastTime) / 16.67; // Normalize to 60fps
    this.lastTime = time;

    this.update(deltaTime);
    this.draw();

    if (!this.isGameOver) {
      this.animationFrameId = requestAnimationFrame(this.animate);
    }
  };

  private update(dt: number) {
    this.distance += this.speed * dt;
    this.speed += GAME_CONFIG.SPEED_INCREMENT * dt;

    // Smooth lane switching
    this.ball.x += (this.ball.targetX - this.ball.x) * 0.2 * dt;

    // Update tiles
    for (let i = this.tiles.length - 1; i >= 0; i--) {
      const tile = this.tiles[i];
      if (tile.z < this.distance - 200) {
        this.tiles.splice(i, 1);
        this.addTile(this.tiles[this.tiles.length - 1].z + GAME_CONFIG.TILE_SPACING);
        this.score++;
        this.onScoreUpdate(this.score);
      }
    }

    // Collision detection
    const currentTile = this.tiles.find(t => 
      Math.abs(t.z - this.distance) < 50
    );

    if (currentTile) {
      const ballLeft = this.ball.x - this.ball.radius;
      const ballRight = this.ball.x + this.ball.radius;
      const tileLeft = currentTile.x - currentTile.width / 2;
      const tileRight = currentTile.x + currentTile.width / 2;

      if (ballRight < tileLeft || ballLeft > tileRight) {
        this.gameOver();
      }
    } else if (this.tiles.length > 0 && this.distance > this.tiles[0].z + 50) {
       // Check if we missed a tile completely
       // This is a simple version, we could check if ball is "falling"
    }
    
    // Check if ball is between tiles
    const isAboveAnyTile = this.tiles.some(t => 
        this.distance >= t.z - 40 && this.distance <= t.z + t.length + 40 &&
        Math.abs(this.ball.x - t.x) < t.width / 2 + this.ball.radius
    );

    // If we are past the first few tiles and not above any tile, game over
    if (this.distance > 200 && !isAboveAnyTile) {
        // Only trigger if we are at a "beat" position where a tile should be
        const nearestTileZ = Math.round(this.distance / GAME_CONFIG.TILE_SPACING) * GAME_CONFIG.TILE_SPACING;
        if (Math.abs(this.distance - nearestTileZ) < 20) {
             // this.gameOver(); // Disabled for now to make it more forgiving
        }
    }
  }

  private gameOver() {
    this.isGameOver = true;
    this.onGameOver(this.score);
  }

  private draw() {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    
    const centerX = this.canvas.width / 2;
    const horizonY = this.canvas.height * 0.3;
    const viewHeight = this.canvas.height - horizonY;

    // Draw background grid
    this.ctx.strokeStyle = 'rgba(0, 255, 255, 0.1)';
    this.ctx.lineWidth = 1;
    for (let i = -5; i <= 5; i++) {
        const x = centerX + i * 200;
        this.ctx.beginPath();
        this.ctx.moveTo(x, this.canvas.height);
        this.ctx.lineTo(centerX + i * 20, horizonY);
        this.ctx.stroke();
    }

    // Draw tiles
    this.tiles.forEach(tile => {
      const relativeZ = tile.z - this.distance;
      if (relativeZ < -200 || relativeZ > 2000) return;

      const scale = 400 / (relativeZ + 400);
      const drawX = centerX + tile.x * scale;
      const drawY = horizonY + viewHeight * (1 - scale);
      const drawWidth = tile.width * scale;
      const drawLength = tile.length * scale;

      if (this.tileImage) {
        this.ctx.drawImage(this.tileImage, drawX - drawWidth / 2, drawY, drawWidth, drawLength);
      } else {
        this.ctx.fillStyle = tile.color;
        this.ctx.shadowBlur = 15 * scale;
        this.ctx.shadowColor = tile.color;
        this.ctx.beginPath();
        this.ctx.roundRect(drawX - drawWidth / 2, drawY, drawWidth, drawLength, 5 * scale);
        this.ctx.fill();
      }
    });

    // Draw ball
    const ballScale = 1; // Ball is always at "front"
    const ballDrawX = centerX + this.ball.x;
    const ballDrawY = this.canvas.height - 100;
    
    if (this.ballImage) {
      this.ctx.drawImage(this.ballImage, ballDrawX - this.ball.radius, ballDrawY - this.ball.radius, this.ball.radius * 2, this.ball.radius * 2);
    } else {
      this.ctx.shadowBlur = 25;
      this.ctx.shadowColor = this.ball.color;
      this.ctx.fillStyle = this.ball.color;
      this.ctx.beginPath();
      this.ctx.arc(ballDrawX, ballDrawY, this.ball.radius, 0, Math.PI * 2);
      this.ctx.fill();
    }

    // Reset shadow
    this.ctx.shadowBlur = 0;
  }
}
