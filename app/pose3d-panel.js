// Animate page, 3D shot only: pose presets, the drag axis and "Animate on twos".
import { POSES, FACES } from '../engine/poses3d.js';
import { applyPose, setOnTwos, setSwap } from '../engine/edit.js';
import { frameTime } from '../engine/timeline.js';

const $ = id => document.getElementById(id);
export const AXIS_LABELS = { z: 'Bend', y: 'Twist', x: 'Turn' };

export function initPose3dPanel(studio, { setPlaying }) {
  const box = $('pose-presets');
  box.replaceChildren(...Object.entries(POSES).map(([name, pose]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.pose = name;
    button.textContent = pose.label;
    return button;
  }));
  // The character being posed: the one whose key is selected, else the first.
  const target = () => {
    const track = studio.selection?.kind === 'key' ? studio.selection.track : null;
    return track && track !== 'camera' ? track.cast : 0;
  };
  for (const button of box.querySelectorAll('[data-pose]')) {
    button.addEventListener('click', () => {
      setPlaying(false);
      studio.edit(a => applyPose(a, target(), button.dataset.pose, frameTime(studio.frame, a.fps)));
    });
  }
  $('on-twos').addEventListener('change', () => studio.edit(a => setOnTwos(a, $('on-twos').checked)));

  return {
    show(on) { $('pose3d').hidden = !on; },
    refresh() { $('on-twos').checked = !!studio.anim.onTwos; },
    axis: () => $('bone-axis').value || 'z',
    controls: () => [$('on-twos'), $('bone-axis'), ...box.querySelectorAll('[data-pose]')],
    // The Face picker for a selected 3D key; "(automatic)" leaves the face neutral.
    faceSelect(castIndex, key) {
      const select = document.createElement('select');
      select.dataset.face = '';
      select.setAttribute('aria-label', 'Face');
      for (const name of ['', ...FACES]) {
        const option = document.createElement('option');
        option.value = name;
        option.textContent = name ? name[0].toUpperCase() + name.slice(1) : '(automatic)';
        select.append(option);
      }
      select.value = key.pose.swaps?.face ?? '';
      select.disabled = !!studio.exporting;
      select.addEventListener('change', () => studio.edit(a => setSwap(a, castIndex, 'face', select.value || null, key.t)));
      const label = document.createElement('label');
      label.className = 'swap-picker';
      label.append('Face ', select);
      return label;
    }
  };
}
