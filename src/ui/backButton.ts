// Android Back (TWA / WebView) and the browser's back button (2026-10-07). Both arrive as a history
// pop. main.ts keeps one guard entry on the history stack, so Back stays inside the game:
//   - an overlay on top (Settings, How to Play, a help or picker panel) closes
//   - during play (city, show, minigame, the bus, the drive, results) it pauses into Settings
//   - band creation steps back to the title screen
//   - at the title or the scrapbook it asks once, and a second Back within 2 s leaves the app
// A decision card (Stop complete) swallows it: it has its own two buttons.
import Phaser from 'phaser';
import { goTo } from './transition';

const PAUSABLE = ['City', 'Rhythm', 'MiniGame', 'Hub', 'Van', 'Results', 'RoutePlan', 'Opening'];

/** The app was hidden or the phone turned sideways mid-show or mid-minigame: open the pause menu over
 *  it, so the player comes back to a paused game and resumes when ready (QA round 4 #3). SceneManager
 *  calls, not ScenePlugin ones: those queue for the next frame, and a hidden page has none. */
export function autoPause(game: Phaser.Game): boolean {
  const mgr = game.scene;
  if (mgr.isActive('Settings') || mgr.isActive('HowToPlay')) return false;
  const top = mgr.getScenes(true).filter((s) => s.scene.key !== 'Transition').pop();
  if (!top || !TIMED.includes(top.scene.key) || top.sys.isPaused()) return false;
  const key = top.scene.key;
  mgr.pause(key);
  mgr.run('Settings', { returnTo: key });
  return true;
}
// QA round 4 #7 (round 4 of the 2026-11-19 sheet): only a show or minigame paused on a tab switch, so the
// story, bus and route screens came back mid-dialogue with no sign the game had stopped. Every
// in-game screen now returns to the Paused card.
const TIMED = PAUSABLE;

export function handleBack(game: Phaser.Game): boolean {
  const mgr = game.scene;
  if (mgr.isActive('HowToPlay')) { (mgr.getScene('HowToPlay') as unknown as { close(): void }).close(); return true; }
  if (mgr.isActive('Settings')) { (mgr.getScene('Settings') as unknown as { resumeGame(): void }).resumeGame(); return true; }
  const top = mgr.getScenes(true).filter((s) => s.scene.key !== 'Transition').pop();
  if (!top) return false;
  // an open panel in the scene on top: the decision card stays, anything else closes
  const panels = top.children.list.filter((o) => o instanceof Phaser.GameObjects.Container && (o as Phaser.GameObjects.Container).depth >= 150) as Phaser.GameObjects.Container[];
  const panel = panels.sort((a, b) => b.depth - a.depth)[0];
  if (panel) {
    if (panel.name === 'stopComplete' || panel.name === 'interruptedShow') return true;
    panel.destroy();
    return true;
  }
  const key = top.scene.key;
  if (key === 'BandCreator' || key === 'Setlist') { goTo(top, 'Title'); return true; }
  if (key === 'Garage') { (top as unknown as { leave(): void }).leave(); return true; }
  if (PAUSABLE.includes(key)) {
    top.scene.launch('Settings', { returnTo: key });
    top.scene.pause();
    return true;
  }
  return false;   // Title, Scrapbook: Back may leave
}
