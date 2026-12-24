import { createMaterials } from '../world/Materials.js';
import { CityBuilder } from '../world/CityBuilder.js';
import { Props } from '../world/Props.js';
import { Sky } from '../world/Sky.js';
import { Ocean } from '../world/Ocean.js';
import { Forest } from '../world/Forest.js';
import { RoadNetwork } from '../world/RoadNetwork.js';
import { PhysicsWorld } from '../physics/PhysicsWorld.js';

/**
 * The static world: materials, collision, city geometry, props, road graph, sky and ocean.
 * Also owns the time of day.
 */
export class World {
  constructor(engine, settings) {
    this.engine = engine;
    this.settings = settings;
    this.physics = new PhysicsWorld();
    this.roads = new RoadNetwork();
    this.hours = 20.4;
    this.daySpeed = 1 / 60; // game hours per real second (24 min day)
    this.time = 0;
  }

  async build(displayFont, onProgress) {
    const { scene, renderer } = this.engine;
    const q = this.settings.preset;
    this.mats = createMaterials(displayFont, q);
    this.props = new Props(this.mats, this.physics);
    this.city = new CityBuilder(this.mats, this.physics, this.props);
    await this.city.build(scene, (p) => onProgress(p * 0.85));
    this.forest = new Forest(this.mats, this.physics, this.props);
    this.forest.build(scene);
    this.props.build(scene, q);
    onProgress(0.9);
    this.sky = new Sky(scene, renderer);
    for (const k in this.mats.sky) this.mats.sky[k].value = this.sky.uniforms[k].value;
    this.ocean = new Ocean(scene);
    this.applyQuality();
    onProgress(0.95);
  }

  applyQuality() {
    const q = this.settings.preset;
    this.sky.setQuality(q);
    this.city.setShadows(q);
    this.props.setShadows(q.shadows);
    this.forest.setShadows(q.shadows);
    this.props.dirty = true;
  }

  get night() {
    return this.sky.night;
  }

  update(dt, focus, camPos, advanceClock = true) {
    this.time += dt;
    if (advanceClock) this.hours = (this.hours + dt * this.daySpeed) % 24;
    const q = this.settings.preset;
    this.sky.update(dt, this.hours, focus, this.time, this.engine.camera);
    this.mats.setNight(this.sky.night);
    this.ocean.update(dt, this.time, this.sky, this.engine.camera.position.x);
    this.city.update(dt, this.time, camPos.x, camPos.z, q);
    this.props.update(dt, camPos.x, camPos.z, q);
    this.forest.update(this.engine.camera, q, this.sky, this.time);
    this.engine.renderer.toneMappingExposure = this.sky.exposure();
  }
}
