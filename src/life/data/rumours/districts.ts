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
    { id: 'rum.districts.subura-lye', kind: 'talk', districts: ['dist-subura'], text: 'That’s the fullers, that smell. It’s worse when the wind’s from there. You do get used to it, they tell me.' },
    { id: 'rum.districts.subura-fire', kind: 'talk', districts: ['dist-subura'], text: 'There was a fire on the Vicus Patricius, four floors of it, and they all got out, thank goodness. One woman went back in for her tortoise. She’s all right. They both are.', period: 'Insula fires and landlord greed in the Subura [P]' },
    { id: 'rum.districts.subura-wine', kind: 'talk', districts: ['dist-subura'], text: 'Don’t pay for the Falernian on the corner. It’s the same as the cheap one, my husband’s watched him pour it.' },
    { id: 'rum.districts.subura-fountain', kind: 'talk', districts: ['dist-subura'], text: 'There’s been trouble at the fountain over who’s first in the morning. Somebody left her jar there overnight to keep her place, and somebody else put a fish in it, and now nobody’s speaking.' },
    // ---- the Forum: the Senate, the courts, the bankers
    { id: 'rum.districts.forum-curia', kind: 'talk', districts: ['dist-forum-romanum'], text: 'The senators were in there from dawn till noon. It was drains, the doorkeeper says. They had a vote on it, and they’ve got to have another one tomorrow.' },
    { id: 'rum.districts.forum-bankers', kind: 'talk', districts: ['dist-forum-romanum'], text: 'It’s twelve in the hundred at the Basilica, whichever of them you go to. I tried five.', period: 'Interest rates under Trajan (12% usual) [A]' },
    { id: 'rum.districts.forum-speeches', kind: 'talk', districts: ['dist-forum-romanum'], text: 'There was a man up on the Rostra calling the aediles thieves. He went on for an hour, and he had quite a crowd, and then it rained.' },
    // ---- the Imperial Fora: marble, workmen and the column
    { id: 'rum.districts.fora-marble', kind: 'talk', districts: ['dist-fora-imperialia'], text: 'My father carted stone for that forum. Eleven years. He can’t walk past without showing you which ones he brought, so it takes all morning.' },
    { id: 'rum.districts.fora-column', kind: 'talk', districts: ['dist-fora-imperialia'], text: 'I know one of the carvers. He did boats, mostly. He says there’s a very good one of his right near the top, and he’s been up on the library roof to try and see it.', period: 'Column of Trajan, a spiral frieze of the Dacian wars [A]' },
    { id: 'rum.districts.fora-scaffold', kind: 'talk', districts: ['dist-fora-imperialia'], text: 'I’d go round by the other side, if I were you. There was a mallet came down off the Basilica Ulpia the other day, and it only just missed a man.' },
    // ---- the Velia and the upper Sacra Via: money and sneering
    { id: 'rum.districts.velia-house', kind: 'talk', districts: ['dist-velia'], text: 'That big house has been shut up since the winter. He’s abroad and she’s at Baiae, and the porter’s having the time of his life in there, you can hear the flute from the road.', period: 'Shut houses of absent owners on the Velia [P]' },
    { id: 'rum.districts.velia-litters', kind: 'talk', districts: ['dist-velia'], text: 'It’s good money, carrying a litter up here, but they want you all the same height. My nephew was a finger short, and he put cork in his sandals, and he’d have got away with it if it hadn’t been wet.' },
    // ---- the amphitheatre valley: blood, lions and sleepless men
    { id: 'rum.districts.vallis-lions', kind: 'talk', districts: ['dist-vallis-colossei'], text: 'They’ve got a lion under there that’s off its food. There’s a man goes down and sits with it. My sister does his washing.', period: 'Beast-hunts in the Colosseum; the cost of animals [P]' },
    { id: 'rum.districts.vallis-sleep', kind: 'talk', districts: ['dist-vallis-colossei'], text: 'You can hear them all snoring in the school at night, if the wind’s right. Forty of them. I don’t mind it, I find it’s company.' },
    { id: 'rum.districts.vallis-baths', kind: 'talk', districts: ['dist-vallis-colossei'], text: 'The Titus baths don’t open till the eighth hour. There’s always some out there by the seventh, with their towels.' },
    // ---- the Circus: chariots, dogs and the factions
    { id: 'rum.districts.circus-factions', kind: 'talk', districts: ['dist-circus-maximus'], text: 'Are you Green or Blue? I’m only asking because if you’re Blue I wouldn’t go in there for your dinner.', period: 'Circus factions (factiones) [A]' },
    { id: 'rum.districts.circus-dogs', kind: 'talk', districts: ['dist-circus-maximus'], text: 'They let the dogs loose at night, behind the starting gates. Great big ones, with collars on. The grooms won’t go down there themselves after dark.' },
    { id: 'rum.districts.circus-hilara', kind: 'talk', districts: ['dist-circus-maximus'], gate: { questRunning: 'misc-hilara' }, text: 'There’s dogs behind the starting gates, and one of them’s no stray. A great big Molossian, with a bronze bulla on her neck, like a child’s. I asked a groom whose she was, and he went indoors.', period: 'Stray dog packs near the Circus (Hilara lead) [G]' },
    // ---- the Velabrum and the cattle market: oxen, river and the port
    { id: 'rum.districts.velabrum-oxen', kind: 'talk', districts: ['dist-velabrum-boarium'], text: 'An ox walked into the lamp shop, last market day! It just walked in! And it turned round in there, ever so carefully, and it came out again, and it had only broken the one.' },
    { id: 'rum.districts.velabrum-amphorae', kind: 'talk', districts: ['dist-velabrum-boarium'], text: 'They’ve been counting that oil since breakfast. One of them says a hundred and sixty jars, and the other says a hundred and fifty-nine, and they won’t let anybody go home.' },
    // ---- the Forum Holitorium and the island: the vegetable market, the healers
    { id: 'rum.districts.holitorium-greens', kind: 'talk', districts: ['dist-forum-holitorium'], text: 'It’s a bit dearer here than the Subura, but it was in the ground yesterday. Come late, if you don’t mind what you get.' },
    { id: 'rum.districts.holitorium-snake', kind: 'talk', districts: ['dist-forum-holitorium'], text: 'My aunt slept on the island, with her hip, at the temple. They do have snakes, you know, they’re the god’s. One got in with her, and she said it was no trouble at all.', period: 'Aesculapius brought to the Tiber island, 293 BC (Livy 10.47) [A]' },
    // ---- the Capitol, the Palatine and the Porta Capena: the high and the far
    { id: 'rum.districts.capitol-geese', kind: 'talk', districts: ['dist-capitolium'], text: 'They carry one of the geese round in a litter, once a year, on a cushion. It’s for what they did about the Gauls. I took the children last time, and they loved it.', period: 'The Capitoline geese (Livy 5.47) [A]' },
    { id: 'rum.districts.palatine-guards', kind: 'talk', districts: ['dist-palatium'], text: 'They’ll stop you, up there, and ask what you want. Have something ready. I said I was only looking, and I was there till supper.' },
    { id: 'rum.districts.capena-tombs', kind: 'talk', districts: ['dist-porta-capena'], text: 'We’re right by the gate, so it’s carts all night, and then at dawn it’s the funerals going out. We’ve asked for a room at the back.', period: 'Night carts by day ban (Tabula Heracleensis) [A]' },
  ],
});
