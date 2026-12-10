/**
 * Effets visuels : neige, et confettis quand tout est emballé.
 *
 * Le choix de l'utilisateur (bouton « Animations ») prime sur le réglage du système.
 * Les confettis remplacent la neige tant que tous les cadeaux sont emballés.
 */
import { STORAGE_KEYS } from '../config.js';
import { $ } from './dom.js';

const FLAKES = 26;
const CONFETTI_COUNT = 90;
const CONFETTI_COLORS = ['#e3b94c', '#c8372d', '#4fae78', '#f6efe0', '#5aa0e6'];

/**
 * @param {Pick<Storage, 'getItem'|'setItem'>} storage Normalement window.localStorage
 */
export function createEffects(storage) {
  let enabled = true;
  let allWrapped = false;
  let canvas = null;
  let frame = 0;

  const saved = storage.getItem(STORAGE_KEYS.snow);
  enabled = saved !== null ? saved === '1' : !matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** Crée les flocons (une seule fois). */
  function createFlakes() {
    for (let i = 0; i < FLAKES; i++) {
      const flake = document.createElement('i');
      flake.textContent = '❄';
      flake.style.left = `${Math.random() * 100}%`;
      flake.style.fontSize = `${8 + Math.random() * 14}px`;
      flake.style.animationDuration = `${9 + Math.random() * 12}s`;
      flake.style.animationDelay = `${-Math.random() * 20}s`;
      $('#snow').append(flake);
    }
  }

  /** Affiche ou masque la neige et les confettis selon l'état. */
  function apply() {
    $('#snow').hidden = !enabled || allWrapped;
    $('#snowb').textContent = `❄️ Animations : ${enabled ? 'activées' : 'désactivées'}`;
    if (enabled && allWrapped) startConfetti();
    else stopConfetti();
  }

  function startConfetti() {
    if (canvas) return;
    canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:0';
    canvas.width = innerWidth;
    canvas.height = innerHeight;
    document.body.append(canvas);
    const ctx = canvas.getContext('2d');
    const reset = (p, fromTop) => {
      p.x = Math.random() * canvas.width;
      p.y = fromTop ? -10 : Math.random() * canvas.height;
      p.vx = Math.random() * 2 - 1;
      p.vy = 1.2 + Math.random() * 2.2;
      p.size = 5 + Math.random() * 6;
      p.angle = Math.random() * 6;
      p.color = CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)];
      return p;
    };
    const pieces = Array.from({ length: CONFETTI_COUNT }, () => reset({}, false));
    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const p of pieces) {
        p.x += p.vx;
        p.y += p.vy;
        p.angle += 0.08;
        if (p.y > canvas.height + 10) reset(p, true);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.6);
        ctx.restore();
      }
      frame = requestAnimationFrame(draw);
    };
    draw();
  }

  function stopConfetti() {
    if (!canvas) return;
    cancelAnimationFrame(frame);
    canvas.remove();
    canvas = null;
  }

  return {
    /** À appeler une fois au démarrage. */
    init() {
      createFlakes();
      $('#snowb').addEventListener('click', () => {
        enabled = !enabled;
        storage.setItem(STORAGE_KEYS.snow, enabled ? '1' : '0');
        apply();
      });
      apply();
    },
    /** Indique si tous les cadeaux sont emballés (déclenche ou arrête les confettis). */
    setAllWrapped(value) {
      allWrapped = value;
      apply();
    },
    /** Retour à la neige seule (au verrouillage). */
    reset() {
      allWrapped = false;
      apply();
    },
  };
}
