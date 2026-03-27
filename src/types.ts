
export type Color = string;

export interface TubeState {
  balls: Color[]; // Bottom to top
}

export interface GameState {
  tubes: TubeState[];
  capacity: number;
  layout?: {
    top: number;
    bottom: number;
  };
}

export interface Move {
  from: number;
  to: number;
  color: Color;
  count?: number; // Number of balls to move at once
}

export interface SolutionStep {
  move: Move;
  state: GameState;
  description: string;
}
