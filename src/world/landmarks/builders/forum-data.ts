/**
 * Data for the Forum Romanum / Velia builders: the paved forum square, the road corridors left
 * open in it for the city module, and the texts of the inscriptions the player can read (spot ids
 * of kind 'inscription'). Pure data and geometry, no Three.js.
 *
 * Inscription confidence: [A] the text survives (CIL), [B] attested in substance (coins, ancient
 * authors), [C] a plausible reconstruction for the game. Never present [C] texts as fact in the codex.
 * `conf` and `note` are for us: the player is shown the Latin and the English and nothing else.
 */
import { LANDMARK_BY_ID, ROADS } from '../../../data/atlas';

export type P2 = [number, number];

/**
 * The paved Forum in atlas REAL metres, one simple polygon: the square from the Rostra and the
 * temples under the Capitol (W) to the Basilica Paulli (N) and the steps of the Basilica Iulia (S),
 * the Comitium in front of the Curia and the Carcer, the lower Forum round the temples of Divus
 * Iulius, Castor and Vesta, the Regia and the Spring of Juturna up to the Fornix Fabianus, and the
 * Forum mouths of the Vicus Tuscus (to the Horrea Agrippiana and Domitian's vestibule) and of the
 * Vicus Iugarius (round the Servilian basin). Built by the miliarium-aureum builder (the world
 * origin, so local = real × 0.6). The city module should not pave streets inside it
 * (`forumPavedArea()`): the streets crossing it get their basalt strips here.
 */
export const FORUM_PLAZA: P2[] = [
  [12.5, -50.5], // Concord, N end of its front
  [10.5, -60.5], // Carcer, front S corner
  [21, -70.5], // Carcer, front E corner
  [44, -70], // Comitium, N edge (clear of the Forum of Caesar)
  [87, -58.5], // Curia, W side, back
  [68.5, -41], // Curia, front W corner
  [80, -26], // Curia, front S corner
  [92.5, -17], // Basilica Aemilia, W corner
  [176, 38], // Basilica Aemilia, E corner
  [198, 47], // beyond the Basilica Aemilia's E end
  [205, 70],
  [206, 88], // past the Fornix Fabianus
  [212, 111], // Atrium Vestae, N side
  [170, 92.7], // Atrium Vestae, front N corner (the built front, set back)
  [148, 140], // Atrium Vestae, front S corner
  [112, 140], // behind Juturna and Castor
  [114.7, 160.1], // Domitian's vestibule, front E corner
  [85.5, 147.1], // Domitian's vestibule, front W corner
  [75.3, 169.9], // Domitian's vestibule, W side
  [44.4, 154.4], // Horrea Agrippiana, front W corner
  [33.8, 127.2], // Divus Augustus, front E corner
  [70.2, 108.9], // Basilica Iulia, back E corner
  [90.3, 63.7], // Basilica Iulia, E corner
  [-2, 22.6], // Basilica Iulia, W corner
  [-22.1, 67.9], // Basilica Iulia, back W corner
  [-34, 62], // beyond the Servilian basin
  [-28.3, 42.9], // Saturn, back E corner
  [-5, 9.7], // Saturn, front E corner
  [-23, -3], // Saturn, front W corner
  [-19.5, -19], // Vespasian, front N corner
  [-10.5, -12.5], // Concord, S end of its front
];

/** The paved Forum (atlas real metres) for other modules: streets and city blocks stay out of it. */
export function forumPavedArea(): P2[] {
  return FORUM_PLAZA.map(([x, z]) => [x, z]);
}

/**
 * Streets that cross the square keep their own paving (city module): their corridors are cut out
 * of the plaza (atlas road id, extra margin in metres).
 */
export const PLAZA_ROAD_GAPS: { id: string; margin: number }[] = [
  { id: 'via-sacra', margin: 0.1 },
  { id: 'argiletum', margin: 0.1 },
  { id: 'clivus-capitolinus', margin: 0.1 },
  { id: 'vicus-iugarius', margin: 0.1 },
  { id: 'vicus-tuscus', margin: 0.1 },
  { id: 'clivus-argentarius', margin: 0.1 },
  { id: 'via-nova', margin: 0.1 },
  { id: 'clivus-palatinus', margin: 0.1 },
];

/** A polyline buffered to a closed polygon (mitred joins, flat caps), half width `hw`. Pure. */
export function bufferPolyline(pts: readonly (readonly [number, number])[], hw: number): P2[] {
  if (pts.length < 2) return [];
  const n = pts.length;
  const left: P2[] = [];
  const right: P2[] = [];
  const dirs: P2[] = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = pts[i + 1][0] - pts[i][0];
    const dz = pts[i + 1][1] - pts[i][1];
    const l = Math.hypot(dx, dz) || 1;
    dirs.push([dx / l, dz / l]);
  }
  for (let i = 0; i < n; i++) {
    const a = dirs[Math.max(0, i - 1)];
    const b = dirs[Math.min(n - 2, i)];
    // left normal of a direction (dx, dz) is (dz, −dx); average for a mitre, clamp the length
    let nx = a[1] + b[1];
    let nz = -a[0] - b[0];
    const l = Math.hypot(nx, nz) || 1;
    nx /= l;
    nz /= l;
    const cos = nx * b[1] + nz * -b[0];
    const k = hw / Math.max(0.35, cos);
    left.push([pts[i][0] + nx * k, pts[i][1] + nz * k]);
    right.push([pts[i][0] - nx * k, pts[i][1] - nz * k]);
  }
  return [...left, ...right.reverse()];
}

/** Road corridors cut out of the plaza, in atlas real metres. */
export function plazaRoadGaps(): P2[][] {
  const out: P2[][] = [];
  for (const g of PLAZA_ROAD_GAPS) {
    const r = ROADS.find((x) => x.id === g.id);
    if (!r) continue;
    out.push(bufferPolyline(r.points, r.width / 2 + g.margin));
  }
  return out;
}

/**
 * The parts of a polyline inside a polygon, as sub-polylines (sampled every `step` metres; the
 * ends are cut where the polyline crosses the outline, to within `step`). Pure.
 */
export function clipPolyline(pts: readonly (readonly [number, number])[], poly: readonly P2[], step = 0.5): P2[][] {
  const out: P2[][] = [];
  let cur: P2[] = [];
  const flush = () => {
    if (cur.length >= 2) out.push(cur);
    cur = [];
  };
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step));
    for (let k = i === 0 ? 0 : 1; k <= n; k++) {
      const t = k / n;
      const q: P2 = [ax + (bx - ax) * t, az + (bz - az) * t];
      if (pointInPolygon(q[0], q[1], poly)) {
        // keep only the polyline's own corners and the run ends (straight runs need no samples)
        if (cur.length >= 2) {
          const [px, pz] = cur[cur.length - 2];
          const [mx, mz] = cur[cur.length - 1];
          const cross = (mx - px) * (q[1] - pz) - (mz - pz) * (q[0] - px);
          if (Math.abs(cross) < 1e-6) cur[cur.length - 1] = q;
          else cur.push(q);
        } else cur.push(q);
      } else flush();
    }
  }
  flush();
  return out;
}

/** Basalt corridors of the streets crossing the plaza: each road clipped to the plaza and buffered (real metres). */
export function plazaRoadStrips(plaza: readonly P2[] = FORUM_PLAZA): P2[][] {
  const out: P2[][] = [];
  for (const g of PLAZA_ROAD_GAPS) {
    const r = ROADS.find((x) => x.id === g.id);
    if (!r) continue;
    for (const run of clipPolyline(r.points, plaza)) {
      // extend each run end by half the road width so the strip meets the plaza edge square-on
      const [a, b2] = [run[0], run[1]];
      const [c, d] = [run[run.length - 2], run[run.length - 1]];
      const la = Math.hypot(b2[0] - a[0], b2[1] - a[1]) || 1;
      const ld = Math.hypot(d[0] - c[0], d[1] - c[1]) || 1;
      const e = 0.5;
      const ext: P2[] = [[a[0] - ((b2[0] - a[0]) / la) * e, a[1] - ((b2[1] - a[1]) / la) * e], ...run.slice(1, -1), [d[0] + ((d[0] - c[0]) / ld) * e, d[1] + ((d[1] - c[1]) / ld) * e]];
      out.push(bufferPolyline(ext, r.width / 2 + g.margin));
    }
  }
  return out;
}

/** Signed area (positive = counter-clockwise in x/z as listed). */
export function polygonArea(p: readonly P2[]): number {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const [x0, z0] = p[i];
    const [x1, z1] = p[(i + 1) % p.length];
    a += x0 * z1 - x1 * z0;
  }
  return a / 2;
}

/** True when no two non-adjacent edges of the polygon cross. */
export function isSimplePolygon(p: readonly P2[]): boolean {
  const n = p.length;
  const cross = (a: P2, b: P2, c: P2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  for (let i = 0; i < n; i++) {
    const a = p[i];
    const b = p[(i + 1) % n];
    for (let j = i + 1; j < n; j++) {
      if (Math.abs(i - j) <= 1 || (i === 0 && j === n - 1)) continue;
      const c = p[j];
      const d = p[(j + 1) % n];
      const d1 = cross(a, b, c);
      const d2 = cross(a, b, d);
      const d3 = cross(c, d, a);
      const d4 = cross(c, d, b);
      if (d1 * d2 < 0 && d3 * d4 < 0) return false;
    }
  }
  return true;
}

/** Point in polygon (even-odd). */
export function pointInPolygon(x: number, z: number, p: readonly P2[]): boolean {
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, zi] = p[i];
    const [xj, zj] = p[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Atlas centre of a landmark (real metres). */
export function centerOf(id: string): P2 {
  const lm = LANDMARK_BY_ID[id];
  return [lm.center[0], lm.center[1]];
}

// ---------------------------------------------------------------- inscriptions

export interface InscriptionText {
  /** The lines as carved (latinize() adds interpuncts and V for U). */
  latin: string[];
  english: string;
  conf: 'A' | 'B' | 'C';
  note?: string;
}

/** Texts by spot id (spots of kind 'inscription' carry these ids). */
export const FORUM_INSCRIPTIONS: Record<string, InscriptionText> = {
  'miliarium-aureum': {
    latin: ['Imp Caesar Divi F Augustus', 'Curator Viarum'],
    english: 'Imperator Caesar Augustus, son of the Divine, curator of the roads.',
    conf: 'C',
    note: 'Augustus set the milestone up as curator viarum (20 BC); what it said is unknown (atlas FLAG). The list of cities is a modern conjecture and is not shown.',
  },
  'rostra-duilius': {
    latin: ['Rem Navebos Marid Consol', 'Primos Ceset Copiasque', 'Clasesque Navales Primos', 'Ornavet Paravetque'],
    english: 'As consul he was the first to do a deed at sea with ships, and the first to fit out and train crews and fleets.',
    conf: 'A',
    note: 'One sentence, about Gaius Duilius, from the elogium on the Columna Rostrata (CIL VI 1300, an early imperial re-cutting in archaising Latin).',
  },
  'curia-julia': {
    latin: ['Senatus'],
    english: 'The Senate.',
    conf: 'C',
    note: 'A label for the Senate House; the façade inscription of Domitian\'s restoration is lost.',
  },
  'temple-saturn': {
    latin: ['L Plancus L F Cos Imp Iter De Manib'],
    english: 'Lucius Plancus, son of Lucius, consul, twice hailed imperator, built this from the spoils of war.',
    conf: 'A',
    note: 'CIL VI 1316, a stone found in the Forum below the Capitol. Plancus rebuilt the temple from war booty after 42 BC (his epitaph at Gaeta, CIL X 6087, says so too).',
  },
  'temple-vespasian-titus': {
    latin: ['Divo Vespasiano Augusto S P Q R'],
    english: 'To the Divine Vespasian Augustus, the Senate and People of Rome.',
    conf: 'B',
    note: 'The surviving architrave adds a Severan restoration line, which is later and not shown.',
  },
  'temple-concord': {
    latin: ['Concordiae Augustae'],
    english: 'To Augustan Concord.',
    conf: 'C',
    note: 'Tiberius rededicated the temple to Concordia Augusta in AD 10 in his own and his dead brother Drusus\' names.',
  },
  'temple-castor-pollux': {
    latin: ['Ti Caesar Augusti F Divi N et Nero Claudius Drusus Germanicus'],
    english: 'Tiberius Caesar, son of Augustus, grandson of the Divine, and Nero Claudius Drusus Germanicus.',
    conf: 'C',
    note: 'Suetonius (Tib. 20): Tiberius dedicated the temple of Castor and Pollux in AD 6 in his own and his brother\'s name. Wording reconstructed.',
  },
  'temple-divus-julius': {
    latin: ['Divo Iulio'],
    english: 'To the Divine Julius.',
    conf: 'B',
    note: 'Octavian\'s coins show DIVO IVL on the architrave.',
  },
  'temple-divus-augustus': {
    latin: ['Divo Augusto'],
    english: 'To the Divine Augustus.',
    conf: 'C',
  },
  'basilica-aemilia-lucius': {
    latin: ['L Caesari Augusti F Divi N', 'Principi Iuventutis Cos Desig', 'Cum Esset Ann Nat XIIII Aug', 'Senatus'],
    english: 'To Lucius Caesar, son of Augustus, grandson of the Divine, Prince of the Youth, consul-designate at the age of fourteen, an augur: the Senate.',
    conf: 'A',
    note: 'CIL VI 36908, from the Porticus of Gaius and Lucius in front of the Basilica Aemilia.',
  },
  'arch-augustus': {
    latin: ['Senatus Populusque Romanus', 'Imp Caesari Aug Cos XI Tr Pot VI', 'Civib et Sign Milit', 'A Part Recup'],
    english: 'The Senate and People of Rome to Imperator Caesar Augustus, eleven times consul, in his sixth year of tribunician power, for the citizens and military standards recovered from the Parthians.',
    conf: 'C',
    note: 'The stone is lost. The wording is the legend on the coins that show the arch (18–17 BC, RIC I² Augustus 131); which arch carried which text is debated.',
  },
  'arch-tiberius': {
    latin: ['Ti Caesari Divi Augusti F Augusto', 'Ob Signa cum Varo Amissa', 'Ductu Germanici Auspiciis Tiberi Recepta'],
    english: 'To Tiberius Caesar Augustus, son of the Divine Augustus, for the standards lost with Varus, recovered under the command of Germanicus and the auspices of Tiberius.',
    conf: 'B',
    note: 'After Tacitus, Annals 2.41; the surviving fragments are too small to restore the exact text.',
  },
  'fornix-fabianus': {
    latin: ['Q Fabius Q F Maxsumus', 'Aed Cur Rest'],
    english: 'Quintus Fabius Maximus, son of Quintus, curule aedile, restored it.',
    conf: 'A',
    note: 'CIL VI 1303–1304 (the 57 BC restoration by the grandson of the builder).',
  },
  'arch-titus': {
    latin: ['Senatus', 'Populusque Romanus', 'Divo Tito Divi Vespasiani F', 'Vespasiano Augusto'],
    english: 'The Senate and People of Rome to the Divine Titus Vespasianus Augustus, son of the Divine Vespasian.',
    conf: 'A',
    note: 'CIL VI 945, on the attic facing the amphitheatre.',
  },
  'arch-titus-spoils': {
    latin: [],
    english: 'Relief: soldiers crowned with laurel carry the spoils of the Temple at Jerusalem, the seven-branched lampstand, the table and the silver trumpets, through a triumphal arch.',
    conf: 'A',
  },
  'arch-titus-triumph': {
    latin: [],
    english: 'Relief: Titus in his four-horse chariot, crowned by Victory, led by Roma; lictors with fasces walk ahead.',
    conf: 'A',
  },
  'carcer-tullianum': {
    latin: ['C Vibius C F Rufinus M Cocceius Nerva Cos', 'Ex S C'],
    english: 'Gaius Vibius Rufinus, son of Gaius, and Marcus Cocceius Nerva, consuls, by decree of the Senate.',
    conf: 'A',
    note: 'CIL VI 1539, on the travertine façade.',
  },
  tabularium: {
    latin: ['Q Lutatius Q F Q N Catulus Cos', 'Substructionem et Tabularium', 'De S S Faciundum Coeravit Eidemque Probavit'],
    english: 'Quintus Lutatius Catulus, son of Quintus, grandson of Quintus, consul, had the substructure and the record office built by decree of the Senate, and approved the work.',
    conf: 'A',
    note: 'CIL VI 1314 (78 BC).',
  },
  'lacus-curtius-naevius': {
    latin: ['L Naevius L F', 'Surdinus Pr'],
    english: 'Lucius Naevius Surdinus, son of Lucius, praetor, paved this.',
    conf: 'A',
    note: 'CIL VI 37068, bronze letters set in the travertine paving (Augustan). The same man’s other stone, CIL VI 1468, on the back of the Curtius relief, says which praetor: inter civis et peregrinos.',
  },
  'lacus-juturnae-puteal': {
    latin: ['M Barbatius Pollio Aed Cur', 'Iuturnai Sacrum Rest'],
    english: 'Marcus Barbatius Pollio, curule aedile, restored this, sacred to Juturna.',
    conf: 'A',
    note: 'CIL VI 36807, on the marble well-head of the spring.',
  },
  'regia-fasti': {
    latin: ['Fasti Consulares', 'L Iunius M F Brutus', 'L Tarquinius Egeri F Collatinus', 'P Valerius Vol F Poplicola'],
    english: 'The list of consuls: Lucius Junius Brutus, Lucius Tarquinius Collatinus, Publius Valerius Poplicola…',
    conf: 'C',
    note: 'The Augustan Fasti were inscribed on the Regia or on the Arch of Augustus (debated).',
  },
  'lapis-niger': {
    latin: ['Quoi Hon', 'Sakros Es', 'Ed Sord'],
    english: 'There’s a pillar under the black stones, so old that nobody can read most of it. The part that they can read is a curse on whoever moves it.',
    conf: 'A',
    note: 'CIL I² 1, the Forum cippus, fragmentary. Buried under the black paving long before 113: known only by tradition, so the player reads the legend, not the stone.',
  },
  'forum-statue-base': {
    latin: ['Senatus Populusque Romanus', 'Ob Merita'],
    english: 'The Senate and People of Rome, for his merits.',
    conf: 'C',
    note: 'A generic honorific formula for the statue bases round the square.',
  },
  'arch-augustus-fasti': {
    latin: ['Fasti Triumphales', 'Romulus Martis F Rex', 'De Caeninensibus', 'K Mart'],
    english: 'The list of triumphs: Romulus, son of Mars, king, over the Caeninenses, on the Kalends of March.',
    conf: 'B',
    note: 'The first entry of the Fasti Triumphales (Fasti Capitolini). That they were carved on the Parthian Arch is a modern hypothesis.',
  },
  'acta-diurna': {
    latin: ['Acta Diurna', 'A D V Id Mai', 'Lemuria Aedes Clausae', 'Cras Imp Traianus Columnam', 'in Foro Suo Dedicabit'],
    english: 'The Daily Acts. The 11th of May. Lemuria: the temples are shut. Tomorrow the Emperor Trajan dedicates the Column in his Forum.',
    conf: 'C',
    note: 'The board and its wording are the game\'s. The dedication of the Column in 113 is attested [A] (Fasti Ostienses, with the rededication of the Temple of Venus Genetrix on 12 May [A]), but its exact day is uncertain, some place it on 18 May, so a dedication tomorrow is the game\'s choice [C]. Temples shut on the Lemuria (9, 11, 13 May): Ovid, Fasti 5.485–6 [A].',
  },
  'tabernae-aemiliae-notice': {
    latin: ['Canis Molossa Nomine Hilara', 'Aberravit A D VIII Id Mai', 'Qui Eam Reduxerit Ad Tonstrinam Cinnami', 'In Tabernis Basilicae Paulli', 'Accipiet HS XX'],
    english: 'A Molossian bitch named Hilara went astray on the 8th of May. Whoever brings her back to the barber\'s shop of Cinnamus in the shops of the Basilica Paulli will receive 20 sesterces.',
    conf: 'C',
    note: 'CONTENT.md T10 (a rad-vicus seed).',
  },
  'basilica-iulia-lampoon': {
    latin: ['Columna Scalas Habet', 'Quanti Locatur'],
    english: '“The Column’s got stairs in it. How much is it to rent?”',
    conf: 'C',
    note: 'CONTENT.md T5 (prop-lampoon); the whole of it is content/texts.ts t5-lampoon; the vigiles wash it off at dusk.',
  },
  'castor-loculi-plaque': {
    latin: ['Loculi Depositorum'],
    english: 'Deposit vaults.',
    conf: 'C',
    note: 'CONTENT.md sign list (castor-loculi door). Deposits in temple vaults: Juvenal 14.260–2 (later); the plaque is the game\'s.',
  },
  'basilica-iulia-tabula-lusoria': {
    latin: [],
    english: 'Gaming boards, scratched in the steps: squares inside squares, a wheel with eight spokes, and three rows of twelve. You can see which one’s been sat on most.',
    conf: 'A',
  },
  'porticus-margaritaria': {
    latin: ['Porticus Margaritaria'],
    english: 'The Pearl-Sellers\' Arcade.',
    conf: 'C',
    note: 'Which excavated building carried this name is debated (Horrea Vespasiani?).',
  },
  'atrium-vestae-statue': {
    latin: ['Virgini Vestali Maximae', 'Ob Merita'],
    english: 'To the Chief Vestal Virgin, for her merits.',
    conf: 'C',
    note: 'Most surviving Vestal statue bases are 3rd century; a few honours in 113 are a guess.',
  },
};
