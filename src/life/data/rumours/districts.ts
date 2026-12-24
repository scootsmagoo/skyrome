/**
 * The city's talk, by district (world-life.md §4.9, the CITY VOICE crew). A 'talk' rumour with
 * `districts` is heard only there (rumours.ts districtHere); the others are heard anywhere. Each
 * line is what a citizen of that place would say over a cup, short and a little gossipy. Nothing
 * here names the Pepper Warehouses, a ruler after AD 113, or a main-quest secret (docs/STORY.md).
 */
import { defineLife } from '../../types';

export default defineLife({
  rumours: [
    // ---- the Subura: noise, wine, fire and fuller's lye
    { id: 'rum.districts.subura-lye', kind: 'talk', districts: ['dist-subura'], text: 'It’s the fullers. It gets in the bread. You stop tasting it after a day or two.' },
    { id: 'rum.districts.subura-fire', kind: 'talk', districts: ['dist-subura'], text: 'There was a fire on the Vicus Patricius, four floors of it. They all got out. One woman went back for a tortoise, and she got out as well. The rent’s gone up on what’s left.', period: 'Insula fires and landlord greed in the Subura [P]' },
    { id: 'rum.districts.subura-wine', kind: 'talk', districts: ['dist-subura'], text: 'Don’t have the Falernian on the corner. Have the cheap one. It’s the same jar.' },
    { id: 'rum.districts.subura-fountain', kind: 'talk', districts: ['dist-subura'], text: 'There’s trouble at the fountain over who’s first in the morning. Somebody left her jar there overnight, to keep her place. Somebody else put a fish in it.' },
    // ---- the Forum: the Senate, the courts, the bankers
    { id: 'rum.districts.forum-curia', kind: 'talk', districts: ['dist-forum-romanum'], text: 'The senators were in there from dawn till noon. It was drains, the doorkeeper says. They voted, and then it turned out half of them thought it was the other drain.' },
    { id: 'rum.districts.forum-bankers', kind: 'talk', districts: ['dist-forum-romanum'], text: 'It’s twelve in the hundred at the Basilica, whoever you ask. I went to the one who smiles. It was twelve, and he wanted to know how my mother was.', period: 'Interest rates under Trajan (12% usual) [A]' },
    { id: 'rum.districts.forum-speeches', kind: 'talk', districts: ['dist-forum-romanum'], text: 'There was a man up on the Rostra calling the aediles thieves. He did a good hour. When he got down, somebody had had his dinner.' },
    // ---- the Imperial Fora: marble, workmen and the column
    { id: 'rum.districts.fora-marble', kind: 'talk', districts: ['dist-fora-imperialia'], text: 'My father carted stone for that forum. Eleven years. You can’t walk past it with him. He tells you which ones he brought.' },
    { id: 'rum.districts.fora-column', kind: 'talk', districts: ['dist-fora-imperialia'], text: 'I drink with one of the carvers. He did boats, mostly. He says his best one’s right up near the top, and he’s asked them if they could turn it round.', period: 'Column of Trajan, a spiral frieze of the Dacian wars [A]' },
    { id: 'rum.districts.fora-scaffold', kind: 'talk', districts: ['dist-fora-imperialia'], text: 'Go round by the other side. There was a mallet came down off the Basilica Ulpia, and it missed a man by that much. They asked him for it back.' },
    // ---- the Velia and the upper Sacra Via: money and sneering
    { id: 'rum.districts.velia-house', kind: 'talk', districts: ['dist-velia'], text: 'That big house is shut up. He’s abroad and she’s at Baiae, and there’s only the porter. You should hear it at night. He’s got a flute player in there.', period: 'Shut houses of absent owners on the Velia [P]' },
    { id: 'rum.districts.velia-litters', kind: 'talk', districts: ['dist-velia'], text: 'It’s three times a porter’s money, carrying a litter up here, but you’ve all got to be the same height. A boy I know was a finger short. He put cork in his shoes, and then it rained.' },
    // ---- the amphitheatre valley: blood, lions and sleepless men
    { id: 'rum.districts.vallis-lions', kind: 'talk', districts: ['dist-vallis-colossei'], text: 'They’ve a lion under there that won’t eat. They’ve tried it on beef. There’s a man goes down and sits with it.', period: 'Beast-hunts in the Colosseum; the cost of animals [P]' },
    { id: 'rum.districts.vallis-sleep', kind: 'talk', districts: ['dist-vallis-colossei'], text: 'You can hear them snore at the school, if the wind’s right. I lie there and I think, well, they’ve had a long day.' },
    { id: 'rum.districts.vallis-baths', kind: 'talk', districts: ['dist-vallis-colossei'], text: 'They don’t open the Titus baths till the eighth hour. There’s always some out there by the seventh, with their towels, trying the door.' },
    // ---- the Circus: chariots, dogs and the factions
    { id: 'rum.districts.circus-factions', kind: 'talk', districts: ['dist-circus-maximus'], text: 'Are you Green or Blue? You needn’t tell me. Only don’t go in there and say you don’t mind.', period: 'Circus factions (factiones) [A]' },
    { id: 'rum.districts.circus-dogs', kind: 'talk', districts: ['dist-circus-maximus'], text: 'They let the dogs out at night, behind the starting gates. Big ones, with collars. The grooms go up the ladder first, and then one of them whistles.' },
    { id: 'rum.districts.circus-hilara', kind: 'talk', districts: ['dist-circus-maximus'], gate: { questRunning: 'misc-hilara' }, text: 'There’s dogs behind the starting gates, and one of them’s no stray. A great big Molossian, with a bronze bulla on her neck, like a child’s. I asked a groom whose she was, and he went indoors.', period: 'Stray dog packs near the Circus (Hilara lead) [G]' },
    // ---- the Velabrum and the cattle market: oxen, river and the port
    { id: 'rum.districts.velabrum-oxen', kind: 'talk', districts: ['dist-velabrum-boarium'], text: 'There was an ox walked into a lamp shop last market day. It turned round in there and came out again, and it broke one lamp. The drover broke six.' },
    { id: 'rum.districts.velabrum-amphorae', kind: 'talk', districts: ['dist-velabrum-boarium'], text: 'They’ve counted that oil four times this morning. It’s a hundred and sixty jars, or it’s a hundred and fifty-nine. Nobody can go home.' },
    // ---- the Forum Holitorium and the island: the vegetable market, the healers
    { id: 'rum.districts.holitorium-greens', kind: 'talk', districts: ['dist-forum-holitorium'], text: 'It’s dearer here than in the Subura, but it was in the ground yesterday. Look at that one. The snail’s still on it.' },
    { id: 'rum.districts.holitorium-snake', kind: 'talk', districts: ['dist-forum-holitorium'], text: 'They keep snakes on the island, for the god. My aunt went and slept there with her bad hip, and one got in with her. She said it was no trouble. She said it was cold, poor thing.', period: 'Aesculapius brought to the Tiber island, 293 BC (Livy 10.47) [A]' },
    // ---- the Capitol, the Palatine and the Porta Capena: the high and the far
    { id: 'rum.districts.capitol-geese', kind: 'talk', districts: ['dist-capitolium'], text: 'Once a year they carry a goose about up here in a litter, on a cushion, because of the Gauls. I knew one of the bearers. He said it bites.', period: 'The Capitoline geese (Livy 5.47) [A]' },
    { id: 'rum.districts.palatine-guards', kind: 'talk', districts: ['dist-palatium'], text: 'They’ll ask you what you want, up there. Don’t say you’re only looking. I said I was only looking, and they wanted to know at what.' },
    { id: 'rum.districts.capena-tombs', kind: 'talk', districts: ['dist-porta-capena'], text: 'We’re right by the gate. It’s carts all night, and at dawn it’s funerals. We went to stay with her mother, and neither of us could sleep. There was nothing going past.', period: 'Night carts by day ban (Tabula Heracleensis) [A]' },
  ],
});
