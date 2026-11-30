/**
 * confettis.js — Une pluie de confettis pour fêter une victoire, dessinée
 * dans une toile (canvas) posée par-dessus l'écran de fin.
 *
 * Quelques centaines de petits rectangles colorés qui tombent en tournoyant
 * pendant 4 secondes, puis la toile s'efface. Rien n'est lancé si le joueur
 * a demandé à son système de réduire les animations.
 */

const COULEURS = ['#ffd23f', '#ff6b3d', '#27b5d8', '#7ccf5a', '#f48fb1', '#ffffff'];
const DUREE = 4; // secondes

/**
 * Lance les confettis dans la toile donnée.
 * @param {HTMLCanvasElement} toile
 */
export function lancerConfettis(toile) {
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = toile.getContext('2d');
  const largeur = (toile.width = toile.clientWidth || window.innerWidth);
  const hauteur = (toile.height = toile.clientHeight || window.innerHeight);
  const morceaux = Array.from({ length: 220 }, () => ({
    x: Math.random() * largeur,
    y: -Math.random() * hauteur * 0.6,
    vx: (Math.random() - 0.5) * 120,
    vy: 120 + Math.random() * 180,
    angle: Math.random() * Math.PI,
    rotation: (Math.random() - 0.5) * 10,
    taille: 6 + Math.random() * 6,
    couleur: COULEURS[Math.floor(Math.random() * COULEURS.length)],
  }));
  let precedent = performance.now();
  let ecoule = 0;
  toile.hidden = false;

  /** Une image de l'animation. */
  function dessiner(maintenant) {
    const dt = Math.min(0.05, (maintenant - precedent) / 1000);
    precedent = maintenant;
    ecoule += dt;
    c.clearRect(0, 0, largeur, hauteur);
    c.globalAlpha = Math.min(1, (DUREE - ecoule) / 0.8); // fondu à la fin
    for (const m of morceaux) {
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.angle += m.rotation * dt;
      c.save();
      c.translate(m.x, m.y);
      c.rotate(m.angle);
      c.fillStyle = m.couleur;
      c.fillRect(-m.taille / 2, -m.taille / 4, m.taille, m.taille / 2);
      c.restore();
    }
    if (ecoule < DUREE) requestAnimationFrame(dessiner);
    else { c.clearRect(0, 0, largeur, hauteur); toile.hidden = true; }
  }
  requestAnimationFrame(dessiner);
}
