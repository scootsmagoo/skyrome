/**
 * What the player can do in the Forum: the Forum builders hand their spots to the running game
 * through `game.interactions` (the public extension point), once the services exist.
 *
 *  - 'inscription' spots → "Read": the Latin as carved, an English translation and the confidence
 *    grade of the text ([A] survives, [B] attested in substance, [C] the game's own) in the book
 *    reader (`FORUM_INSCRIPTIONS`). Interaction ids are `forum:read:<spot id>`.
 *  - 'vista' spots → "Look": a line of what the view shows (`FORUM_LOOKS`), as a subtitle.
 *  - 'shrine' and 'door' spots with a text in `FORUM_LOOKS` → "Honour" / "Look inside": a line of
 *    flavour. Doors the quest team needs (the Castor strongroom, the aerarium, the Carcer…) keep
 *    their spot ids: a quest registers its own interactable at the spot (`game.landmarks`) and
 *    sets `FORUM_LOOKS` aside by id, or disables this one with `game.interactions.remove`.
 *
 * Builders work in LOCAL space; the spots are converted to world space with the placement
 * buildLandmarks() uses. Everything is a no-op without a running game (unit tests), and nothing is
 * created per frame.
 */
import * as THREE from 'three';
import type { Game, System } from '../../../core/Game';
import { bearingToRotationY } from '../../../core/math';
import { latinize } from '../../../arch/common/inscription';
import type { LandmarkContext, Spot } from '../types';
import { FORUM_INSCRIPTIONS, type InscriptionText } from './forum-data';

// ---------------------------------------------------------------- texts

/** What the reader sees about a confidence grade. */
export const CONFIDENCE: Record<InscriptionText['conf'], string> = {
  A: '[A] The text survives, on the stone or in the ancient sources.',
  B: '[B] Attested in substance: the wording is reconstructed.',
  C: '[C] The game\'s own wording: no ancient text is known.',
};

/** Titles of the readable things whose spot id is not a landmark's id. */
const TITLES: Record<string, string> = {
  'rostra-duilius': 'Column of Duilius',
  'forum-statue-base': 'Honorific statue base',
  'arch-augustus-fasti': 'Fasti Triumphales',
  'arch-titus-spoils': 'Relief of the spoils of Jerusalem',
  'arch-titus-triumph': 'Relief of the triumph of Titus',
  'lacus-curtius-naevius': 'Bronze letters of Naevius',
  'lacus-juturnae-puteal': 'Well-head of Juturna',
  'regia-fasti': 'Fasti Consulares',
  'lapis-niger': 'The Black Stone',
  'acta-diurna': 'Acta Diurna',
  'tabernae-aemiliae-notice': 'Notice on a pier of the Basilica Paulli',
  'basilica-iulia-lampoon': 'Chalk on the step',
  'basilica-iulia-tabula-lusoria': 'Gaming boards on the steps',
  'castor-loculi-plaque': 'Plaque of the deposit vaults',
  'atrium-vestae-statue': 'Statue base of a Vestal',
  'basilica-aemilia-lucius': 'Dedication to Lucius Caesar',
  'porticus-margaritaria': 'Sign of the Pearl-Sellers\' Arcade',
};

/** The title and the book text of a readable spot, or null when the id has no text. Pure. */
export function readable(id: string, landmarkName?: string): { title: string; text: string } | null {
  const t = FORUM_INSCRIPTIONS[id];
  if (!t) return null;
  const latin = t.latin.length ? `${t.latin.map((l) => latinize(l)).join(' / ')}\n\n` : '';
  const note = t.note ? `\n\n${t.note}` : '';
  return { title: TITLES[id] ?? landmarkName ?? id, text: `${latin}*${t.english}*\n\n${CONFIDENCE[t.conf]}${note}` };
}

export interface Look {
  verb: string;
  label: string;
  line: string;
}

/** Vistas, shrines and doors the player can look at, by spot id. */
export const FORUM_LOOKS: Record<string, Look> = {
  // vistas
  'rostra-vista': { verb: 'Look', label: 'From the Rostra', line: 'You can see the whole square from up here. The square can see you as well. Two people have stopped, in case you’re going to say something.' },
  'equus-domitiani-site': { verb: 'Look', label: 'The empty paving', line: 'Domitian’s horse stood here, with Domitian on it. The Senate had it pulled down. The new paving’s whiter than the rest, so you can still see where it was.' },
  'tabularium-gallery-vista': { verb: 'Look', label: 'The Tabularium gallery', line: 'You can see the Forum through the arches, a long way down. Somebody very small has dropped something, and is picking it up.' },
  'dei-consentes-vista': { verb: 'Look', label: 'The Twelve Gods', line: 'Six gods and six goddesses, in gilded bronze. They’re all looking at the Forum. The one on the end’s looking at you.' },
  'castor-tribunal-vista': { verb: 'Look', label: 'From the podium of Castor', line: 'People make speeches from up here as well. You can see down the Forum, and a good way up the Sacra Via.' },
  'colossus-sol': { verb: 'Look', label: 'The Colossus', line: 'A hundred and twenty feet of bronze. Zenodorus made him for Nero. Then there wasn’t a Nero, so Vespasian gave him rays, and now he’s the Sun.' },
  'velia-vista': { verb: 'Look', label: 'The Velia', line: 'The street goes down to the Forum from here. Behind you there’s the Arch of Titus, on the top of the hill.' },
  'arch-titus-vista': { verb: 'Look', label: 'The Arch of Titus', line: 'You can see the Forum through the arch. This is the way that every triumph goes. This morning it’s a man with a handcart.' },
  'summa-sacra-via-vista': { verb: 'Look', label: 'The top of the Sacra Via', line: 'The top of the Sacra Via. There’s the arch, and then there’s the Sun, a hundred and twenty feet of him.' },
  // shrines
  'umbilicus-urbis': { verb: 'Honour', label: 'The Navel of the City', line: 'This is the middle of the city. The roads are measured from the gilded one, over there. Everything else is measured from here.' },
  mundus: { verb: 'Look', label: 'The mundus', line: 'There’s a stone on it. They take it off three days a year, and then the dead can come up. It’s on.' },
  volcanal: { verb: 'Honour', label: 'The Volcanal', line: 'Vulcan’s altar. It’s older than the Forum. In August they throw live fish on the fire for him.' },
  'lacus-curtius': { verb: 'Honour', label: 'The Lacus Curtius', line: 'There was a hole here that nobody could fill. Marcus Curtius rode into it in all his armour, and it closed. People throw a coin in for the Emperor’s health.' },
  'shrine-venus-cloacina': { verb: 'Honour', label: 'Venus Cloacina', line: 'Venus of the drain. The great drain’s right underneath. People leave myrtle for her.' },
  'lacus-servilius': { verb: 'Look', label: 'The Servilian basin', line: 'There’s a bronze hydra in the basin, and it spits. In Sulla’s time this is where they put the heads.' },
  'janus-geminus': { verb: 'Look', label: 'The Temple of Janus', line: 'The doors are open. They’re open whenever Rome’s at war, so somebody oils the hinges about once in a hundred years.' },
  'puteal-libonis': { verb: 'Look', label: 'The Puteal Libonis', line: 'Lightning hit the ground here, so they built a wall round the place. The moneylenders meet beside it. They say it won’t strike twice.' },
  'signum-vortumni': { verb: 'Honour', label: 'Vortumnus', line: 'Vortumnus, who looks after the seasons. He’s got fruit, and somebody’s hung a wreath on his arm.' },
  'divus-iulius-altar': { verb: 'Honour', label: 'The altar of Divus Julius', line: 'They burned Caesar’s body on this spot. People still leave flowers. Some of them are from today.' },
  'curia-victory-altar': { verb: 'Honour', label: 'The Altar of Victory', line: 'Every senator burns a pinch of incense here before he sits down. It’s a long time before you can see the far wall.' },
  'porticus-dei-consentes': { verb: 'Honour', label: 'The Twelve Gods', line: 'All twelve of them, in gilded bronze. You do them all at once, so that nobody’s left out.' },
  'temple-vesta-fire': { verb: 'Honour', label: 'The sacred fire', line: 'The fire’s in there. You can smell the smoke. It isn’t supposed to go out, ever.' },
  'regia-ancilia': { verb: 'Look', label: 'The shields of Mars', line: 'The shields of Mars. One of them fell from heaven. Numa had eleven more made just like it, so that nobody could steal the right one. Nobody’s been sure since.' },
  'lacus-juturnae': { verb: 'Honour', label: 'The Spring of Juturna', line: 'Juturna’s spring. Castor and Pollux watered their horses here, after they’d won a battle for Rome.' },
  'temple-jupiter-stator': { verb: 'Honour', label: 'Jupiter Stator', line: 'Jupiter who makes you stay. The Romans were running away, and Romulus prayed here, and they stopped.' },
  'horrea-agrippiana-genius': { verb: 'Honour', label: 'The Genius of the warehouse', line: 'The spirit of the warehouse. The men leave him bread, and he keeps the moths off. It’s about half and half.' },
  // doors
  // ('castor-strongroom' is a way in now: src/world/interiors/named/castor.ts, the door of the deposit vaults)
  'castor-weights-office': { verb: 'Look inside', label: 'The standard weights', line: 'The proper weights are kept in here. If you think your grocer’s cheating, this is where you find out by how much.' },
  'aerarium-door': { verb: 'Look inside', label: 'The Aerarium', line: 'The money of the Roman people’s in there, and the laws, on bronze. It’s a thick door.' },
  'carcer-door': { verb: 'Look inside', label: 'The Tullianum', line: 'The prison. Jugurtha died in there, and so did Vercingetorix, and the men who were in it with Catiline.' },
  'tabularium-door': { verb: 'Look inside', label: 'The Tabularium', line: 'Every treaty and every decree, on bronze, on shelves. A man inside is looking for one of them.' },
  'atrium-vestae-door': { verb: 'Look inside', label: 'House of the Vestals', line: 'The Vestals live in here. There’s a long courtyard, with pools, and statues of the ones who came before.' },
  'regia-door': { verb: 'Look inside', label: 'The Regia', line: 'It was the king’s house once. Now it’s the chief priest’s office. The chief priest’s the Emperor, so he isn’t often in.' },
  'statio-cohortium-urbanarum': { verb: 'Look inside', label: 'Station of the Urban Cohorts', line: 'The Urban Cohorts keep the peace in the city. Four of them are in there keeping out of the wind.' },
  'palatine-ramp-gate': { verb: 'Look', label: 'The ramp to the Palace', line: 'This goes up to the palace. The Praetorians want to know what you want, and then they want to know why.' },
  'curia-julia': { verb: 'Look inside', label: 'The Senate House', line: 'The Senate’s in there. There are three wide steps down each side, and they sit on those, and they bring a cushion.' },
  'velia-vestibule-gate': { verb: 'Look', label: 'The vestibule of the Golden House', line: 'Nero’s front hall. It’s a garden now, and anybody can walk about in it.' },
  'cloaca-maxima-grate': { verb: 'Look', label: 'The Cloaca Maxima', line: 'The great drain. You can hear it. There’s a warm sort of smell.' },
  'cloaca-grate-aemiliae': { verb: 'Look', label: 'A drain of the Cloaca', line: 'A drain. It goes under the street, and it comes out in the Tiber. There’s an onion in it.' },
};

// ---------------------------------------------------------------- queue

interface Pending {
  items: { id: string; p: THREE.Vector3; verb: string; label: string; act: (g: Game) => void }[];
  system: ForumInteractionSystem | null;
}

const pending = new WeakMap<object, Pending>();

function live(game: Game | undefined): Game | null {
  return game && typeof (game as { addSystem?: unknown }).addSystem === 'function' && game.scene ? game : null;
}

function queue(game: Game): Pending {
  let q = pending.get(game);
  if (!q) {
    q = { items: [], system: null };
    pending.set(game, q);
  }
  if (!q.system) {
    q.system = new ForumInteractionSystem(game, q);
    game.addSystem(q.system);
  }
  return q;
}

/** Local → world placement of a landmark (the one buildLandmarks applies). */
function placement(ctx: Pick<LandmarkContext, 'game' | 'lm' | 'S'>): { m: THREE.Matrix4; rotY: number } {
  const { lm, S } = ctx;
  const gx = lm.center[0] * S;
  const gz = lm.center[1] * S;
  const hm = ctx.game.heightmap;
  const y = hm ? hm.heightAt(gx, gz) : 0;
  const rotY = bearingToRotationY(lm.rotation);
  return { m: new THREE.Matrix4().makeRotationY(rotY).setPosition(gx, y, gz), rotY };
}

/**
 * Hand a landmark's LOCAL spots to the game: a "Read" for each inscription with a text, a "Look" or
 * "Honour" for each vista, shrine and door with a line of flavour. The thing sits about a metre
 * ahead of the spot and 1.4 m up, so it is in front of the reader's eyes.
 */
export function forumInteractions(ctx: LandmarkContext, spots: readonly Spot[]) {
  const game = live(ctx.game);
  if (!game) return;
  const { m, rotY } = placement(ctx);
  let q: Pending | null = null;
  for (const s of spots) {
    let item: Pending['items'][number] | null = null;
    const at = () => {
      const h = (s.heading ?? 0) + rotY;
      return s.position.clone().applyMatrix4(m).add(new THREE.Vector3(Math.sin(h), 1.4, Math.cos(h)));
    };
    if (s.kind === 'inscription') {
      const r = readable(s.id, ctx.lm.name);
      if (r) item = { id: `forum:read:${s.id}`, p: at(), verb: 'Read', label: r.title, act: (g) => g.ui?.openBook({ title: r.title, kind: 'tablet', text: r.text }) };
    } else if (s.kind === 'vista' || s.kind === 'shrine' || s.kind === 'door') {
      const l = FORUM_LOOKS[s.id];
      if (l) item = { id: `forum:look:${s.id}`, p: at(), verb: l.verb, label: l.label, act: (g) => g.ui?.subtitle(l.line, undefined, 9000) };
    }
    if (!item) continue;
    q ??= queue(game);
    q.items.push(item);
  }
}

class ForumInteractionSystem implements System {
  readonly name = 'forum-interactions';
  readonly priority = 94;
  private frames = 0;

  constructor(
    private readonly game: Game,
    private readonly q: Pending,
  ) {}

  lateUpdate() {
    const { game, q } = this;
    // Two frames, so a burst of landmark builds finishes queueing before the first flush.
    if (++this.frames < 2) return;
    if (q.items.length && game.interactions) {
      for (const r of q.items) {
        game.interactions.add({
          id: r.id,
          position: () => r.p,
          reach: 3.2,
          verb: () => r.verb,
          label: () => r.label,
          interact: r.act,
        });
      }
      q.items.length = 0;
    }
    // Stay registered only while something still waits for the interaction service.
    if (!q.items.length || this.frames > 36_000) {
      game.removeSystem(this);
      q.system = null;
    }
  }
}
