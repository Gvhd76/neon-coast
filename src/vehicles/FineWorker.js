// Builds the finely modelled car bodies away from the game's own thread (half a second each, and a
// good deal more on a phone). Asked for a model's name, it answers with the arrays of its parts:
// corners that are the same welded together, which makes them a quarter of the size.
import { buildFine } from './VehicleModels.js';
import { packSkin } from './FineData.js';

self.onmessage = (e) => {
  const { model } = e.data;
  try {
    const { parts, rest, buffers } = packSkin(buildFine(model));
    self.postMessage({ model, parts, rest }, buffers);
  } catch (err) {
    self.postMessage({ model, error: String(err) });
  }
};
