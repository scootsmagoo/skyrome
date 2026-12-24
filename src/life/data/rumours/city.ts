/**
 * The city's talk, citywide (world-life.md §4.9, the CITY VOICE crew). 'talk' rumours are folk
 * gossip: popina keepers, barbers and citizens pass them on (content/talk.ts rumors()). Nothing
 * here names the Pepper Warehouses, a ruler after AD 113, or a main-quest secret (docs/STORY.md).
 * Real people are mentioned, never speak. Dated by the city's own habits, not by events we invent.
 */
import { defineLife } from '../../types';

export default defineLife({
  rumours: [
    { id: 'rum.city.water-cold', kind: 'talk', text: 'My sister’s across the river, and she’s on the new water. Four years they’ve had it. She still goes to the old fountain, because that’s where everybody is.', period: 'Aqueduct of Trajan, opened 109 [A]' },
    { id: 'rum.city.dacian-gold', kind: 'talk', text: 'They’ve got Dacian gold at the Basilica, and the changers won’t give full weight for it. There’s too much about, they say. I said, I’ve not seen any.', period: 'Dacian war booty in circulation after 106 [P]' },
    { id: 'rum.city.eastern-king', kind: 'talk', text: 'It’s about who’s to be king in Armenia, this war. The man next door’s had his cloak made for it. They’ve not called him up yet. He wears it to the baths.', period: 'Parthian succession disputes, 111–113 [A]', weight: 0.6 },
    { id: 'rum.city.bread-dear', kind: 'talk', text: 'Bread’s the same price, only it’s smaller. I took mine back to show him, and he said that one had been sat on.' },
    { id: 'rum.city.bath-tip', kind: 'talk', text: 'Watch your things at the Titus baths. Somebody went home in my brother-in-law’s cloak, and he had to stop in there till dark. He says he’s never been so clean.', weight: 0.5, period: 'Cloakroom theft in the public baths [A, Rome]; the Titus bath stories [G]' },
    { id: 'rum.city.dogs-tiber', kind: 'talk', text: 'There’s dogs loose on the Campus again, eleven or twelve of them. Don’t run. My nephew ran.' },
    { id: 'rum.city.fire-lamps', kind: 'talk', text: 'There were two houses burned in the Subura last winter, and both times it was a lamp on a bed. My wife’s put ours out on the landing. I go to bed by feel.', period: 'Fires from lamps in insulae (vigiles reports) [P]' },
    { id: 'rum.city.vigiles-night', kind: 'talk', text: 'The watch had us up at midnight to see if we’d got water on the landing. We had. One of them fell over it.' },
    { id: 'rum.city.grain-ships', kind: 'talk', text: 'There’s three grain ships in at Ostia this week, and nine more behind. They want anybody with a back. My cousin’s been. He has to be helped with his sandals.', period: 'Ostia grain trade under the Emperor’s charity [P]' },
    { id: 'rum.city.sun-clock', kind: 'talk', text: 'The sundial by the Saepta’s an hour out. It’s been out since they cleaned it. I’ve missed two dinners.' },
    { id: 'rum.city.theatre-stolen', kind: 'talk', text: 'One of the actors got robbed on the steps in the Velabrum, purse and mask and all. They had the thief the same night. He was wearing it.', weight: 0.7 },
    { id: 'rum.city.summer-heat', kind: 'talk', text: 'It’ll be a hot one this year. My father says so. He said so last year, and we had the stove lit in July.' },
    { id: 'rum.city.patron-word', kind: 'talk', text: 'There’s a man on our stairs gets three sesterces a time for clapping, when his patron reads his poem out. He’s been to nine. It’s in twelve books.', weight: 0.4, period: 'Patronage and clientela in the late Republic and under Trajan [P]' },
  ],
});
