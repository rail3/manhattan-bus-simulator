// Decoupled collision callback bridge so entities stay free of circular imports
let collisionHandler = () => {};

export function setCollisionHandler(fn) {
  collisionHandler = fn;
}

export function triggerCollisionGameOver(reason, impactMph = 0) {
  collisionHandler(reason, impactMph);
}
