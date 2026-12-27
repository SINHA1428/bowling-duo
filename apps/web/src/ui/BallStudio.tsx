import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import {
  BALL_COLORS,
  BALL_TRAILS,
  CELEBRATIONS,
  HEADWEAR_OPTIONS,
  type BallConfig,
  type BallFinish,
} from '@bowling-duo/shared';
import { createBallTexture } from '../game/ballTexture';
import { soundManager } from '../audio/soundManager';

interface BallStudioProps {
  ball: BallConfig;
  onChange: (ball: BallConfig) => void;
}

const FINISHES: ReadonlyArray<{ id: BallFinish; label: string }> = [
  { id: 'glossy', label: 'Glossy' },
  { id: 'matte', label: 'Matte' },
  { id: 'neon', label: 'Neon' },
  { id: 'galaxy', label: 'Galaxy' },
];

export const BallStudio: React.FC<BallStudioProps> = ({ ball, onChange }) => {
  const previewRef = useRef<HTMLDivElement | null>(null);
  const matRef = useRef<THREE.MeshStandardMaterial | null>(null);

  useEffect(() => {
    const el = previewRef.current;
    if (!el) return;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 20);
    camera.position.set(0, 0.15, 2.75);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(148, 148);
    el.innerHTML = '';
    el.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight('#ffffff', 0.85));
    const dir = new THREE.DirectionalLight('#ffffff', 1.6);
    dir.position.set(2, 3, 4);
    scene.add(dir);

    const mat = new THREE.MeshStandardMaterial({ map: createBallTexture(ball), roughness: 0.2, metalness: 0.1 });
    matRef.current = mat;
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.85, 32, 24), mat);
    scene.add(mesh);

    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      mesh.rotation.y += 0.015;
      mesh.rotation.x = 0.15;
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); renderer.dispose(); };
  }, []);

  useEffect(() => {
    const mat = matRef.current;
    if (!mat) return;
    const old = mat.map;
    mat.map = createBallTexture(ball);
    mat.roughness = ball.finish === 'matte' ? 0.85 : 0.18;
    mat.emissive = new THREE.Color(ball.finish === 'neon' ? ball.color : '#000000');
    mat.emissiveIntensity = ball.finish === 'neon' ? 0.35 : 0;
    mat.needsUpdate = true;
    old?.dispose();
  }, [ball]);

  return (
    <div className="rounded-2xl border border-slate-700/70 bg-slate-900/80 p-4 backdrop-blur space-y-3">
      <div className="flex flex-col items-center gap-4 sm:flex-row">
        <div className="flex flex-col items-center">
          <div ref={previewRef} className="flex h-[148px] w-[148px] items-center justify-center rounded-full bg-slate-950/70 ring-1 ring-slate-700" />
          <span className="mt-1 text-[11px] text-slate-400">Live 3D Preview</span>
        </div>

        <div className="flex-1 space-y-2.5 w-full">
          <div className="flex items-end gap-3">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">Engraving</label>
              <input
                type="text"
                maxLength={2}
                value={ball.engraving}
                onChange={(e) => onChange({ ...ball, engraving: e.target.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 2) })}
                placeholder="YK"
                className="mt-1 w-20 rounded-xl border border-slate-700 bg-slate-950 px-2 py-1.5 text-center text-base font-black tracking-widest text-amber-300 focus:border-cyan-400 focus:outline-none"
              />
            </div>

            <div className="flex-1">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">Headwear</label>
              <div className="mt-1 grid grid-cols-3 gap-1">
                {HEADWEAR_OPTIONS.map((hw) => (
                  <button
                    key={hw.id}
                    type="button"
                    onClick={() => { soundManager.playClick(); onChange({ ...ball, headwear: hw.id }); }}
                    className={`rounded-lg py-1.5 text-[10px] font-bold transition ${
                      (ball.headwear ?? 'headband') === hw.id ? 'bg-cyan-500 text-slate-950' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {hw.name}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">Ball Color</label>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {BALL_COLORS.map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  title={c.name}
                  onClick={() => { soundManager.playClick(); onChange({ ...ball, color: c.hex }); }}
                  className={`h-6 w-6 rounded-full transition-transform ${
                    ball.color === c.hex ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-slate-900' : 'hover:scale-105'
                  }`}
                  style={{ backgroundColor: c.hex }}
                />
              ))}
            </div>
          </div>

          <div className="grid grid-cols-4 gap-1">
            {FINISHES.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => { soundManager.playClick(); onChange({ ...ball, finish: f.id }); }}
                className={`rounded-lg py-1 text-[10px] font-bold transition ${
                  ball.finish === f.id ? 'bg-cyan-500 text-slate-950' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Ball Hook Trail */}
      <div>
        <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">Ball Hook Trail</label>
        <div className="mt-1 grid grid-cols-5 gap-1">
          {BALL_TRAILS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => { soundManager.playClick(); onChange({ ...ball, trail: t.id }); }}
              className={`rounded-lg py-1.5 text-[10px] font-bold transition ${
                (ball.trail ?? 'none') === t.id ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {t.emoji} {t.name}
            </button>
          ))}
        </div>
      </div>

      {/* Signature Strike Dance */}
      <div>
        <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">Signature Strike Celebration</label>
        <div className="mt-1 grid grid-cols-5 gap-1">
          {CELEBRATIONS.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => { soundManager.playClick(); onChange({ ...ball, celebration: c.id }); }}
              className={`rounded-lg py-1.5 text-[10px] font-bold transition ${
                (ball.celebration ?? 'jump') === c.id ? 'bg-fuchsia-500 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {c.emoji} {c.name.split(' ')[0]}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};