// Characters page: 3D characters (VRM). Import, list, delete; the built-in Seeker 3D is always there.
import { saveModel, loadModels, deleteModel, loadAnimation } from '../engine/store.js';
import { checkModelFile, starterModel, disposeVrm } from '../engine/models.js';

const $ = id => document.getElementById(id);
export const SHOT_3D_ID = 'shot-3d-1';
const newModelId = () => 'model-' + crypto.randomUUID();

export async function initModelsPanel({ getDb }) {
  let models = [starterModel()];
  const status = text => { $('model-status').textContent = text; };

  function render() {
    $('models').replaceChildren(...models.map(model => {
      const item = document.createElement('li');
      item.dataset.model = model.id;
      const name = document.createElement('span');
      name.textContent = model.name + (model.starter ? ' (built in)' : '');
      item.append(name);
      if (!model.starter) {
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.dataset.deleteModel = model.id;
        remove.textContent = 'Delete';
        remove.addEventListener('click', () => remove3d(model));
        item.append(remove);
      }
      return item;
    }));
  }

  async function remove3d(model) {
    const db = getDb();
    if (db) {
      const shot = await loadAnimation(db, SHOT_3D_ID).catch(() => null);
      if (shot && shot.cast.some(member => member.rigId === model.id)) {
        status(model.name + ' is in your 3D shot. Remove them from the shot in Animate first.');
        return;
      }
      await deleteModel(db, model.id).catch(() => {});
    }
    models = models.filter(m => m.id !== model.id);
    status(model.name + ' was deleted.');
    render();
  }

  $('import-model').addEventListener('change', async () => {
    const file = $('import-model').files?.[0];
    $('import-model').value = '';
    if (!file) return;
    status('Opening the 3D character…');
    try {
      const { name, vrm } = await checkModelFile(file);
      disposeVrm(vrm);
      const model = { id: newModelId(), name, file: new Blob([file], { type: 'model/gltf-binary' }), size: file.size };
      const db = getDb();
      if (db) await saveModel(db, model);
      models.push(model);
      render();
      status(name + ' was added. Use them in the 3D shot on the Animate page.');
    } catch (error) {
      status(error.message);
    }
  });

  const db = getDb();
  if (db) models = [models[0], ...(await loadModels(db).catch(() => []))];
  render();
}
