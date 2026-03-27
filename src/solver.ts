
import { GameState, Move, SolutionStep } from './types';

export function isSolved(state: GameState): boolean {
  for (const tube of state.tubes) {
    if (tube.balls.length === 0) continue;
    if (tube.balls.length !== state.capacity) return false;
    const firstColor = tube.balls[0];
    if (!tube.balls.every(b => b === firstColor)) return false;
  }
  return true;
}

function canMove(state: GameState, from: number, to: number): boolean {
  const fromTube = state.tubes[from];
  const toTube = state.tubes[to];

  if (fromTube.balls.length === 0) return false;
  if (toTube.balls.length === state.capacity) return false;

  // Otimização: Não mover de um tubo que já está resolvido
  if (fromTube.balls.length === state.capacity && fromTube.balls.every(b => b === fromTube.balls[0])) {
    return false;
  }

  const ballToMove = fromTube.balls[fromTube.balls.length - 1];

  if (toTube.balls.length === 0) {
    // Otimização: Não mover a única cor de um tubo para um tubo vazio (não ajuda em nada)
    if (fromTube.balls.every(b => b === ballToMove)) return false;
    return true;
  }

  const targetTopBall = toTube.balls[toTube.balls.length - 1];
  return ballToMove === targetTopBall;
}

function applyMove(state: GameState, move: Move): GameState {
  const newTubes = state.tubes.map(t => ({ balls: [...t.balls] }));
  const count = move.count || 1;
  for (let i = 0; i < count; i++) {
    const ball = newTubes[move.from].balls.pop()!;
    newTubes[move.to].balls.push(ball);
  }
  return { ...state, tubes: newTubes };
}

function serializeState(state: GameState): string {
  // Otimização Crítica: Ordenar os tubos para tratar estados idênticos como um só.
  // Isso reduz drasticamente o espaço de busca (ex: a ordem dos tubos vazios não importa).
  return [...state.tubes]
    .map(t => t.balls.join(','))
    .sort()
    .join('|');
}

export function solve(initialState: GameState): SolutionStep[] | null {
  const queue: { state: GameState; path: Move[] }[] = [{ state: initialState, path: [] }];
  const visited = new Set<string>();
  visited.add(serializeState(initialState));

  let iterations = 0;
  const MAX_ITERATIONS = 200000; // Aumentado significativamente

  while (queue.length > 0 && iterations < MAX_ITERATIONS) {
    iterations++;
    const { state, path } = queue.shift()!;

    if (isSolved(state)) {
      // Reconstruct steps and group identical consecutive moves
      let currentState = initialState;
      const groupedPath: Move[] = [];
      
      for (const move of path) {
        const lastGrouped = groupedPath[groupedPath.length - 1];
        if (lastGrouped && lastGrouped.from === move.from && lastGrouped.to === move.to && lastGrouped.color === move.color) {
          lastGrouped.count = (lastGrouped.count || 1) + 1;
        } else {
          groupedPath.push({ ...move, count: 1 });
        }
      }

      const steps: SolutionStep[] = [];
      for (const move of groupedPath) {
        const nextState = applyMove(currentState, move);
        const count = move.count || 1;
        const ballText = count > 1 ? `${count} bolas ${getColorName(move.color)}s` : `a bola ${getColorName(move.color)}`;
        steps.push({
          move,
          state: nextState,
          description: `Mova ${ballText} do tubo ${move.from + 1} para o tubo ${move.to + 1}.`
        });
        currentState = nextState;
      }
      return steps;
    }

    for (let i = 0; i < state.tubes.length; i++) {
      for (let j = 0; j < state.tubes.length; j++) {
        if (i === j) continue;

        if (canMove(state, i, j)) {
          const move: Move = { from: i, to: j, color: state.tubes[i].balls[state.tubes[i].balls.length - 1] };
          const nextState = applyMove(state, move);
          const serialized = serializeState(nextState);

          if (!visited.has(serialized)) {
            visited.add(serialized);
            queue.push({ state: nextState, path: [...path, move] });
          }
        }
      }
    }
  }

  return null;
}

function getColorName(color: string): string {
  const hex = color.toLowerCase();
  const names: Record<string, string> = {
    '#ff0000': 'Vermelha',
    '#00ff00': 'Verde',
    '#0000ff': 'Azul',
    '#ffff00': 'Amarela',
    '#ff00ff': 'Rosa',
    '#00ffff': 'Ciano',
    '#ffa500': 'Laranja',
    '#800080': 'Roxa',
    '#795548': 'Marrom',
    '#808080': 'Cinza',
    '#ffffff': 'Branca',
    '#000000': 'Preta',
    '#ff8c69': 'Salmão',
    '#ffc0cb': 'Rosa Claro',
    '#ff1493': 'Rosa Choque',
    '#db7093': 'Rosa Médio',
    '#4b0082': 'Roxa Escura',
    '#9370db': 'Roxa Média',
    '#006400': 'Verde Escura',
    '#90ee90': 'Verde Clara',
    '#00ced1': 'Ciano Escuro',
    '#e0ffff': 'Ciano Claro',
  };

  if (names[hex]) return names[hex];

  // Advanced heuristic for unknown colors
  if (hex.startsWith('#')) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);

    // Check for grayscale
    const diff = Math.max(r, g, b) - Math.min(r, g, b);
    if (diff < 20) {
      if (r > 220) return 'Branca';
      if (r < 40) return 'Preta';
      return 'Cinza';
    }

    // Dominant color check
    if (r > g && r > b) {
      if (g > 100 && b < 100) return 'Laranja';
      if (b > 100 && g < 100) return 'Rosa';
      if (g < 100 && b < 100) return 'Vermelha';
      if (g > 100 && b > 100) return 'Salmão';
    }
    if (g > r && g > b) {
      if (r > 150) return 'Amarela';
      return 'Verde';
    }
    if (b > r && b > g) {
      if (r > 100) return 'Roxa';
      if (g > 150) return 'Ciano';
      return 'Azul';
    }
    
    // Brown fallback
    if (r > 80 && g > 40 && b < 80) return 'Marrom';
  }

  return 'colorida';
}
