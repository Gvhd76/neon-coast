import * as THREE from 'three';

// The food: a small picture for the menus and a small model for the hand.

const svg = (body) => `<svg viewBox="0 0 48 48" aria-hidden="true">${body}</svg>`;

export const FOOD_ART = {
  bread: svg('<path d="M9 40C5 30 8 13 17 8c10-5 22 0 24 12 1 9-6 20-15 22-7 2-15 1-17-2z" fill="#d99a4e"/><path d="M12 38C8 29 11 15 19 11c8-4 18 0 19 10 1 8-5 16-13 18-6 1-11 1-13-1z" fill="#eebb74"/><g fill="#a9672a"><circle cx="19" cy="18" r="1.7"/><circle cx="27" cy="16" r="1.5"/><circle cx="32" cy="22" r="1.7"/><circle cx="24" cy="25" r="1.8"/><circle cx="17" cy="28" r="1.6"/><circle cx="28" cy="31" r="1.6"/><circle cx="20" cy="35" r="1.4"/></g>'),
  doogh: svg('<path d="M18 5h12v6h-12z" fill="#2e8b57"/><path d="M18 11h12c0 5 4 6 4 12v17a4 4 0 01-4 4H18a4 4 0 01-4-4V23c0-6 4-7 4-12z" fill="#f3f6f2"/><path d="M14 25h20v12H14z" fill="#38a169"/><path d="M24 27c4 2 5 5 0 9-5-4-4-7 0-9z" fill="#e7f7ea"/><path d="M17 15c-1 2-1 4-1 6" stroke="#cfd8d2" stroke-width="2" fill="none"/>'),
  fruit: svg('<path d="M25 13c10-5 18 3 16 14-2 10-9 17-15 15-6 2-14-4-16-14C8 17 15 9 25 13z" fill="#d8303a"/><path d="M15 20c1-4 4-6 7-5" stroke="#f7a3a0" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M25 14c0-4 1-7 4-9" stroke="#6b4226" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M27 9c4-5 10-4 12-2-3 5-8 6-12 2z" fill="#5fae3b"/>'),
  nuts: svg('<path d="M10 18h28l-3 24H13z" fill="#8c5a2b"/><path d="M10 18h28l-1 6H11z" fill="#a56e38"/><g fill="#e2b673" stroke="#9b6a32" stroke-width="1"><ellipse cx="16" cy="15" rx="5" ry="3.5" transform="rotate(-20 16 15)"/><ellipse cx="25" cy="12" rx="5" ry="3.6"/><ellipse cx="33" cy="15" rx="5" ry="3.5" transform="rotate(24 33 15)"/></g><g fill="#9cc069" stroke="#6b8d3f" stroke-width="1"><ellipse cx="21" cy="17" rx="4" ry="2.8" transform="rotate(14 21 17)"/><ellipse cx="29" cy="18" rx="4" ry="2.8" transform="rotate(-12 29 18)"/></g><path d="M18 30h12" stroke="#f0d9b0" stroke-width="3" stroke-linecap="round"/>'),
  kolouche: svg('<ellipse cx="24" cy="27" rx="18" ry="14" fill="#b86f2c"/><ellipse cx="24" cy="24" rx="18" ry="14" fill="#e2a24f"/><g stroke="#b26d28" stroke-width="2" fill="none"><circle cx="24" cy="24" r="5"/><path d="M24 12v6M24 30v6M10 24h7M31 24h7M14.5 16l4.5 3.5M33.5 16L29 19.5M14.5 32l4.5-3.5M33.5 32L29 28.5"/></g>'),
  kebab: svg('<path d="M6 31C6 20 15 9 27 7c8-1 15 2 15 8 0 13-11 24-25 26-6 1-11-3-11-10z" fill="#e3b06a"/><path d="M11 30c1-9 8-17 18-19 5-1 9 0 9 4-1 10-9 18-20 20-4 1-7-1-7-5z" fill="#7a3f1f"/><path d="M12 29c3-8 11-15 25-16M14 33c6-9 14-15 23-17" stroke="#5fae3b" stroke-width="2.4" fill="none" stroke-linecap="round"/><g fill="#d8303a"><circle cx="19" cy="25" r="2.3"/><circle cx="26" cy="19" r="2.3"/><circle cx="22" cy="31" r="2"/><circle cx="32" cy="18" r="1.9"/></g><path d="M6 31c5 5 12 4 20 0L17 41C11 42 6 38 6 31z" fill="#f4efe6"/>'),
};

const SHAPE = {
  bread: ['#dba258', () => new THREE.BoxGeometry(0.1, 0.14, 0.016)],
  doogh: ['#eef3ee', () => new THREE.CylinderGeometry(0.028, 0.032, 0.17, 12)],
  fruit: ['#d0313a', () => new THREE.SphereGeometry(0.042, 14, 10)],
  nuts: ['#94602f', () => new THREE.BoxGeometry(0.08, 0.11, 0.045)],
  kolouche: ['#d9983f', () => new THREE.CylinderGeometry(0.05, 0.05, 0.022, 16).rotateX(Math.PI / 2)],
  kebab: ['#e0b070', () => new THREE.CapsuleGeometry(0.034, 0.12, 4, 10)],
};

const made = {};
export function foodModel(id) {
  if (!made[id]) {
    const [color, geo] = SHAPE[id];
    made[id] = new THREE.Mesh(geo(), new THREE.MeshStandardMaterial({ color, roughness: 0.75 }));
    made[id].castShadow = true;
  }
  return made[id];
}
