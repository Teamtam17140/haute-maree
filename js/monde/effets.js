/**
 * effets.js — Les petits effets visuels de la récolte :
 *  - des ÉCLATS (petits cailloux de la couleur du matériau) qui jaillissent à
 *    chaque coup de pioche et retombent ;
 *  - un NUAGE DE FUMÉE cartoon quand un objet disparaît (règle du jeu :
 *    tout ce qui disparaît part en fumée, jamais rien de violent).
 *
 * Pour les tirs : des TRAÎNÉES d'eau (du bout de l'arme à l'impact), un
 * ÉCLAIR d'eau au bout de l'arme, et des éclaboussures à l'impact.
 *
 * Les éclats et les bouffées de fumée sont préparés une fois pour toutes
 * (une « réserve ») et réutilisés : aucun objet n'est créé pendant la
 * partie, ce qui évite les petits à-coups.
 */

import * as THREE from 'three';

/** Couleur des éclats selon le matériau. */
const COULEURS_ECLATS = {
  bois: ['#a8784a', '#c99a62', '#7a5136'],
  pierre: ['#9a958d', '#bdb8b0', '#77736c'],
  metal: ['#b5562f', '#8b8f96', '#d08a2e'],
  aucun: ['#d6d6d6', '#b0b0b0', '#ffffff'], // pioche qui rebondit sur un mur
  eau: ['#bfeeff', '#7fd8ff', '#ffffff'],     // éclaboussures des jets d'eau
};

const NOMBRE_ECLATS = 90;
const DUREE_ECLAT = 0.6;
const NOMBRE_BOUFFEES = 48;
const DUREE_FUMEE = 0.75;

/** Crée la réserve d'effets et renvoie de quoi les déclencher. */
export function creerEffets() {
  const groupe = new THREE.Group();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const e = new THREE.Vector3();
  const couleur = new THREE.Color();

  // --- Éclats -------------------------------------------------------------
  const eclats = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(0.07, 0),
    new THREE.MeshLambertMaterial({ color: '#ffffff' }),
    NOMBRE_ECLATS,
  );
  eclats.frustumCulled = false;
  const etatsEclats = Array.from({ length: NOMBRE_ECLATS }, () => ({ vie: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rot: 0 }));
  let prochainEclat = 0;
  for (let i = 0; i < NOMBRE_ECLATS; i++) eclats.setMatrixAt(i, m.makeScale(0, 0, 0));
  eclats.setColorAt(0, couleur.set('#ffffff'));

  // --- Fumée --------------------------------------------------------------
  const fumee = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.5, 12, 8),
    new THREE.MeshLambertMaterial({ color: '#f4f4f4', transparent: true, opacity: 0.92, emissive: '#bfbfbf', emissiveIntensity: 0.4 }),
    NOMBRE_BOUFFEES,
  );
  fumee.frustumCulled = false;
  const etatsFumee = Array.from({ length: NOMBRE_BOUFFEES }, () => ({ vie: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, taille: 1 }));
  let prochaineBouffee = 0;
  for (let i = 0; i < NOMBRE_BOUFFEES; i++) fumee.setMatrixAt(i, m.makeScale(0, 0, 0));

  // --- Traînées de jets d'eau : fins cylindres étirés entre deux points ---
  const NOMBRE_TRAINEES = 24;
  const DUREE_TRAINEE = 0.12;
  const formeTrainee = new THREE.CylinderGeometry(0.035, 0.035, 1, 6, 1, true).translate(0, 0.5, 0).rotateX(Math.PI / 2);
  const trainees = Array.from({ length: NOMBRE_TRAINEES }, () => {
    const materiauTrainee = new THREE.MeshBasicMaterial({ color: '#9fe3ff', transparent: true, opacity: 0, depthWrite: false });
    const t = new THREE.Mesh(formeTrainee, materiauTrainee);
    t.visible = false;
    t.frustumCulled = false;
    t.userData.vie = 0;
    groupe.add(t);
    return t;
  });
  let prochaineTrainee = 0;

  // --- Éclair d'eau au bout de l'arme ---
  const eclair = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 10, 8),
    new THREE.MeshBasicMaterial({ color: '#dff7ff', transparent: true, opacity: 0.9, depthWrite: false }),
  );
  eclair.visible = false;
  eclair.userData.vie = 0;
  groupe.add(eclair);

  groupe.add(eclats, fumee);

  return {
    objet: groupe,

    /**
     * Fait jaillir des éclats depuis le point d'impact, vers le joueur.
     * @param {{x:number,y:number,z:number}} point
     * @param {{x:number,z:number}} versJoueur - direction (vue de dessus) vers le joueur
     * @param {'bois'|'pierre'|'metal'|'aucun'} materiau
     */
    eclats(point, versJoueur, materiau) {
      const palette = COULEURS_ECLATS[materiau] || COULEURS_ECLATS.aucun;
      const nombre = materiau === 'aucun' ? 4 : 9;
      for (let k = 0; k < nombre; k++) {
        const i = prochainEclat;
        prochainEclat = (prochainEclat + 1) % NOMBRE_ECLATS;
        const s = etatsEclats[i];
        const vitesse = 2.5 + Math.random() * 2.5;
        s.vie = DUREE_ECLAT;
        s.x = point.x; s.y = point.y; s.z = point.z;
        s.vx = versJoueur.x * vitesse + (Math.random() - 0.5) * 3;
        s.vz = versJoueur.z * vitesse + (Math.random() - 0.5) * 3;
        s.vy = 2 + Math.random() * 3;
        s.rot = Math.random() * 6;
        eclats.setColorAt(i, couleur.set(palette[k % palette.length]));
      }
      eclats.instanceColor.needsUpdate = true;
    },

    /**
     * Gerbe d'eau : quelqu'un vient de plonger. Des gouttes jaillissent
     * vers le haut tout autour du point.
     * @param {{x:number,y:number,z:number}} point - à la surface de l'eau
     */
    gerbe(point) {
      const palette = COULEURS_ECLATS.eau;
      for (let k = 0; k < 16; k++) {
        const i = prochainEclat;
        prochainEclat = (prochainEclat + 1) % NOMBRE_ECLATS;
        const s = etatsEclats[i];
        const angle = (k / 16) * Math.PI * 2;
        s.vie = DUREE_ECLAT * 1.3;
        s.x = point.x; s.y = point.y; s.z = point.z;
        s.vx = Math.sin(angle) * (1 + Math.random());
        s.vz = Math.cos(angle) * (1 + Math.random());
        s.vy = 4 + Math.random() * 3;
        s.rot = Math.random() * 6;
        eclats.setColorAt(i, couleur.set(palette[k % palette.length]));
      }
      eclats.instanceColor.needsUpdate = true;
    },

    /**
     * Nuage de fumée cartoon (objet qui disparaît).
     * @param {{x:number,y:number,z:number}} centre - pied de l'objet
     * @param {number} taille - rayon approximatif de l'objet (m)
     * @param {number} hauteur - hauteur de l'objet (m)
     */
    fumee(centre, taille, hauteur) {
      const nombre = 10;
      for (let k = 0; k < nombre; k++) {
        const i = prochaineBouffee;
        prochaineBouffee = (prochaineBouffee + 1) % NOMBRE_BOUFFEES;
        const s = etatsFumee[i];
        const a = (k / nombre) * Math.PI * 2;
        const r = Math.max(0.4, taille) * 0.7;
        s.vie = DUREE_FUMEE;
        s.x = centre.x + Math.cos(a) * r * 0.5;
        s.z = centre.z + Math.sin(a) * r * 0.5;
        s.y = centre.y + Math.min(hauteur, 3) * (0.2 + Math.random() * 0.6);
        s.vx = Math.cos(a) * 1.6;
        s.vz = Math.sin(a) * 1.6;
        s.vy = 0.8 + Math.random();
        s.taille = 0.8 + Math.max(0.4, taille) * 0.6 + Math.random() * 0.4;
      }
    },

    /**
     * Traînée d'un jet d'eau, du bout de l'arme au point d'arrivée.
     * @param {THREE.Vector3|{x:number,y:number,z:number}} depart
     * @param {{x:number,y:number,z:number}} arrivee
     * @param {string} couleur
     */
    trainee(depart, arrivee, couleur) {
      const t = trainees[prochaineTrainee];
      prochaineTrainee = (prochaineTrainee + 1) % NOMBRE_TRAINEES;
      const longueur = Math.hypot(arrivee.x - depart.x, arrivee.y - depart.y, arrivee.z - depart.z);
      t.position.set(depart.x, depart.y, depart.z);
      t.lookAt(arrivee.x, arrivee.y, arrivee.z);
      t.scale.set(1, 1, longueur);
      t.material.color.set(couleur);
      t.material.opacity = 0.85;
      t.userData.vie = DUREE_TRAINEE;
      t.visible = true;
    },

    /**
     * Éclair d'eau au bout de l'arme (un instant).
     * @param {{x:number,y:number,z:number}} position
     */
    eclairTir(position) {
      eclair.position.set(position.x, position.y, position.z);
      eclair.userData.vie = 0.07;
      eclair.visible = true;
    },

    /** Avance les effets en cours. @param {number} dt - secondes */
    animer(dt) {
      let eclatsBougent = false;
      etatsEclats.forEach((s, i) => {
        if (s.vie <= 0) return;
        s.vie -= dt;
        eclatsBougent = true;
        if (s.vie <= 0) { eclats.setMatrixAt(i, m.makeScale(0, 0, 0)); return; }
        s.vy -= 14 * dt; // ils retombent
        s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
        s.rot += dt * 10;
        const t = Math.min(1, s.vie / 0.2); // rétrécissent à la fin
        q.setFromAxisAngle(p.set(1, 1, 0).normalize(), s.rot);
        eclats.setMatrixAt(i, m.compose(p.set(s.x, s.y, s.z), q, e.setScalar(t)));
      });
      if (eclatsBougent) eclats.instanceMatrix.needsUpdate = true;

      let fumeeBouge = false;
      etatsFumee.forEach((s, i) => {
        if (s.vie <= 0) return;
        s.vie -= dt;
        fumeeBouge = true;
        if (s.vie <= 0) { fumee.setMatrixAt(i, m.makeScale(0, 0, 0)); return; }
        s.vx *= 1 - 3 * dt; s.vz *= 1 - 3 * dt; // freinées par l'air
        s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
        // Gonfle vite, puis se dissipe en rétrécissant.
        const age = 1 - s.vie / DUREE_FUMEE;
        const gonfle = age < 0.25 ? age / 0.25 : 1 - (age - 0.25) / 0.75;
        q.identity();
        fumee.setMatrixAt(i, m.compose(p.set(s.x, s.y, s.z), q, e.setScalar(s.taille * Math.max(0, gonfle))));
      });
      if (fumeeBouge) fumee.instanceMatrix.needsUpdate = true;

      // Traînées : elles pâlissent et s'amincissent très vite.
      for (const t of trainees) {
        if (t.userData.vie <= 0) continue;
        t.userData.vie -= dt;
        if (t.userData.vie <= 0) { t.visible = false; continue; }
        const reste = t.userData.vie / DUREE_TRAINEE;
        t.material.opacity = 0.85 * reste;
        t.scale.x = t.scale.y = 0.4 + 0.6 * reste;
      }
      if (eclair.userData.vie > 0) {
        eclair.userData.vie -= dt;
        eclair.scale.setScalar(1 + (0.07 - eclair.userData.vie) * 12);
        if (eclair.userData.vie <= 0) eclair.visible = false;
      }
    },
  };
}
