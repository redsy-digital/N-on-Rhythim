export interface GameState {
  score: number;
  isGameOver: boolean;
  isPaused: boolean;
  speed: number;
  distance: number;
}

export interface Tile {
  x: number;
  z: number;
  width: number;
  length: number;
  color: string;
}

export interface Ball {
  x: number;
  y: number;
  z: number;
  radius: number;
  color: string;
  targetX: number;
}

export const GAME_CONFIG = {
  LANES: 3,
  LANE_WIDTH: 100,
  BALL_RADIUS: 20,
  GRAVITY: 0.8,
  JUMP_FORCE: 15,
  INITIAL_SPEED: 5,
  SPEED_INCREMENT: 0.001,
  TILE_SPACING: 150,
};
