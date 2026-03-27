/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from 'react';
import { GoogleGenAI, Modality } from "@google/genai";
import { motion, AnimatePresence } from 'motion/react';
import { 
  Plus, 
  Minus, 
  Play, 
  Pause,
  RotateCcw, 
  Camera, 
  Volume2, 
  Hand,
  ChevronLeft, 
  ChevronRight,
  Trash2,
  Info,
  Loader2
} from 'lucide-react';
import { GameState, TubeState, SolutionStep, Color } from './types';
import { solve } from './solver';

const COLORS: Color[] = [
  '#ff0000', // Vermelho
  '#00ff00', // Verde
  '#0000ff', // Azul
  '#ffff00', // Amarelo
  '#ff00ff', // Rosa/Magenta
  '#00ffff', // Ciano/Azul Claro
  '#ffa500', // Laranja
  '#800080', // Roxo
  '#795548', // Marrom (Tom mais agradável)
  '#808080', // Cinza
  '#ffffff', // Branco
  '#000000', // Preto
  '#ff8c69', // Salmão
  '#ffc0cb', // Rosa Claro
  '#4b0082', // Índigo/Roxo Escuro
  '#006400', // Verde Escuro
];

const TUBE_CAPACITY = 4;

export default function App() {
  const [gameState, setGameState] = useState<GameState>({
    tubes: Array(5).fill(null).map(() => ({ balls: [] })),
    capacity: TUBE_CAPACITY
  });
  const [selectedColor, setSelectedColor] = useState<Color>(COLORS[0]);
  const [solution, setSolution] = useState<SolutionStep[] | null>(null);
  const [currentStep, setCurrentStep] = useState<number>(-1);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisProgress, setAnalysisProgress] = useState(0);
  const [animationSpeed, setAnimationSpeed] = useState<number>(2); // Default to 2x (the "now" speed)
  const [animatingMove, setAnimatingMove] = useState<{ 
    from: number, 
    to: number, 
    color: string, 
    count: number,
    fromRect: { left: number, top: number, width: number, height: number }, 
    toRect: { left: number, top: number, width: number, height: number } 
  } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || '' });

  const addTube = () => {
    setGameState(prev => ({
      ...prev,
      tubes: [...prev.tubes, { balls: [] }]
    }));
  };

  const removeTube = (index: number) => {
    setGameState(prev => ({
      ...prev,
      tubes: prev.tubes.filter((_, i) => i !== index)
    }));
  };

  const toggleBall = (tubeIndex: number, ballIndex: number) => {
    const newTubes = [...gameState.tubes];
    const tube = { ...newTubes[tubeIndex] };
    
    if (ballIndex < tube.balls.length) {
      // Replace or remove
      if (tube.balls[ballIndex] === selectedColor) {
        tube.balls = tube.balls.filter((_, i) => i !== ballIndex);
      } else {
        tube.balls[ballIndex] = selectedColor;
      }
    } else if (ballIndex === tube.balls.length && tube.balls.length < TUBE_CAPACITY) {
      // Add new
      tube.balls.push(selectedColor);
    }
    
    newTubes[tubeIndex] = tube;
    setGameState({ ...gameState, tubes: newTubes });
  };

  const [isSolving, setIsSolving] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Auto-play logic
  useEffect(() => {
    let timeout: NodeJS.Timeout;
    if (isPlaying && solution && currentStep < solution.length && !animatingMove) {
      const move = solution[currentStep].move;
      const count = move.count || 1;
      
      // Calculate timings based on animationSpeed
      const animDuration = 2800 / animationSpeed;
      const delayBetween = 800 / animationSpeed;

      timeout = setTimeout(() => {
        // Get the current state before the move to find the ball position
        const prevState = currentStep === 0 ? gameState : solution[currentStep - 1].state;
        const fromTubeBalls = prevState.tubes[move.from].balls;
        const toTubeBalls = prevState.tubes[move.to].balls;
        
        // Use the topmost ball of the stack for the animation starting point
        const ballIdx = fromTubeBalls.length - 1;
        const targetIdx = toTubeBalls.length;

        const ballEl = document.getElementById(`ball-${move.from}-${ballIdx}`);
        const targetEl = document.getElementById(`ball-${move.to}-${targetIdx}`);
        const containerEl = containerRef.current;

        if (ballEl && targetEl && containerEl) {
          const ballRect = ballEl.getBoundingClientRect();
          const targetRect = targetEl.getBoundingClientRect();
          const containerRect = containerEl.getBoundingClientRect();

          // Start animation
          setAnimatingMove({ 
            from: move.from, 
            to: move.to, 
            color: move.color,
            count: count,
            fromRect: {
              left: ballRect.left - containerRect.left,
              top: ballRect.top - containerRect.top,
              width: ballRect.width,
              height: ballRect.height
            },
            toRect: {
              left: targetRect.left - containerRect.left,
              top: targetRect.top - containerRect.top,
              width: targetRect.width,
              height: targetRect.height
            }
          });
          
          // Wait for animation to finish before updating state
          setTimeout(() => {
            const nextStep = currentStep + 1;
            setAnimatingMove(null);
            setCurrentStep(nextStep);
          }, animDuration + 100); 
        } else {
          // Fallback
          setCurrentStep(currentStep + 1);
        }
      }, delayBetween); 
    } else if (isPlaying && currentStep === (solution?.length || 0)) {
      setIsPlaying(false);
    }
    return () => clearTimeout(timeout);
  }, [isPlaying, currentStep, solution, animatingMove, gameState, animationSpeed]);

  // ... existing functions ...

  const handleSolve = async () => {
    setError(null);
    
    // Validação básica: contar bolas por cor
    const counts: Record<string, number> = {};
    gameState.tubes.forEach(t => t.balls.forEach(b => {
      counts[b] = (counts[b] || 0) + 1;
    }));

    const invalidColors = Object.entries(counts).filter(([_, count]) => count !== TUBE_CAPACITY);
    if (invalidColors.length > 0) {
      setError("Atenção: Algumas cores não têm exatamente 4 bolas. O jogo pode não ter solução.");
    }

    setIsSolving(true);
    
    // Pequeno delay para permitir que a UI mostre o loading
    await new Promise(resolve => setTimeout(resolve, 100));

    try {
      const result = solve(gameState);
      if (result) {
        setSolution(result);
        setCurrentStep(0); // Start at step 0 (initial state)
      } else {
        setError("Não foi possível encontrar uma solução. Verifique se as cores estão corretas.");
      }
    } catch (err) {
      console.error(err);
      setError("Ocorreu um erro ao tentar resolver.");
    } finally {
      setIsSolving(false);
    }
  };

  const reset = () => {
    setSolution(null);
    setCurrentStep(-1);
    setIsPlaying(false);
    setAnimatingMove(null);
  };

  const clearAll = () => {
    setGameState({
      tubes: Array(5).fill(null).map(() => ({ balls: [] })),
      capacity: TUBE_CAPACITY
    });
    reset();
  };

  const startPlaying = () => {
    setIsPlaying(true);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsAnalyzing(true);
    setAnalysisProgress(0);
    
    try {
      const reader = new FileReader();
      
      reader.onprogress = (event) => {
        if (event.lengthComputable) {
          // File reading is the first 20% of the visual progress
          const progress = Math.round((event.loaded / event.total) * 20);
          setAnalysisProgress(progress);
        }
      };

      reader.onloadend = async () => {
        setAnalysisProgress(20); // File read complete
        const base64Data = (reader.result as string).split(',')[1];
        
        // Natural progress curve for AI analysis (20% to 99%)
        // It slows down dynamically to avoid sticking at 99%
        const progressInterval = setInterval(() => {
          setAnalysisProgress(prev => {
            if (prev >= 99) return 99;
            
            let increment = 0;
            if (prev < 60) {
              increment = 1.5; // Fast initial analysis
            } else if (prev < 85) {
              increment = 0.6; // Slowing down
            } else if (prev < 95) {
              increment = 0.2; // Very slow
            } else {
              increment = 0.05; // Crawling to 99%
            }
            
            const nextProgress = prev + increment;
            return Math.min(nextProgress, 99);
          });
        }, 200);

        try {
          const response = await ai.models.generateContent({
            model: "gemini-3-flash-preview",
            contents: [
              {
                inlineData: {
                  mimeType: file.type,
                  data: base64Data
                }
              },
              {
                text: `Analise esta imagem do jogo Ball Sort Puzzle. 
                
                INSTRUÇÕES DE DETECÇÃO:
                1. IDENTIFIQUE TODOS OS TUBOS: Localize cada tubo de ensaio na imagem, incluindo os que estão VAZIOS.
                2. ORDEM DE LEITURA E LAYOUT: 
                   - Identifique quantos tubos existem na fileira de CIMA e quantos na fileira de BAIXO.
                   - Organize os tubos primeiro pela fileira de cima (esquerda para direita) e depois pela de baixo.
                3. CONTEÚDO DOS TUBOS: Para cada tubo, liste as cores das bolas do FUNDO (base) para o TOPO (abertura).
                   - Se um tubo estiver vazio, retorne "balls": [].
                4. CORES: Extraia o código HEXADECIMAL exato de cada bola.
                5. PRECISÃO: Não ignore nenhum tubo.

                FORMATO DE RESPOSTA (JSON):
                {
                  "tubes": [{"balls": ["#hex", "#hex"]}],
                  "layout": {"top": 5, "bottom": 7}
                }`
              }
            ],
            config: {
              responseMimeType: "application/json"
            }
          });

          clearInterval(progressInterval);
          setAnalysisProgress(100);

          const result = JSON.parse(response.text || '{}');
          if (result.tubes) {
            setGameState({
              tubes: result.tubes,
              capacity: TUBE_CAPACITY,
              layout: result.layout
            });
          }
          
          setTimeout(() => {
            setIsAnalyzing(false);
            setAnalysisProgress(0);
          }, 400);
        } catch (err) {
          clearInterval(progressInterval);
          throw err;
        }
      };
      reader.readAsDataURL(file);
    } catch (error) {
      console.error("Erro ao analisar imagem:", error);
      setIsAnalyzing(false);
      setAnalysisProgress(0);
      alert("Erro ao analisar a imagem. Tente inserir manualmente.");
    }
  };

  const currentState = currentStep === -1 
    ? gameState 
    : (currentStep === 0 ? gameState : solution![currentStep - 1].state);

  return (
    <div className="min-h-screen bg-[#f5f5f0] text-[#1a1a1a] font-serif p-2 md:p-4 overflow-x-hidden">
      <header className="max-w-4xl mx-auto mb-2 text-center">
        <h1 className="text-2xl md:text-4xl font-light tracking-tight text-[#5A5A40]">
          Ball Sort <span className="italic">Solver</span>
        </h1>
      </header>

      <main className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-6 gap-4">
        {/* Game Area */}
        <div className="lg:col-span-5 space-y-4">
          <div 
            ref={containerRef}
            className="bg-white rounded-[20px] p-4 md:p-6 shadow-sm border border-black/5 min-h-[200px] flex flex-col items-center gap-8 relative overflow-visible"
          >
            {currentState.layout ? (
              <div className="flex flex-col gap-12 items-center w-full">
                {/* Top Row */}
                <div className="flex flex-wrap justify-center gap-x-3 md:gap-x-6 gap-y-8 w-full">
                  {currentState.tubes.slice(0, currentState.layout.top).map((tube, tIdx) => (
                    <motion.div
                      key={tIdx}
                      layout
                      id={`tube-${tIdx}`}
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      className="relative group flex flex-col items-center"
                    >
                      <div className="w-6 md:w-8 h-22 md:h-28 border-2 border-[#5A5A40]/30 rounded-b-full flex flex-col-reverse items-center p-0.5 gap-0.5 bg-[#fdfdfd] shadow-inner relative">
                        {currentStep === -1 && (
                          <button
                            onClick={() => removeTube(tIdx)}
                            className="absolute -top-4 -right-2 w-4 h-4 bg-red-500 text-white rounded-full flex items-center justify-center text-[10px] shadow-sm hover:bg-red-600 transition-colors z-10"
                            title="Remover Tubo"
                          >
                            <Minus size={10} />
                          </button>
                        )}
                        {Array(TUBE_CAPACITY).fill(null).map((_, bIdx) => (
                          <button
                            key={bIdx}
                            id={`ball-${tIdx}-${bIdx}`}
                            onClick={() => currentStep === -1 && toggleBall(tIdx, bIdx)}
                            disabled={currentStep !== -1}
                            className={`w-4 h-4 md:w-6 md:h-6 rounded-full transition-all duration-300 flex shrink-0 items-center justify-center relative ${
                              bIdx < tube.balls.length 
                                ? 'shadow-sm' 
                                : 'border border-dashed border-[#5A5A40]/10 hover:bg-[#5A5A40]/5'
                            }`}
                            style={{ 
                              background: bIdx < tube.balls.length 
                                ? `radial-gradient(circle at 30% 30%, rgba(255,255,255,0.2) 0%, transparent 60%), ${tube.balls[bIdx]}` 
                                : 'transparent',
                              backgroundColor: bIdx < tube.balls.length ? tube.balls[bIdx] : 'transparent',
                              boxShadow: bIdx < tube.balls.length 
                                ? 'inset -1px -1px 2px rgba(0,0,0,0.15), inset 1px 1px 2px rgba(255,255,255,0.2)' 
                                : 'none',
                              cursor: currentStep === -1 ? 'pointer' : 'default',
                              visibility: (animatingMove && animatingMove.from === tIdx && bIdx === tube.balls.length - 1) ? 'hidden' : 'visible',
                              opacity: 1
                            }}
                          >
                            {bIdx < tube.balls.length && (
                              <div className="w-0.5 h-0.5 md:w-1 md:h-1 bg-white/30 rounded-full absolute top-1 left-1 blur-[0.5px]" />
                            )}
                          </button>
                        ))}
                      </div>
                      <div className="text-center mt-1 text-[7px] font-mono opacity-20 uppercase tracking-widest">
                        T{tIdx + 1}
                      </div>
                    </motion.div>
                  ))}
                </div>
                {/* Bottom Row */}
                <div className="flex flex-wrap justify-center gap-x-3 md:gap-x-6 gap-y-8 w-full">
                  {currentState.tubes.slice(currentState.layout.top).map((tube, tIdxInRow) => {
                    const tIdx = tIdxInRow + currentState.layout!.top;
                    return (
                      <motion.div
                        key={tIdx}
                        layout
                        id={`tube-${tIdx}`}
                        initial={{ opacity: 0, scale: 0.9 }}
                        animate={{ opacity: 1, scale: 1 }}
                        className="relative group flex flex-col items-center"
                      >
                        <div className="w-6 md:w-8 h-22 md:h-28 border-2 border-[#5A5A40]/30 rounded-b-full flex flex-col-reverse items-center p-0.5 gap-0.5 bg-[#fdfdfd] shadow-inner relative">
                          {currentStep === -1 && (
                            <button
                              onClick={() => removeTube(tIdx)}
                              className="absolute -top-4 -right-2 w-4 h-4 bg-red-500 text-white rounded-full flex items-center justify-center text-[10px] shadow-sm hover:bg-red-600 transition-colors z-10"
                              title="Remover Tubo"
                            >
                              <Minus size={10} />
                            </button>
                          )}
                          {Array(TUBE_CAPACITY).fill(null).map((_, bIdx) => (
                            <button
                              key={bIdx}
                              id={`ball-${tIdx}-${bIdx}`}
                              onClick={() => currentStep === -1 && toggleBall(tIdx, bIdx)}
                              disabled={currentStep !== -1}
                              className={`w-4 h-4 md:w-6 md:h-6 rounded-full transition-all duration-300 flex shrink-0 items-center justify-center relative ${
                                bIdx < tube.balls.length 
                                  ? 'shadow-sm' 
                                  : 'border border-dashed border-[#5A5A40]/10 hover:bg-[#5A5A40]/5'
                              }`}
                              style={{ 
                                background: bIdx < tube.balls.length 
                                  ? `radial-gradient(circle at 30% 30%, rgba(255,255,255,0.2) 0%, transparent 60%), ${tube.balls[bIdx]}` 
                                  : 'transparent',
                                backgroundColor: bIdx < tube.balls.length ? tube.balls[bIdx] : 'transparent',
                                boxShadow: bIdx < tube.balls.length 
                                  ? 'inset -1px -1px 2px rgba(0,0,0,0.15), inset 1px 1px 2px rgba(255,255,255,0.2)' 
                                  : 'none',
                                cursor: currentStep === -1 ? 'pointer' : 'default',
                                visibility: (animatingMove && animatingMove.from === tIdx && bIdx >= tube.balls.length - animatingMove.count) ? 'hidden' : 'visible',
                                opacity: 1
                              }}
                            >
                              {bIdx < tube.balls.length && (
                                <div className="w-0.5 h-0.5 md:w-1 md:h-1 bg-white/30 rounded-full absolute top-1 left-1 blur-[0.5px]" />
                              )}
                            </button>
                          ))}
                        </div>
                        <div className="text-center mt-1 text-[7px] font-mono opacity-20 uppercase tracking-widest">
                          T{tIdx + 1}
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap justify-center gap-x-3 md:gap-x-6 gap-y-8 w-full">
                <AnimatePresence mode="popLayout">
                  {currentState.tubes.map((tube, tIdx) => (
                    <motion.div
                      key={tIdx}
                      layout
                      id={`tube-${tIdx}`}
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.9 }}
                      className="relative group flex flex-col items-center"
                    >
                      <div className="w-6 md:w-8 h-22 md:h-28 border-2 border-[#5A5A40]/30 rounded-b-full flex flex-col-reverse items-center p-0.5 gap-0.5 bg-[#fdfdfd] shadow-inner relative">
                        {currentStep === -1 && (
                          <button
                            onClick={() => removeTube(tIdx)}
                            className="absolute -top-4 -right-2 w-4 h-4 bg-red-500 text-white rounded-full flex items-center justify-center text-[10px] shadow-sm hover:bg-red-600 transition-colors z-10"
                            title="Remover Tubo"
                          >
                            <Minus size={10} />
                          </button>
                        )}
                        {Array(TUBE_CAPACITY).fill(null).map((_, bIdx) => (
                          <button
                            key={bIdx}
                            id={`ball-${tIdx}-${bIdx}`}
                            onClick={() => currentStep === -1 && toggleBall(tIdx, bIdx)}
                            disabled={currentStep !== -1}
                            className={`w-4 h-4 md:w-6 md:h-6 rounded-full transition-all duration-300 flex shrink-0 items-center justify-center relative ${
                              bIdx < tube.balls.length 
                                ? 'shadow-sm' 
                                : 'border border-dashed border-[#5A5A40]/10 hover:bg-[#5A5A40]/5'
                            }`}
                            style={{ 
                              background: bIdx < tube.balls.length 
                                ? `radial-gradient(circle at 30% 30%, rgba(255,255,255,0.2) 0%, transparent 60%), ${tube.balls[bIdx]}` 
                                : 'transparent',
                              backgroundColor: bIdx < tube.balls.length ? tube.balls[bIdx] : 'transparent',
                              boxShadow: bIdx < tube.balls.length 
                                ? 'inset -1px -1px 2px rgba(0,0,0,0.15), inset 1px 1px 2px rgba(255,255,255,0.2)' 
                                : 'none',
                              cursor: currentStep === -1 ? 'pointer' : 'default',
                              visibility: (animatingMove && animatingMove.from === tIdx && bIdx >= tube.balls.length - animatingMove.count) ? 'hidden' : 'visible',
                              opacity: 1
                            }}
                          >
                            {bIdx < tube.balls.length && (
                              <div className="w-0.5 h-0.5 md:w-1 md:h-1 bg-white/30 rounded-full absolute top-1 left-1 blur-[0.5px]" />
                            )}
                          </button>
                        ))}
                      </div>
                      <div className="text-center mt-1 text-[7px] font-mono opacity-20 uppercase tracking-widest">
                        T{tIdx + 1}
                      </div>
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>
            )}

            {/* Hand Animation Overlay */}
            <AnimatePresence>
              {animatingMove && (
                <motion.div
                  initial={{ 
                    left: animatingMove.fromRect.left + (animatingMove.fromRect.width / 2) - 15,
                    top: animatingMove.fromRect.top,
                    opacity: 1
                  }}
                  animate={{ 
                    left: [
                      animatingMove.fromRect.left + (animatingMove.fromRect.width / 2) - 15, // Start at ball
                      animatingMove.fromRect.left + (animatingMove.fromRect.width / 2) - 15, // Lift up
                      animatingMove.toRect.left + (animatingMove.toRect.width / 2) - 15,   // Move to target tube top
                      animatingMove.toRect.left + (animatingMove.toRect.width / 2) - 15    // Drop into target
                    ],
                    top: [
                      animatingMove.fromRect.top,      // Start
                      animatingMove.fromRect.top - 80, // Lift out of tube
                      animatingMove.toRect.top - 80,   // Move above target tube
                      animatingMove.toRect.top         // Drop in
                    ],
                    opacity: 1
                  }}
                  exit={{ opacity: 1 }}
                  transition={{ duration: 2.8 / animationSpeed, times: [0, 0.25, 0.75, 1], ease: "easeInOut" }}
                  className="absolute pointer-events-none z-50 flex flex-col items-center"
                  style={{ width: 30 }}
                >
                  <div className="flex flex-col-reverse items-center gap-0.5 mb-1">
                    {Array(animatingMove.count).fill(null).map((_, i) => (
                      <motion.div 
                        key={i}
                        animate={{ scale: [1, 1.1, 1.1, 1] }}
                        transition={{ duration: 2.8 / animationSpeed, times: [0, 0.2, 0.8, 1] }}
                        className="w-5 h-5 md:w-6 md:h-6 rounded-full shadow-xl"
                        style={{ 
                          backgroundColor: animatingMove.color,
                          background: `radial-gradient(circle at 30% 30%, rgba(255,255,255,0.2) 0%, transparent 60%), ${animatingMove.color}`
                        }}
                      />
                    ))}
                  </div>
                  <motion.div
                    animate={{ 
                      rotate: [0, -15, -15, 0], 
                      scale: [1, 1.2, 1.2, 1],
                      y: [-5, 0, 0, -5]
                    }}
                    transition={{ duration: 2.8 / animationSpeed, times: [0, 0.2, 0.8, 1] }}
                    className="text-[#5A5A40]"
                  >
                    <Hand size={24} fill="currentColor" stroke="white" strokeWidth={1} />
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>

            {currentStep === -1 && (
              <button
                onClick={addTube}
                className="w-6 md:w-8 h-22 md:h-28 border-2 border-dashed border-[#5A5A40]/10 rounded-b-full flex items-center justify-center text-[#5A5A40]/20 hover:bg-[#5A5A40]/5 transition-colors"
              >
                <Plus size={14} />
              </button>
            )}
          </div>

          {/* Controls */}
          <div className="flex flex-col items-center gap-6">
            {error && (
              <motion.div 
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                className="bg-red-50 text-red-600 px-6 py-3 rounded-2xl text-sm border border-red-100 flex items-center gap-2"
              >
                <Info size={16} />
                {error}
              </motion.div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-4">
              {currentStep === -1 ? (
                <>
                  <button
                    onClick={handleSolve}
                    disabled={isSolving}
                    className="bg-[#5A5A40] text-white px-8 py-4 rounded-full flex items-center gap-2 hover:scale-105 transition-transform shadow-lg disabled:opacity-50 disabled:scale-100"
                  >
                    {isSolving ? <Loader2 size={20} className="animate-spin" /> : <Play size={20} fill="currentColor" />}
                    {isSolving ? 'Calculando...' : 'Resolver Agora'}
                  </button>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isAnalyzing}
                  className="bg-white border border-[#5A5A40]/20 px-8 py-4 rounded-full flex items-center gap-2 hover:bg-[#fdfdfd] transition-colors relative overflow-hidden"
                >
                  {isAnalyzing ? (
                    <>
                      <div 
                        className="absolute bottom-0 left-0 h-1 bg-[#5A5A40] transition-all duration-300" 
                        style={{ width: `${analysisProgress}%` }}
                      />
                      <Loader2 size={20} className="animate-spin" />
                      <span>{Math.round(analysisProgress)}% Analisando...</span>
                    </>
                  ) : (
                    <>
                      <Camera size={20} />
                      <span>Usar Imagem</span>
                    </>
                  )}
                </button>
                <button
                  onClick={clearAll}
                  className="bg-white border border-red-100 text-red-500 px-6 py-4 rounded-full hover:bg-red-50 transition-colors"
                >
                  Limpar Tudo
                </button>
                <input 
                  type="file" 
                  ref={fileInputRef} 
                  onChange={handleImageUpload} 
                  accept="image/*" 
                  className="hidden" 
                />
              </>
            ) : (
              <div className="bg-white p-3 md:p-4 rounded-full shadow-lg flex items-center gap-3 md:gap-6">
                <button
                  onClick={() => {
                    setIsPlaying(false);
                    const prev = Math.max(0, currentStep - 1);
                    setCurrentStep(prev);
                  }}
                  disabled={currentStep === 0}
                  className="p-2 hover:bg-gray-100 rounded-full disabled:opacity-30"
                >
                  <ChevronLeft size={24} />
                </button>
                
                <button
                  onClick={() => isPlaying ? setIsPlaying(false) : startPlaying()}
                  className={`p-3 rounded-full transition-all ${isPlaying ? 'bg-[#5A5A40] text-white' : 'bg-gray-100 text-[#5A5A40] hover:bg-gray-200'}`}
                >
                  {isPlaying ? <Pause size={24} fill="currentColor" /> : <Play size={24} fill="currentColor" />}
                </button>

                <div className="text-xs md:text-sm font-mono uppercase tracking-tighter hidden sm:block">
                  Passo {currentStep} de {solution?.length}
                </div>

                <div className="h-8 w-px bg-gray-200 hidden sm:block" />

                <div className="flex items-center gap-1 bg-gray-50 p-1 rounded-full">
                  {[1, 1.5, 2, 3].map((speed) => (
                    <button
                      key={speed}
                      onClick={() => setAnimationSpeed(speed)}
                      className={`px-3 py-1 rounded-full text-[10px] font-bold transition-all ${
                        animationSpeed === speed 
                          ? 'bg-[#5A5A40] text-white shadow-sm' 
                          : 'text-[#5A5A40] hover:bg-gray-200'
                      }`}
                    >
                      {speed}x
                    </button>
                  ))}
                </div>

                <button
                  onClick={() => {
                    setIsPlaying(false);
                    const next = Math.min(solution!.length, currentStep + 1);
                    if (next > currentStep) {
                      setCurrentStep(next);
                    }
                  }}
                  disabled={currentStep === (solution?.length || 0)}
                  className="p-2 hover:bg-gray-100 rounded-full disabled:opacity-30"
                >
                  <ChevronRight size={24} />
                </button>
                <div className="h-8 w-px bg-gray-200" />
                <button
                  onClick={() => {
                    setIsPlaying(false);
                    setCurrentStep(0);
                  }}
                  className="p-2 hover:bg-gray-100 rounded-full text-[#5A5A40]"
                  title="Reiniciar"
                >
                  <RotateCcw size={24} />
                </button>
                <button
                  onClick={reset}
                  className="p-2 hover:bg-gray-100 rounded-full text-red-500"
                  title="Sair da Solução"
                >
                  <Trash2 size={24} />
                </button>
              </div>
            )}
          </div>
        </div>

          {solution && currentStep !== -1 && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-[#5A5A40] text-white p-6 rounded-2xl text-center text-xl italic"
            >
              {currentStep === 0 ? "Pronto para começar!" : `"${solution[currentStep - 1].description}"`}
            </motion.div>
          )}
        </div>

        {/* Sidebar */}
        <div className="space-y-4">
          {currentStep === -1 && (
            <section className="bg-white rounded-[20px] p-4 shadow-sm border border-black/5">
              <h3 className="text-[10px] uppercase tracking-widest opacity-40 mb-4 font-mono flex items-center gap-2">
                <Info size={12} /> Cor
              </h3>
              <div className="grid grid-cols-4 gap-2">
                {COLORS.map(color => (
                  <button
                    key={color}
                    onClick={() => setSelectedColor(color)}
                    className={`aspect-square rounded-xl transition-all duration-300 ${
                      selectedColor === color ? 'scale-110 ring-2 ring-[#5A5A40]/20 shadow-lg' : 'hover:scale-105'
                    }`}
                    style={{ backgroundColor: color }}
                  />
                ))}
              </div>
            </section>
          )}

          <section className="bg-[#5A5A40] text-white rounded-[20px] p-6 shadow-xl">
            <h3 className="text-[10px] uppercase tracking-widest opacity-60 mb-3 font-mono">Ajuda</h3>
            <ul className="space-y-3 text-xs opacity-90">
              <li className="flex gap-2">
                <span className="font-mono opacity-40">01</span>
                Selecione a cor e toque nos tubos.
              </li>
              <li className="flex gap-2">
                <span className="font-mono opacity-40">02</span>
                Ou use a câmera para preencher.
              </li>
              <li className="flex gap-2 text-yellow-200">
                <span className="font-mono opacity-40">04</span>
                Ajuste manualmente se a IA errar algo.
              </li>
            </ul>
          </section>
        </div>
      </main>

      <footer className="max-w-4xl mx-auto mt-24 pt-8 border-t border-black/5 text-center text-xs font-mono opacity-30 uppercase tracking-[0.2em]">
        Ball Sort Solver &bull; Powered by Gemini AI &bull; 2026
      </footer>
    </div>
  );
}
