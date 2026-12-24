/**
 * The city's talk, citywide (world-life.md §4.9, the CITY VOICE crew). 'talk' rumours are folk
 * gossip: popina keepers, barbers and citizens pass them on (content/talk.ts rumors()). Nothing
 * here names the Pepper Warehouses, a ruler after AD 113, or a main-quest secret (docs/STORY.md).
 * Real people are mentioned, never speak. Dated by the city's own habits, not by events we invent.
 */
import { defineLife } from '../../types';

export default defineLife({
  rumours: [
    { id: 'rum.city.water-cold', kind: 'talk', text: 'My sister’s across the river, and she’s on the new water now. Four years they’ve had it. She still walks to the old fountain, though, because that’s where everybody is.', period: 'Aqueduct of Trajan, opened 109 [A]' },
    { id: 'rum.city.dacian-gold', kind: 'talk', text: 'There’s so much of that Dacian gold about that the changers at the Basilica won’t give you full weight for it. My brother-in-law was paid in it, and he’s furious.', period: 'Dacian war booty in circulation after 106 [P]' },
    { id: 'rum.city.eastern-king', kind: 'talk', text: 'It’s all about who’s to be king in Armenia. The man next door’s had his cloak made for it already, and they haven’t even called him up, so he’s wearing it to the baths.', period: 'Parthian succession disputes, 111–113 [A]', weight: 0.6 },
    { id: 'rum.city.bread-dear', kind: 'talk', text: 'Is it me, or are the loaves smaller? It’s the same price, two asses, but I held it up against yesterday’s, and my wife said the same.' },
    { id: 'rum.city.bath-tip', kind: 'talk', text: 'Watch your things at the Titus baths. Somebody walked off in my brother-in-law’s cloak, and his shoes as well, and he had to stop in there till it was dark enough to go home.', weight: 0.5, period: 'Cloakroom theft in the public baths [A, Rome]; the Titus bath stories [G]' },
    { id: 'rum.city.dogs-tiber', kind: 'talk', text: 'There’s dogs loose on the Campus again, eleven or twelve of them. Go round by the road, and if you do meet them, don’t run.' },
    { id: 'rum.city.fire-lamps', kind: 'talk', text: 'There were two houses burned in the Subura last winter, and both times it was somebody with a lamp on the bed. We’ve put ours on a hook.', period: 'Fires from lamps in insulae (vigiles reports) [P]' },
    { id: 'rum.city.vigiles-night', kind: 'talk', text: 'The watch had us all up at midnight to see if we’d got water on the landing. And we had, a big jar of it, and one of them fell over it.' },
    { id: 'rum.city.grain-ships', kind: 'talk', text: 'There’s three grain ships in at Ostia, and nine more behind, so bread ought to come down. They’re taking on anybody with a back. My cousin’s gone.', period: 'Ostia grain trade under the Emperor’s charity [P]' },
    { id: 'rum.city.sun-clock', kind: 'talk', text: 'Don’t go by the sundial at the Saepta. It’s been an hour out since they cleaned it. I was an hour late for a funeral.' },
    { id: 'rum.city.theatre-stolen', kind: 'talk', text: 'Did you hear, one of the actors was robbed, on the steps in the Velabrum? They had his purse and his mask, and they caught the thief the same night, because he’d gone out in it.', weight: 0.7 },
    { id: 'rum.city.summer-heat', kind: 'talk', text: 'It’s going to be a hot one this year. My father says so, and he’s generally right, he goes by the ants.' },
    { id: 'rum.city.patron-word', kind: 'talk', text: 'There’s a man on our stairs who gets three sesterces a time for clapping, whenever his patron reads his poem out. It’s in twelve books. They’ve done nine.', weight: 0.4, period: 'Patronage and clientela in the late Republic and under Trajan [P]' },
  ],
});
