/* Missions: optional jobs in free drive, handed out by a small cast. The jobs are data (DATA below) and
   a step engine runs them. Steps that need a missing plug-in make the mission unavailable. A plug-in
   finishes an event step (on-foot talks, orbit docking) with MOD.by.missions.event('talk:priya'). */
(() => {
const RED = 0xe8111c, PINK = 0xff4650;
const CAST = {
  gary: { name: 'Gary', coat: 0x2b2e38, skin: 0xefbb94, hair: 0x5a3a20, kind: 'boss', style: 0 },
  priya: { name: 'Priya', coat: 0x2f7f9f, skin: 0xb97a50, hair: 0x1c1512, kind: 'glasses', style: 1 },
  skip: { name: 'Skip', coat: 0xf26a1b, shirt: 0xf26a1b, skin: 0xd79a6c, hair: 0xe6b04a, kind: 'shades', style: 2 },
  lou: { name: 'Nana Lou', coat: 0xc95a92, skin: 0xf2c8a6, hair: 0xd2d2d6, kind: 'bun', style: 3 },
  kevin: { name: 'Kevin', kind: 'drone' },
};
const RANKS = [[0, 'Parking Attendant'], [800, 'Valet'], [2500, 'Test Driver'], [6000, 'Stunt Double'], [12000, 'Chief Vibes Officer'], [25000, 'Legend of the Car Park']];
// face: optional point to aim at when the car is placed at the start
// {f, d}: a point on the track, f = 0..1 round the loop, d = meters to the left of the centre line.
// {x, z}: a world point. Every marker is checked on the ground by the test script.
const on = (f, d = 0) => ({ f, d });
const DATA = [
  { id: 'soup', name: 'Soup Run', track: 'proving', who: 'gary', icon: 'cup', par: 70, needs: [], start: on(0.05),
    intro: [['gary', 'Soup. For the diner. Nobody has ever done soup this fast.'], ['priya', 'Please do not spill the soup.']],
    steps: [{ t: 'deliver', at: on(0.12), r: 9, secs: 70, label: 'Soup to the diner, no spills', say: ['priya', 'Gentle. Gentle. GENTLE.'] }],
    win: ['gary', 'Five stars! The soup is still warm!'], lose: 'Soup on the seats. Priya is not happy.' },
  { id: 'birds', name: 'Bird Shoo', track: 'proving', who: 'gary', icon: 'flag', par: 50, needs: [], start: on(0.2),
    intro: [['gary', 'Birds on the runway. They must be scared off.'], ['priya', 'Scared is not a legal term. Just go fast.']],
    steps: [{ t: 'hold', min: 25, secs: 5, label: 'Go fast to scare the birds', say: ['gary', 'WHOOSH is the sound birds fear.'] },
      { t: 'reach', at: on(0.3), r: 10, minSpeed: 30, label: 'Finish the runway at 30 m/s' }],
    win: ['gary', 'The birds have left. Also the runway.'], lose: 'The birds are back. They sent a card.' },
  { id: 'canyon', name: 'Canyon Jump', track: 'proving', who: 'skip', icon: 'star', par: 40, needs: [], start: on(0.42),
    intro: [['skip', 'Hoverboards do not jump canyons. Cars do. Watch.']],
    steps: [{ t: 'jump', min: 55, label: 'Jump at least 55 m', say: ['priya', 'Off the ramp. Not off the fence.'] },
      { t: 'reach', at: on(0.47), r: 10, label: 'Park on the far side' }],
    win: ['skip', 'That was a jump. I am still faster.'], lose: 'The canyon wins this round.' },
  { id: 'pancake', name: 'Pancake Loop', track: 'proving', who: 'skip', icon: 'star', par: 30, needs: [], start: on(0.6),
    intro: [['skip', 'Flip the car once, then land it like a pancake.']],
    steps: [{ t: 'air', secs: 2, label: 'Stay in the air for 2 s' },
      { t: 'trick', what: 'flip', n: 1, label: 'Add one flip and land' }],
    win: ['skip', 'A flip. I can do two, but I am not showing off.'], lose: 'Landed on the roof. Nobody saw.' },
  { id: 'lunch', name: 'Park the Lunch Cart', track: 'proving', who: 'gary', icon: 'cup', par: 60, needs: [], start: on(0.74),
    intro: [['gary', 'Lunch cart. Moving. Park next to it. Easy.']],
    steps: [{ t: 'park', at: on(0.8), R: 12, w: 0.35, r: 6, secs: 3, label: 'Park by the moving lunch cart' }],
    win: ['gary', 'Parked! The cart says thank you.'], lose: 'The cart has left. It is faster than you.' },
  { id: 'kevin', name: 'Kevin Needs a Lift', track: 'proving', who: 'kevin', icon: 'drone', par: 60, needs: [], start: on(0.9),
    intro: [['kevin', 'Kevin here. Follow me. I know a route.']],
    steps: [{ t: 'drone', secs: 20, dist: 30, speed: 12, label: 'Follow Kevin for 20 s' }],
    win: ['kevin', 'Kevin is proud of you. Kevin is a drone.'], lose: 'Kevin lost you. Kevin waited. Kevin is patient.' },
  { id: 'toys', name: 'Toy Clean-Up', track: 'proving', who: 'gary', icon: 'star', par: 60, needs: ['toys'], start: on(0.95),
    intro: [['gary', 'The toy wall is in the way. Smash it. Smash ten things.']],
    steps: [{ t: 'smash', n: 10, label: 'Smash 10 things' }],
    win: ['gary', 'Ten smashes! Legal said nothing.'], lose: 'Only some toys were smashed. Gary is sad.' },
  { id: 'jetloo', name: 'Jet Toilet Drag', track: 'proving', who: 'skip', icon: 'flag', par: 30, needs: [], start: on(0.3, 4),
    intro: [['skip', 'My jet-powered toilet wants a race. Do not cry.']],
    steps: [{ t: 'race', to: on(0.4, 0), r: 9, secs: 30, label: 'Beat the jet toilet to the line' }],
    win: ['skip', 'You beat the toilet. Nobody beats the toilet.'], lose: 'The toilet won. It was very loud.' },
  { id: 'hug', name: 'Priya Needs a Hug', track: 'proving', who: 'priya', icon: 'star', par: 60, needs: ['walk'], start: on(0.55, -6),
    intro: [['priya', 'I need to talk to you. In person. Get out, please.']],
    steps: [{ t: 'reach', at: on(0.56, -6), r: 8, label: 'Park next to Priya' },
      { t: 'onfoot', at: on(0.56, -6), r: 6, label: 'Get out and talk to Priya' }],
    win: ['priya', 'Thank you. The brakes are fine. Mostly.'], lose: 'Priya went back inside. The brakes are fine.' },
  { id: 'pizza', name: 'Pizza at 200 mph', track: 'proving', who: 'lou', icon: 'cup', par: 45, needs: [], start: on(0.1, -3),
    intro: [['lou', 'Hello dear. One pizza, please. I need it at 200 miles an hour.']],
    steps: [{ t: 'hold', min: 88, secs: 2, label: 'Reach 200 mph and hold it' },
      { t: 'reach', at: on(0.2, -3), r: 12, label: 'Deliver to Nana Lou' }],
    win: ['lou', 'Still warm, dear. You are a good driver.'], lose: 'The pizza is cold. Nana Lou is not impressed.' },
  { id: 'coffee', name: 'Penthouse Coffee', track: 'city', who: 'gary', icon: 'cup', par: 60, needs: [], start: on(0.1),
    intro: [['gary', 'The penthouse wants coffee. Hot, not spilled. Go.']],
    steps: [{ t: 'deliver', at: on(0.2), r: 9, secs: 60, label: 'Coffee to the penthouse, no spills' }],
    win: ['gary', 'The coffee is in the penthouse! The penthouse cheers.'], lose: 'The coffee is on the floor. The floor is not a fan.' },
  { id: 'wall', name: 'Wall Audition', track: 'city', who: 'priya', icon: 'flag', par: 40, needs: [], start: { x: -297, z: 70 }, face: { x: -297, z: -26 },
    intro: [['priya', 'Drive on the wall for four seconds. Do not fall off.']],
    steps: [{ t: 'wall', secs: 4, label: 'Drive along the wall for 4 s' }],
    win: ['priya', 'Four seconds. Your tires are very brave.'], lose: 'The wall was not a road. Priya noted it.' },
  { id: 'kevinc', name: 'Kevin Gets Lost', track: 'city', who: 'kevin', icon: 'drone', par: 70, needs: [], start: on(0.6),
    intro: [['kevin', 'Kevin knows a shortcut through the neon. Follow.']],
    steps: [{ t: 'drone', secs: 25, dist: 30, speed: 10, label: 'Follow Kevin for 25 s' }],
    win: ['kevin', 'The shortcut was real. Kevin is proud.'], lose: 'Kevin got lost. Kevin is still a little lost.' },
  { id: 'hover', name: 'Hover Over the Shop', track: 'city', who: 'priya', icon: 'star', par: 50, needs: [], trim: 'lift', start: on(0.82),
    intro: [['priya', 'Hover above the pizza shop. Hold still for six seconds.']],
    steps: [{ t: 'reach', at: on(0.82), r: 9, minH: 8, label: 'Fly up above the pizza shop' },
      { t: 'hover', at: on(0.82), r: 9, minH: 8, secs: 6, label: 'Hover still for 6 s' }],
    win: ['priya', 'Hovering! The shop owner says he saw nothing.'], lose: 'The hover was not still enough. Priya is sweating.' },
  { id: 'selfie', name: 'Selfie at the Edge', track: 'coast', who: 'gary', icon: 'star', par: 40, needs: [], start: on(0.1),
    intro: [['gary', 'The edge of the cliff. The best selfie spot in the world.']],
    steps: [{ t: 'reach', at: on(0.13), r: 10, label: 'Stop at the cliff edge' }],
    win: ['gary', 'Perfect selfie. The phone is on fire but the picture is great.'], lose: 'The cliff is not a selfie. Try higher.' },
  { id: 'drivethru', name: 'Hype Drive-Thru', track: 'coast', who: 'gary', icon: 'flag', par: 80, needs: [], start: on(0.4),
    intro: [['gary', 'Three drive-thru windows. Visit all three. Be legendary.']],
    steps: [{ t: 'reach', at: on(0.45), r: 10, label: 'Window one' }, { t: 'reach', at: on(0.5), r: 10, label: 'Window two' },
      { t: 'reach', at: on(0.55), r: 10, label: 'Window three' }],
    win: ['gary', 'Three windows! The drive-thru manager asked us to leave.'], lose: 'Missed a window. The sandwich is cold.' },
  { id: 'boss', name: 'Fetch the Boss', track: 'laguna', who: 'gary', icon: 'cup', par: 150, needs: [], start: on(0.1),
    intro: [['gary', 'I am at the summit. Bring me the soup. Gently.']],
    steps: [{ t: 'deliver', at: on(0.72), r: 10, secs: 150, label: 'Fetch Gary from the summit, gently' }],
    win: ['gary', 'I was not even worried. I was a little worried.'], lose: 'Gary is still at the summit. He is waving.' },
  { id: 'hype', name: 'Gary Says Go Faster', track: 'laguna', who: 'gary', icon: 'flag', par: 45, needs: [], start: on(0.55),
    intro: [['gary', 'Faster! I believe in you! Keep it above 35 meters a second!']],
    steps: [{ t: 'hold', min: 35, secs: 8, label: 'Hold 35 m/s for 8 s' }],
    win: ['gary', 'You are a natural! The investors will never know.'], lose: 'Too slow. Gary is disappointed, but he is still hyped.' },
  { id: 'inspect', name: 'Priya Inspects the Forest', track: 'spa', who: 'priya', icon: 'star', par: 100, needs: [], start: on(0.2),
    intro: [['priya', 'Inspection time. Checkpoints, a wall, and no crying.']],
    steps: [{ t: 'reach', at: on(0.25), r: 10, label: 'Checkpoint one' }, { t: 'hold', min: 20, secs: 2, label: 'Brakes check at 20 m/s' },
      { t: 'reach', at: on(0.3), r: 10, label: 'Checkpoint two' }],
    win: ['priya', 'The forest passed inspection. The forest is relieved.'], lose: 'The inspection stopped. The forest is confused.' },
  { id: 'forestfly', name: 'Forest Fly', track: 'spa', who: 'skip', icon: 'star', par: 45, needs: [], trim: 'lift', start: on(0.5),
    intro: [['skip', 'Fly over the trees. Rockets only. Sorry, everyone else.']],
    steps: [{ t: 'reach', at: on(0.5), r: 9, minH: 10, label: 'Climb 10 m above the trees' },
      { t: 'hover', at: on(0.5), r: 9, minH: 10, secs: 5, label: 'Hover over the trees for 5 s' }],
    win: ['skip', 'Flying! Okay, you can fly. I can fly better.'], lose: 'Back on the ground. The trees are still there.' },
  { id: 'hairpins', name: 'Hairpin Ballet', track: 'pass', who: 'priya', icon: 'flag', par: 110, needs: [], start: on(0.1),
    intro: [['priya', 'Four hairpins. Smooth. Like a ballet, but with brakes.']],
    steps: [{ t: 'reach', at: on(0.2), r: 9, label: 'Hairpin one' }, { t: 'reach', at: on(0.3), r: 9, label: 'Hairpin two' },
      { t: 'reach', at: on(0.4), r: 9, label: 'Hairpin three' }, { t: 'reach', at: on(0.5), r: 9, label: 'Hairpin four' }],
    win: ['priya', 'Beautiful. I cried a little. That is normal.'], lose: 'The hairpins won. Priya is holding her clipboard.' },
  { id: 'drop', name: 'The Big Drop', track: 'pass', who: 'skip', icon: 'star', par: 50, needs: [], start: on(0.65),
    intro: [['skip', 'Drop off the mountain. Land on the pad. I dare you.']],
    steps: [{ t: 'air', secs: 3, label: 'Stay in the air for 3 s' }, { t: 'reach', at: on(0.72), r: 8, label: 'Drive onto the landing pad' }],
    win: ['skip', 'That was a big drop. My hoverboard is jealous.'], lose: 'The pad is a suggestion. You missed it.' },
  { id: 'hop', name: 'Five Times the Hop', track: 'moon', who: 'gary', icon: 'star', par: 30, needs: [], start: on(0.15),
    intro: [['gary', 'Moon gravity! Jumps are five times longer. Use that.']],
    steps: [{ t: 'jump', min: 120, label: 'Jump at least 120 m' }],
    win: ['gary', 'A jump on the moon! Tell the moon thank you.'], lose: 'Short hop. The moon is not impressed.' },
  { id: 'golf', name: 'Moon Golf', track: 'moon', who: 'gary', icon: 'cup', par: 70, needs: [], start: on(0.5),
    intro: [['gary', 'Giant ball. Giant hole. Hit it with your car.']],
    steps: [{ t: 'jump', min: 40, label: 'Launch at least 40 m' }, { t: 'land', at: on(0.56), r: 8, maxV: 12, label: 'Land on the giant ball' }],
    win: ['gary', 'Hole in one! The ball is still rolling. Probably.'], lose: 'The ball is still in the crater. Sorry, ball.' },
  { id: 'moonkevin', name: 'Kevin in Low Gravity', track: 'moon', who: 'kevin', icon: 'drone', par: 60, needs: [], start: on(0.8),
    intro: [['kevin', 'Kevin likes the moon. Kevin floats here. Follow.']],
    steps: [{ t: 'drone', secs: 15, dist: 30, speed: 8, label: 'Follow Kevin for 15 s' }],
    win: ['kevin', 'Kevin floated the whole way. Kevin is very happy.'], lose: 'Kevin floated off without you.' },
  { id: 'sandwich', name: 'Sandwich to Orbit', track: 'moon', who: 'gary', icon: 'cup', par: 120, needs: ['space'], start: on(0.3),
    intro: [['gary', 'An astronaut left a sandwich in orbit. Bring it back.']],
    steps: [{ t: 'orbit', event: 'orbit', label: 'Reach orbit' }, { t: 'orbit', event: 'dock', label: 'Dock at the station' }],
    win: ['gary', 'The sandwich is back. The astronaut says thanks.'], lose: 'The sandwich is still in orbit. It is fine.' },
  { id: 'spacesnap', name: 'Selfie at the Edge of Space', track: 'moon', who: 'lou', icon: 'star', par: 90, needs: ['space'], start: on(0.6),
    intro: [['lou', 'Dear, take a picture of the edge of space for my fridge.']],
    steps: [{ t: 'orbit', event: 'selfie', label: 'Climb to orbit (hold Space), press K, then Save PNG or Copy' }],
    win: ['lou', 'Lovely! The fridge is very proud.'], lose: 'The picture was blurry. Try again, dear.' },
  // Playground Island: eight stunt jobs, then two in space
  { id: 'volcano', name: 'Volcano Leap', track: 'island', who: 'skip', icon: 'go', par: 60, needs: [], start: on(0.27), face: on(0.30),
    intro: [['skip', 'The volcano has a ramp. The ramp has a problem. Go anyway.']],
    steps: [{ t: 'jump', min: 60, label: 'Launch off the volcano ramp, 60 m' }],
    win: ['skip', 'Sixty meters off a volcano. The volcano is unimpressed.'], lose: 'The ramp was not impressed either.' },
  { id: 'piershark', name: 'Pier Jump Over the Pirate Ship', track: 'island', who: 'skip', icon: 'go', par: 50, needs: [], start: { x: -215, z: 520 }, face: { x: -215, z: 560 },
    intro: [['skip', 'The pirate ship is parked under the pier. Jump over the pirate ship.']],
    steps: [{ t: 'jump', min: 45, label: 'Jump off the end of the pier, 45 m' }],
    win: ['skip', 'Over the pirate ship. The pirate is waving.'], lose: 'The pirate ship is still there. It is fine.' },
  { id: 'allloops', name: 'All the Loops', track: 'island', who: 'skip', icon: 'star', par: 60, needs: [], start: on(0.45),
    intro: [['skip', 'Every loop on the island. Three in one air time. Nobody has done that.']],
    steps: [{ t: 'air', secs: 2, label: 'Get airborne for 2 s' }, { t: 'trick', what: 'flip', n: 3, label: 'Three flips before you land' }],
    win: ['skip', 'Three loops. The island is dizzy.'], lose: 'You came down too soon. Loops take time.' },
  { id: 'floatisle', name: 'Hover the Floating Island', track: 'island', trim: 'lift', who: 'skip', icon: 'cup', par: 60, needs: ['space'], start: on(0.30), face: { x: 230, z: 120 },
    intro: [['skip', 'The island floats. Hover over it. Do not land on it. That is cheating.']],
    steps: [{ t: 'hover', lift: true, at: { x: 230, z: 120 }, r: 18, minH: 30, secs: 4, label: 'Press H to hold a hover, Space to climb. Float over the island, 4 s' }],
    win: ['skip', 'Floating over a floating island. Very meta.'], lose: 'The island drifted off. Try again.' },
  { id: 'duckrescue', name: 'Duck Rescue at Sea', track: 'island', trim: 'lift', who: 'lou', icon: 'flag', par: 80, needs: ['space'], start: on(0.70), face: { x: -520, z: -520 },
    intro: [['lou', 'There is a duck in the sea, dear. Hover over it until it feels safe.']],
    steps: [{ t: 'reach', at: { x: -520, z: -520 }, r: 16, label: 'Drive to the duck' }, { t: 'hover', lift: true, at: { x: -520, z: -520 }, r: 14, minH: 12, secs: 5, label: 'Press H to hold a hover. Float over the duck for 5 s' }],
    win: ['lou', 'The duck is safe and says thank you.'], lose: 'The duck is still at sea. Nana Lou is cross.' },
  { id: 'stageshow', name: 'Stage Show', track: 'island', who: 'skip', icon: 'star', par: 75, needs: [], start: on(0.02), face: on(0.04),
    intro: [['skip', 'The crowd is waiting. Three tricks, in front of everyone. Make it loud.']],
    steps: [{ t: 'reach', at: on(0.04), r: 12, label: 'Get to the stage' }, { t: 'air', secs: 2, label: 'Get airborne' },
      { t: 'trick', what: 'flip', n: 1, label: 'Trick 1: one flip' }, { t: 'trick', what: 'roll', n: 1, label: 'Trick 2: one roll' }, { t: 'trick', what: 'flip', n: 1, label: 'Trick 3: one more flip' }],
    win: ['skip', 'The crowd is on its feet. Mostly its feet.'], lose: 'The crowd left for the ice cream van.' },
  { id: 'halfpipe', name: 'Half Pipe Score', track: 'island', who: 'skip', icon: 'go', par: 60, needs: [], start: { x: -330, z: 70 }, face: { x: -160, z: 70 },
    intro: [['skip', 'The half pipe is up the hill on the left. Carry speed up the walls.']],
    steps: [{ t: 'reach', at: { x: -160, z: 70 }, r: 12, label: 'Drive into the half pipe' }, { t: 'hold', min: 8, secs: 3, label: 'Keep 8 m/s up the pipe for 3 s' }],
    win: ['skip', 'Full pipe. Radical. Nobody says radical any more. You did.'], lose: 'Too slow for the pipe. Gravity won.' },
  { id: 'villagedrop', name: 'Village Delivery', track: 'island', who: 'lou', icon: 'cup', par: 150, needs: [], start: on(0.36), face: on(0.38),
    intro: [['lou', 'Pizza for the village, dear. It is still hot. Mostly.']],
    steps: [{ t: 'deliver', to: on(0.44), r: 9, secs: 150, label: 'Deliver the pizza through the village' }],
    win: ['lou', 'The village got its pizza. Everyone waved.'], lose: 'The pizza went cold. Nana Lou is very disappointed.' },
  // Red Canyon and Cloud City: three jobs each
  { id: 'chasm', name: 'Chasm Jump', track: 'canyon', who: 'skip', icon: 'go', par: 60, needs: [], start: { x: -300, z: -500 }, face: { x: 500, z: -500 },
    intro: [['skip', 'A 220 m gap. A road-sized gap. Run up the lane and do not look down.']],
    steps: [{ t: 'jump', min: 150, label: 'Jump the chasm, at least 150 m' }],
    win: ['skip', 'Over the chasm. The canyon has a new echo now.'], lose: 'The chasm is still there. It is patient.' },
  { id: 'minerun', name: 'Crate Run', track: 'canyon', who: 'gary', icon: 'flag', par: 130, needs: [], start: on(0.2), face: on(0.35),
    intro: [['gary', 'The old mine road needs our parts. Deliver the crate. It is the only crate.']],
    steps: [{ t: 'deliver', to: on(0.35), r: 12, secs: 130, label: 'Take the crate to the mine road' }],
    win: ['gary', 'Crate delivered. The mine says thanks in echoes.'], lose: 'The crate got lost in the dust.' },
  { id: 'caverace', name: 'Cave Race', track: 'canyon', who: 'skip', icon: 'go', par: 90, needs: [], start: on(0.5), face: on(0.55),
    intro: [['skip', 'Race the bats through the arches. I will be there. Eventually.']],
    steps: [{ t: 'race', from: on(0.5), to: on(0.7), r: 9, secs: 90, label: 'Beat the bats to the arch' }],
    win: ['skip', 'Beat the bats. The bats are slightly annoyed.'], lose: 'The bats won. Bats always win.' },
  { id: 'roofpads', name: 'Roof Landing on Three Pads', track: 'sky', who: 'priya', icon: 'star', par: 120, needs: [], start: on(0.2),
    intro: [['priya', 'Three pads on three roofs. Jump, land, do not panic. Panic is bad.']],
    steps: [{ t: 'jump', min: 40, label: 'Jump off the first ramp' }, { t: 'land', at: on(0.3), r: 10, maxV: 14, label: 'Land on pad one' },
      { t: 'land', at: on(0.6), r: 10, maxV: 14, label: 'Land on pad two' }, { t: 'land', at: on(0.9), r: 10, maxV: 14, label: 'Land on pad three' }],
    win: ['priya', 'Three pads! I did not panic. Much.'], lose: 'The pads are still there. Try again.' },
  { id: 'airshipchase', name: 'Chase the Airship', track: 'sky', who: 'skip', icon: 'go', par: 60, needs: [], start: on(0.4), face: on(0.5),
    intro: [['skip', 'The airship took my hat. Chase it. Hat first, then the airship.']],
    steps: [{ t: 'race', from: on(0.4), to: on(0.5), r: 9, secs: 60, label: 'Catch the airship by the bridge' }],
    win: ['skip', 'Got the hat back. The airship pilot waved. Rude.'], lose: 'The airship got away with my hat.' },
  { id: 'underroad', name: 'Kevin Learns to Hover', track: 'sky', trim: 'lift', who: 'kevin', icon: 'cup', par: 90, needs: ['space'], start: on(0.8), face: on(0.85),
    intro: [['kevin', 'Kevin wants to hover over the bridge. Kevin has read about it.']],
    steps: [{ t: 'reach', at: on(0.85), r: 10, label: 'Drive to the bridge' }, { t: 'hover', at: on(0.85), r: 14, minH: 6, secs: 4, lift: true, label: 'Press H to hold a hover, 4 s' }],
    win: ['kevin', 'Kevin hovered. Kevin is a brave drone.'], lose: 'Kevin bumped the road. Kevin is sorry.' },
  // The final job: three stages across three maps, saved between loads. The last stage ends on the credits.
  { id: 'final1', name: 'Last Delivery: Get Away', track: 'city', who: 'skip', icon: 'go', par: 90, needs: ['life'], start: on(0.5), fstage: 0,
    intro: [['skip', 'Last job. Grab the pizza, lose the cops, keep it hot. Press O to start the chase.']],
    steps: [{ t: 'police', how: 'escaped', label: 'Lose the cops for 8 s' }],
    win: ['skip', 'Pizza is safe. The cops are still looking for a hat. Nobody knows whose.'], lose: 'The cops caught the pizza. Nana Lou is calm. Mostly.' },
  { id: 'final2', name: 'Last Delivery: Ramp', track: 'proving', who: 'priya', icon: 'star', par: 60, needs: [], start: on(0.12), fstage: 1,
    intro: [['priya', 'Stage two. The ramp. I checked the ramp. It is fine. Probably.']],
    steps: [{ t: 'jump', min: 55, label: 'Jump the ramp, 55 m' }],
    win: ['priya', 'The ramp did not break. I am proud of the ramp.'], lose: 'The ramp won this round.' },
  { id: 'final3', name: 'Last Delivery: Up and Dock', track: 'moon', who: 'lou', icon: 'cup', par: 150, needs: ['space'], start: on(0.45), fstage: 2,
    intro: [['lou', 'Final stage, dear. Up to orbit with the pizza, then dock at the station.']],
    steps: [{ t: 'orbit', event: 'orbit', label: 'Climb to orbit' }, { t: 'orbit', event: 'dock', label: 'Dock at the station' }],
    win: ['lou', 'Pizza delivered to orbit. Credits, dear!'], lose: 'The pizza is still floating. Lou is making a new one.' },
  { id: 'towclassic', name: 'Tow the Classic Roadster', track: 'moon', who: 'gary', icon: 'cup', par: 150, needs: ['space'], start: on(0.66),
    intro: [['gary', 'The classic Roadster is stuck in orbit. Hook it up and bring it home.']],
    steps: [{ t: 'orbit', event: 'orbit', label: 'Reach orbit' }, { t: 'orbit', event: 'dock', label: 'Tow it to the station' }],
    win: ['gary', 'The classic is home. Priya is crying a little.'], lose: 'The classic is still floating. Gary is pretending to be fine.' },
  { id: 'ringtime', name: 'Ring Course Time', track: 'moon', who: 'skip', icon: 'flag', par: 120, needs: ['space'], start: on(0.52),
    intro: [['skip', 'Eight rings in orbit. Fly them all. The timer starts at the first one.']],
    steps: [{ t: 'orbit', event: 'orbit', label: 'Reach orbit' }, { t: 'lap', max: 90, label: 'Finish the ring course in 90 s' }],
    win: ['skip', 'Eight rings. Under ninety. Show-off.'], lose: 'Too slow. Eight rings is a lot of rings.' },
];

// Shared state. World objects are rebuilt on each load; the save lives in g.store under 'missions'.
const S = { chaseN: 0, chaseHow: null, g: null, root: null, starts: [], run: null, st: null, pending: null, pts: 0, sv: null, smash: 0,
  panel: false, prompt: null, nearPrev: false, ui: null, last: null };
const C = { x: 0, z: 0, v: 0, h: 0, air: false, landed: false, wall: false, g: 0 }; // this physics step, read by steps
let P = null; // car state from the previous physics step
let GEO = null, MAT = null, SCR = null;
const TEX = {}, FROZEN = { thr: 0, brk: 1, steer: 0, boost: false, hover: false, hold: false, hand: false, down: false, noRev: true, tc: true };
const trackName = id => (SIM.TRACKS.find(t => t.id === id) || { name: id }).name;
const MEDAL = { gold: 3, silver: 2, bronze: 1, done: 0 }, MEDAL_NAME = { gold: 'Gold', silver: 'Silver', bronze: 'Bronze', done: 'Finished' };

const find = id => DATA.find(m => m.id === id);
// Column starts sit 3.5 m off the racing line (the centre), never dead centre
const startAt = (T, m) => where(T, m.start.f !== undefined && !m.start.d ? { f: m.start.f, d: 3.5 } : m.start);
// Daily challenge: three missions picked from the date, so everyone gets the same three that day. No network.
const dayKey = (d = new Date()) => d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
function hashStr(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619); return h >>> 0; }
function dailyIds(key = dayKey()) {
  let x = hashStr(key) || 1; const pool = DATA.filter(m => m.fstage === undefined).map(m => m.id), out = [];
  while (out.length < 3) { x = (Math.imul(x, 1103515245) + 12345) >>> 0; const id = pool[x % pool.length]; if (!out.includes(id)) out.push(id); }
  return out;
}
function noteDaily(id) {
  const k = dayKey(), ids = dailyIds(k);
  if (!ids.includes(id) || !S.sv.done[id]) return;
  const d = S.sv.daily && S.sv.daily.day === k ? S.sv.daily : (S.sv.daily = { day: k, got: [] });
  if (!d.got.includes(id)) d.got.push(id);
  if (d.got.length === 3 && !S.sv.days.includes(k)) S.sv.days.push(k);
  S.g.store.set('missions', S.sv);
}
// Streak: consecutive days with all three daily goals done. Today counts once done; a missed today keeps yesterday's run.
function streak() {
  const days = S.sv.days || []; let n = 0;
  const now = Date.now();
  for (let i = 0; i < 4000; i++) {
    const k = dayKey(new Date(now - i * 86400000));
    if (days.includes(k)) n++; else if (i === 0) continue; else break;
  }
  return n;
}
const have = name => !!MOD.by[name];
// Five chapters, first drive to orbit. Each has a short opening line in the character's own voice.
const CHAPTERS = [
  { name: 'First Drive', maps: ['proving'], open: ['gary', 'Chapter 1. Our tiny car company needs a driver. That is you!'] },
  { name: 'City Noise', maps: ['city', 'coast'], open: ['priya', 'Chapter 2. I made a list of the city. The list is long. Sorry.'] },
  { name: 'Fast Lanes', maps: ['laguna', 'spa', 'pass', 'canyon'], open: ['skip', 'Chapter 3. Skip says the fast lanes are his. He is wrong, and he is fast.'] },
  { name: 'Island Stunts', maps: ['island'], open: ['kevin', 'Chapter 4. Kevin likes the island. Kevin says jump. Kevin is a drone.'] },
  { name: 'Up', maps: ['moon', 'sky'], open: ['lou', 'Chapter 5. Dear, I ordered a pizza to orbit. Go and fetch it.'] },
];
const chapterOf = m => CHAPTERS.findIndex(c => c.maps.includes(m.track));
const rank = pts => { let r = RANKS[0][1]; for (const [at, name] of RANKS) if (pts >= at) r = name; return r; };
const fmtT = s => { const m = Math.floor(s / 60), r = (s - m*60).toFixed(1); return m ? `${m}:${r.padStart(4, '0')}` : `${r} s`; };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Why a mission cannot run now, or '' if it can
function reason(m, menu) { // from a menu the right car is picked for the player
  if (m.fstage !== undefined && m.fstage !== (S.sv.fstage || 0)) return 'Finish the earlier stage first';
  const miss = m.needs.filter(n => !have(n)).map(n => n === 'toys' ? 'Toys' : n === 'walk' ? 'Walk' : n === 'life' ? 'Traffic' : 'Space');
  if (miss.length) return 'Needs the ' + miss.join(' and ') + ' plug-in';
  if (!menu && m.trim === 'lift' && S.g.me.p && !S.g.me.p.lift) return 'Needs the Rocket. Open Missions and press Take me there';
  return '';
}
// {f, d} to world x, z using the track's centre line; {x, z} is used as given
function where(T, p) {
  if (p.f === undefined) return { x: p.x, z: p.z };
  const i = Math.round((((p.f % 1) + 1) % 1) * T.N) % T.N;
  return { x: T.X[i] + T.TZ[i]*p.d, z: T.Z[i] - T.TX[i]*p.d };
}
function groundY(T, x, z) { const o = { i: -1 }; T.at(x, z, o); return o.h; }
const aim = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
function inside(p, r) { return Math.hypot(C.x - p.x, C.z - p.z) < r; }

// ---- Markers: glowing columns with an icon. Geometry and materials are shared.
function iconTex(kind) {
  if (TEX[kind]) return TEX[kind];
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d');
  x.fillStyle = '#000'; x.beginPath(); x.arc(64, 64, 60, 0, 7); x.fill();
  x.strokeStyle = '#e8111c'; x.lineWidth = 8; x.stroke(); x.fillStyle = '#fff'; x.strokeStyle = '#fff';
  x.beginPath();
  if (kind === 'cup') { x.fillRect(36, 44, 46, 38); x.lineWidth = 8; x.beginPath(); x.arc(84, 63, 12, -1.5, 1.5); x.stroke(); }
  else if (kind === 'flag') { x.fillRect(40, 28, 6, 72); x.moveTo(46, 30); x.lineTo(92, 44); x.lineTo(46, 60); x.fill(); }
  else if (kind === 'drone') { x.arc(64, 64, 18, 0, 7); x.fill(); for (const [a, b] of [[38, 38], [90, 38], [38, 90], [90, 90]]) { x.beginPath(); x.arc(a, b, 9, 0, 7); x.fill(); } }
  else if (kind === 'star') { for (let i = 0; i < 10; i++) { const r = i % 2 ? 22 : 50, a = -Math.PI/2 + i*Math.PI/5; x.lineTo(64 + r*Math.cos(a), 66 + r*Math.sin(a)); } x.fill(); }
  else { x.moveTo(64, 96); x.lineTo(34, 56); x.lineTo(94, 56); x.fill(); x.fillRect(56, 30, 16, 26); } // arrow down
  return (TEX[kind] = new THREE.CanvasTexture(cv));
}
function icon(kind, tint = 0xffffff) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: iconTex(kind), transparent: true, depthWrite: false, color: tint }));
  s.scale.set(5, 5, 1); return s;
}
// A single step marker: beam, ring and icon, plus an optional landing disc
function stepMarker(p, r, kind, disc) {
  const g = new THREE.Group();
  const beam = new THREE.Mesh(GEO.beam, MAT.beam); beam.position.y = 15; g.add(beam);
  const ring = new THREE.Mesh(GEO.ring, MAT.ring); ring.scale.setScalar(r); g.add(ring);
  if (disc) { const d = new THREE.Mesh(GEO.disc, MAT.disc); d.scale.setScalar(r); g.add(d); }
  const ic = icon(kind); ic.position.y = 33; g.add(ic);
  g.position.set(p.x, p.y, p.z);
  return g;
}

// ---- Dialogue bar: one line at a time, typed out, with a blip on every other letter
const D = { q: [], cur: null };
// The first-run opening on the island: driving, thrusters, hover, getting out. Skippable at once, shown once.
const OPENING = [
  [0, ['gary', 'Welcome to Playground Island. W goes, S stops, A and D steer.']],
  [10, ['skip', 'Space jumps. Shift is the thruster boost. Try the ramp.']],
  [22, ['skip', 'Press H to hover, and H again to land. It spends thruster gas, so watch the bar.']],
  [36, ['priya', 'Press Y to get out. Walk around. Press Y by the car to get back in.']],
  [50, ['gary', 'That is it! Missions are on the I key. Go have fun.']],
];
function talk(lines) { for (const [who, text] of lines) D.q.push({ who, text }); if (!D.cur) pull(); }
function pull() {
  D.cur = D.q.shift() || null;
  if (!D.cur) { S.ui.say.hidden = true; return; }
  Object.assign(D.cur, { n: 0, t: 0, done: 0 });
  S.ui.say.hidden = false; S.ui.name.textContent = CAST[D.cur.who].name;
  drawFace(S.ui.face, D.cur.who); S.ui.text.textContent = '';
}
function advance() {
  if (!D.cur) return;
  if (D.cur.n < D.cur.text.length) { D.cur.n = D.cur.text.length; S.ui.text.textContent = D.cur.text; D.cur.done = 0; }
  else pull();
}
function typeDialog(dt) {
  const c = D.cur; if (!c) return;
  c.t += dt;
  if (c.n < c.text.length) {
    const n = Math.min(c.text.length, Math.floor(c.t * 42));
    if (n !== c.n) {
      c.n = n; S.ui.text.textContent = c.text.slice(0, n);
      if (n % 2 === 0 && c.text[n - 1] !== ' ') AUDIO.beep(560 + Math.random()*140, .025, .04, 'square');
    }
  } else { c.done += dt; if (c.done > 3.5) pull(); }
}
// Portraits are small 3D renders of each character, made by the walk plug-in the first time they speak
const PIC = {};
function drawFace(cv, who) {
  const x = cv.getContext('2d'), w = MOD.by.walk; x.fillStyle = '#000'; x.fillRect(0, 0, cv.width, cv.height);
  if (!PIC[who] && w && w.portrait) PIC[who] = w.portrait(S.g.R, CAST[who]);
  if (PIC[who]) x.drawImage(PIC[who], 0, 0, cv.width, cv.height);
}

// ---- Steps. Each returns 'done', 'fail:<reason>' or '' while it runs.
function stepUpdate(st, dt) {
  const d = st.d;
  st.t += dt;
  switch (d.t) {
    case 'reach': return inside(st.p, d.r) && C.v >= (d.minSpeed || 0) && C.h >= (d.minH || 0) ? 'done' : '';
    case 'deliver':
      S.run.spill = Math.min(100, S.run.spill + Math.max(0, C.g - 1.1) * dt * 8);
      if (S.run.spill >= 100) return 'fail:Coffee everywhere.';
      if (st.t > d.secs) return 'fail:Too late. It is cold now.';
      return inside(st.p, d.r) ? 'done' : '';
    case 'jump':
      if (!C.landed) return '';
      if (S.run.jump >= d.min) return 'done';
      talk([['priya', `That was ${S.run.jump.toFixed(0)} m. Think bigger.`]]); return '';
    case 'air': st.held = C.air ? st.held + dt : 0; return st.held >= d.secs ? 'done' : '';
    case 'trick': {
      const f = S.g.me.flips - st.base.f, r = S.g.me.rolls - st.base.r, n = d.what === 'flip' ? f : d.what === 'roll' ? r : f + r;
      return n >= d.n && !C.air ? 'done' : '';
    }
    case 'hold': st.held = C.v >= d.min ? st.held + dt : 0; return st.held >= d.secs ? 'done' : '';
    case 'hover':
      st.held = inside(st.p, d.r) && C.h >= d.minH && C.v < 6 ? st.held + dt : Math.max(0, st.held - dt * .5);
      return st.held >= d.secs ? 'done' : '';
    case 'wall': st.held = C.wall ? st.held + dt : 0; return st.held >= d.secs ? 'done' : '';
    case 'land':
      if (!C.landed) return '';
      if (!inside(st.p, d.r)) { talk([['priya', 'Missed the pad. It is right there.']]); return ''; }
      if (Math.abs(S.run.vh) <= d.maxV) return 'done';
      talk([['priya', 'Too bouncy. Softer next time.']]); return '';
    case 'smash': return S.smash - st.base.smash >= d.n ? 'done' : '';
    case 'drone': {
      const me = S.g.me, k = st.kev;
      if (Math.hypot(me.x - k.x, me.z - k.z) < d.dist) st.held += dt;
      return st.held >= d.secs ? 'done' : '';
    }
    case 'race':
      if (st.t > d.secs) return 'fail:The toilet got there first.';
      return inside(st.p, d.r) ? 'done' : '';
    case 'park': {
      const q = st.pad, near = Math.hypot(C.x - q.x, C.z - q.z) < d.r && C.v < 2.5;
      st.held = near ? st.held + dt : Math.max(0, st.held - dt * .5);
      return st.held >= d.secs ? 'done' : '';
    }
  case 'onfoot': return st.done ? 'done' : '';
  case 'orbit': { // real space plug-in: active = in orbit, station = dock point
    const SP = MOD.by.space;
    if (!SP || !SP.active) return '';
    if (d.event === 'dock') {
      const q = SP.station, me = S.g.me;
      return q && Math.hypot(me.x - q.x, me.z - q.z, me.y - q.y) < (d.r || 30) && C.v < 4 ? 'done' : '';
    }
    if (d.event === 'selfie') return ''; // done when a picture is taken in photo mode
    return 'done'; // reached orbit
  }
  case 'police': // real life plug-in: a chase ends with how === d.how
    return S.chaseN > st.base.chase && S.chaseHow === d.how ? 'done' : '';
  case 'lap': { // real space plug-in: a ring course finished after this step began
    const L = MOD.by.space && MOD.by.space.lastLap;
    if (!L || L.n <= st.base.lap) return '';
    return d.max && L.t > d.max ? 'fail:Too slow through the rings.' : 'done';
  }
  }
  return '';
}
// Wired once: walk gets an on-foot use point, life tells us how chases end, space records ring laps
let wired = false;
function wire() {
  if (wired) return; wired = true;
  const W = MOD.by.walk;
  if (W && Array.isArray(W.onUse)) W.onUse.push({ near: footNear, use: footUse });
  const L = MOD.by.life;
  // life sets its end card (state 'done') right after these run, so the police step is finished here, not in tick
  if (L && Array.isArray(L.onEnd)) L.onEnd.push(how => {
    S.chaseN = (S.chaseN || 0) + 1; S.chaseHow = how;
    const st = S.run && S.st;
    if (st && st.d.t === 'police' && S.chaseN > st.base.chase) { if (how === st.d.how) nextStep(); else lose(how === 'busted' ? 'Busted.' : 'You gave up the chase.'); }
  });
}
// The on-foot point: Y near it (walk plug-in) completes the step
function footNear(x, z) {
  const st = S.run && S.st;
  if (!st || st.d.t !== 'onfoot' || st.done || !st.p) return false;
  return Math.hypot(x - st.p.x, z - st.p.z) < (st.d.r || 6) ? 'talk' : false;
}
function footUse() { if (S.st && S.st.d.t === 'onfoot') S.st.done = true; }
function lapN() { const L = MOD.by.space && MOD.by.space.lastLap; return L ? L.n : 0; }

function enter(d) {
  const g = S.g, T = g.T, me = g.me;
  const st = S.st = { d, t: 0, held: 0, base: { f: me.flips, r: me.rolls, smash: S.smash, chase: S.chaseN, lap: lapN() }, p: null, obj: null };
  const tgt = d.at || d.to;
  if (tgt) { const q = where(T, tgt); st.p = { x: q.x, z: q.z, y: groundY(T, q.x, q.z) }; }
  if (d.t === 'park') { const q = st.p; st.pad = { x: q.x, z: q.z }; st.c = q; }
  if (d.t === 'drone') {
    st.kev = { i: T.near(me.x, me.z, -1) + Math.round(40 / T.ds), x: 0, z: 0, y: 0, obj: kevinMesh() };
    placeKevin(T, st.kev); S.root.add(st.kev.obj);
  }
  if (d.t === 'race') {
    const from = T.near(me.x, me.z, -1), to = T.near(st.p.x, st.p.z, -1);
    st.gfrom = from; st.glen = (to - from + T.N) % T.N; st.gi = from;
    st.gobj = new THREE.Mesh(GEO.ghost, MAT.ghost); S.root.add(st.gobj);
  }
  if (st.p) {
    const kind = d.t === 'race' ? 'flag' : d.t === 'park' ? 'star' : 'go';
    st.obj = stepMarker(st.p, d.r || 9, kind, d.t === 'land');
    S.root.add(st.obj);
  }
  if (d.say) talk([d.say]);
}
function exitStep() {
  const st = S.st;
  if (st) { if (S.root) { S.root.remove(st.obj, st.gobj, st.kev && st.kev.obj); } }
  S.st = null;
}
function kevinMesh() {
  const g = new THREE.Group(), r1 = new THREE.Mesh(GEO.prop, MAT.prop), r2 = new THREE.Mesh(GEO.prop, MAT.prop);
  r2.rotation.y = Math.PI/2; r1.position.y = r2.position.y = .3;
  g.add(new THREE.Mesh(GEO.body, MAT.drone), r1, r2); g.userData.props = [r1, r2];
  return g;
}
// Kevin hovers 8 m over the track at index kev.i
function placeKevin(T, k) {
  const i = ((Math.floor(k.i) % T.N) + T.N) % T.N;
  k.x = T.X[i]; k.z = T.Z[i]; k.y = groundY(T, k.x, k.z) + 8;
}

// ---- Mission flow
function startIntro(m) {
  if (S.run) return;
  S.prompt = null; D.q = []; D.cur = null;
  S.run = { m, i: -1, t: 0, spill: 0, jump: 0, vh: 0, smash: S.smash, wait: { x: S.g.me.x, z: S.g.me.z } }; // the clock waits for the talk to end, or for the car to move off
  talk(m.intro);
  nextStep();
}
function nextStep() {
  exitStep();
  S.run.i++;
  if (S.run.i >= S.run.m.steps.length) return win();
  enter(S.run.m.steps[S.run.i]);
}
function win() {
  const r = S.run, m = r.m, t = r.t;
  const medal = t <= m.par ? 'gold' : t <= m.par * 1.5 ? 'silver' : t <= m.par * 2.2 ? 'bronze' : 'done';
  const prev = S.sv.done[m.id];
  S.sv.done[m.id] = { rank: Math.max(MEDAL[medal], prev ? prev.rank : 0), t: prev ? Math.min(prev.t, t) : t };
  noteDaily(m.id);
  if (m.fstage !== undefined && m.fstage === (S.sv.fstage || 0)) { // the final chain: stage by stage, saved between maps
    S.sv.fstage = m.fstage + 1; S.g.store.set('missions', S.sv);
    if (S.sv.fstage === 3) S.creditsNow = true;
  }
  addPts(500 + { gold: 300, silver: 150, bronze: 50, done: 0 }[medal]);
  S.last = { m, medal, t };
  S.run = null;
  talk([m.win]);
  showCard(true);
}
function endOpening() {
  if (!S.opening) return;
  S.opening = null; S.sv.opened = 1; S.g.store.set('missions', S.sv);
  D.q.length = 0; if (D.cur && D.cur.opening) { D.cur = null; S.ui.say.hidden = true; }
}
function lose(reason) {
  const m = S.run.m;
  exitStep(); S.run = null;
  S.last = { m, medal: null, t: 0, reason };
  talk([[m.who, m.lose]]);
  showCard(false);
}
function addPts(n) { S.pts += n; S.sv.pts = S.pts; S.g.store.set('missions', S.sv); }

// ---- Player-facing UI
// Fireworks: one Points object, six bursts over the island. Played after the final job, on the island.
function fireworks(root, cx, cz) {
  const B = 6, P = 60, n = B * P, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), vel = new Float32Array(n * 3), org = new Float32Array(B * 3);
  const palette = [[1, .09, .11], [1, 1, 1], [1, .75, .2], [1, .3, .4], [.4, .7, 1], [1, .5, .1]];
  for (let b = 0; b < B; b++) {
    org.set([cx + (Math.random() - .5) * 160, 25 + Math.random() * 25, cz + (Math.random() - .5) * 160], b * 3);
    const c = palette[b % palette.length];
    for (let p = 0; p < P; p++) {
      const i = b * P + p, u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u), sp = 14 + Math.random() * 10;
      vel.set([r * Math.cos(a) * sp, u * sp, r * Math.sin(a) * sp], i * 3); col.set(c, i * 3); pos[i * 3 + 1] = -1e4;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({ size: 7, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; // the bounds were set while the sparks were parked far below
  root.add(pts);
  S.fw = { geo, pos, vel, org, age: 0, B, P };
}
function fireworksTick(dt) {
  const f = S.fw; if (!f) return; f.age += dt;
  for (let b = 0; b < f.B; b++) {
    const t = f.age - b * .7;
    for (let p = 0; p < f.P; p++) {
      const i = (b * f.P + p) * 3;
      if (t < 0 || t > 2.6) { f.pos[i + 1] = -1e4; continue; }
      f.pos[i] = f.org[b * 3] + f.vel[i] * t; f.pos[i + 1] = f.org[b * 3 + 1] + f.vel[i + 1] * t - 4.9 * t * t; f.pos[i + 2] = f.org[b * 3 + 2] + f.vel[i + 2] * t;
    }
  }
  f.geo.attributes.position.needsUpdate = true;
}
function showCredits() {
  S.creditsNow = false; S.fwPending = true;
  S.ui.panel.className = 'ms-panel ms-card ms-credits';
  S.ui.panel.innerHTML = `<div class="ms-kicker">Last Delivery</div><h3>Credits</h3>
    <div class="ms-sub">Made with Claude. A game about a tiny car company.</div>
    <div class="ms-sub">Sponsors (made up): Gizmo Parts Ltd, Pancake Fund, Nana Lou's Pizza Co, Kevin Drone Works, Bolt and Sons.</div>
    <div class="ms-sub">Thanks for driving. The pizza arrived. Mostly hot.</div>
    <div class="ms-cast">${['skip', 'gary', 'priya', 'lou', 'kevin'].map(w => `<figure><img src="${faceURL(w)}" alt=""><figcaption>${esc(CAST[w].name)}</figcaption></figure>`).join('')}</div>
    <div class="ms-row"><button data-ms="close">Close</button></div>`;
  S.ui.panel.hidden = false;
}
function showCard(won) {
  if (won && S.creditsNow) { showCredits(); return; }
  const L = S.last, m = L.m;
  const col = { gold: '#e6c15a', silver: '#c9ced6', bronze: '#c98a52', done: '#a3a3a3' }[L.medal] || '#e8111c';
  const mark = won ? (L.medal === 'done' ? 'OK' : MEDAL_NAME[L.medal][0]) : '!';
  const body = won
    ? `<div class="ms-rows"><div>Time <b>${fmtT(L.t)}</b></div><div>Gold par <b>${fmtT(m.par)}</b></div><div>Rank <b>${esc(rank(S.pts))}</b></div></div>`
    : `<div class="ms-sub">${esc(L.reason)}</div>`;
  S.ui.panel.className = 'ms-panel ms-card';
  S.ui.panel.innerHTML = `<div class="ms-kicker">${esc(m.name)}</div>
    <div class="ms-head"><span class="ms-medal" style="border-color:${col};color:${col}">${mark}</span>
      <div><h3>${won ? (L.medal === 'done' ? 'Finished' : MEDAL_NAME[L.medal] + ' medal') : 'Not quite'}</h3>${body}</div></div>
    <div class="ms-row"><button data-ms="again:${m.id}">Again</button><button data-ms="list">Missions</button><button data-ms="close">Close</button></div>`;
  S.ui.panel.hidden = false;
}
function openList() {
  S.panel = true;
  const done = Object.keys(S.sv.done).length;
  let h = `<div class="ms-kicker">Missions</div><h3>${esc(rank(S.pts))}</h3>
    <div class="ms-sub">${S.pts} points. ${done} of ${DATA.length} done.</div><div class="ms-list">`;
  for (const m of DATA) {
    const why = reason(m, true), dn = S.sv.done[m.id];
    const status = why || (dn ? `${MEDAL_NAME[Object.keys(MEDAL).find(k => MEDAL[k] === dn.rank)]} · best ${fmtT(dn.t)}` : 'New');
    h += `<div class="ms-item"><div><b>${esc(m.name)}</b><small>${esc(CAST[m.who].name)} · ${esc(trackName(m.track))}</small>
      <small class="${why ? 'no' : ''}">${esc(status)}</small></div>${why ? '' : `<button data-ms="go:${m.id}">Take me there</button>`}</div>`;
  }
  S.ui.panel.className = 'ms-panel ms-list-panel';
  S.ui.panel.innerHTML = h + '</div><div class="ms-row"><button data-ms="close">Close</button></div>';
  S.ui.panel.hidden = false;
}
function closePanel() { S.panel = false; S.ui.panel.hidden = true; }
// The self-driving route goes to the start column; on another map, load it first and place the car there
function takeMeThere(m, fromMenu) {
  const g = S.g;
  closePanel(); S.run = null; exitStep(); D.q = []; D.cur = null; S.ui.say.hidden = true;
  if (m.trim === 'lift' && !SIM.PERF[g.cfg.trim].lift) { g.cfg.trim = 'rocket'; g.save(); fromMenu = true; } // this one has to fly
  if (!fromMenu && g.T.def.id === m.track) { g.setFsd(true, startAt(g.T, m)); return; }
  g.cfg.track = m.track; g.cfg.mode = 'free'; S.pending = m.id; g.start();
}
function placeAtStart(m) {
  const g = S.g, T = g.T, p = startAt(T, m), first = m.steps.find(s => s.at || s.to);
  const q = m.face ? where(T, m.face) : first ? where(T, first.at || first.to) : p;
  g.setCar(g.me, p.x, p.z, aim(p, q));
}
// The start prompt: only when the car is nearly stopped on a column
function nearStart(me) {
  if (!S.starts.length || me.air || Math.hypot(me.vx, me.vy) > 4) return null;
  let best = null, bd = 8;
  for (const s of S.starts) { const d = Math.hypot(me.x - s.x, me.z - s.z); if (d < bd) { bd = d; best = s; } }
  return best;
}
function prompt(near) {
  const ui = S.ui, id = near ? near.m.id : '';
  if (ui.prompt.dataset.id !== id) {
    ui.prompt.dataset.id = id; ui.prompt.hidden = !near;
    if (near) {
      const why = reason(near.m);
      // Both hints side by side: Enter starts the mission, Y gets out of the car (the walk plug-in does that)
      ui.prompt.innerHTML = why ? esc(`${near.m.name}: ${why}`) : `${esc(CAST[near.m.who].name)}: ${esc(near.m.name)}. Enter or tap to start<span class="ms-ykey">Y: get out</span>`;
      ui.prompt.classList.toggle('off', !!why);
    }
  }
  S.prompt = near && !reason(near.m) ? near : null;
}
// Toy smashes count toward smash steps and the rank. Hooked once per toys plug-in, when it is there.
const hooked = new WeakSet();
function hookToys() {
  const t = MOD.by.toys;
  if (!t || !Array.isArray(t.onHit) || hooked.has(t)) return;
  hooked.add(t);
  t.onHit.push(() => { S.smash++; addPts(30); });
}
function followKevin(T, st, dt) {
  const me = S.g.me, k = st.kev;
  if (Math.hypot(me.x - k.x, me.z - k.z) <= 40) k.i += st.d.speed * dt / T.ds; // he waits when you fall 40 m behind
  placeKevin(T, k);
}
function makeShared() {
  GEO = {
    beam: new THREE.CylinderGeometry(.45, .45, 30, 10, 1, true), ring: new THREE.RingGeometry(.93, 1, 48).rotateX(-Math.PI/2),
    disc: new THREE.CircleGeometry(1, 40).rotateX(-Math.PI/2), body: new THREE.BoxGeometry(1.4, .45, 1.4),
    prop: new THREE.BoxGeometry(3.4, .06, .3), ghost: new THREE.BoxGeometry(1.95, 1.2, 4.6),
  };
  MAT = {
    beam: new THREE.MeshBasicMaterial({ color: RED, transparent: true, opacity: .22, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }),
    ring: new THREE.MeshBasicMaterial({ color: PINK, transparent: true, opacity: .9, depthWrite: false, fog: false }),
    disc: new THREE.MeshBasicMaterial({ color: RED, transparent: true, opacity: .3, depthWrite: false, fog: false }),
    drone: new THREE.MeshBasicMaterial({ color: 0x9aa3ad }), prop: new THREE.MeshBasicMaterial({ color: 0x222222 }),
    ghost: new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: .35, depthWrite: false, fog: false }),
  };
  SCR = { m: new THREE.Matrix4(), q: new THREE.Quaternion(), v: new THREE.Vector3(), one: new THREE.Vector3(1, 1, 1), big: new THREE.Vector3(6, 6, 6) };
}

// ---- The mod
// Menu tab body (menu.js calls MOD.by.missions.html()). Buttons use data-ms, not data-do, so the menu dispatcher ignores them.
const FACES = {};
function faceURL(who) {
  if (!FACES[who]) { const cv = document.createElement('canvas'); cv.width = cv.height = 128; drawFace(cv, who); FACES[who] = cv.toDataURL(); }
  return FACES[who];
}
const MEDAL_COL = { 3: '#ff4650', 2: '#d4d4d4', 1: '#c07a4a', 0: '#737373' };
function tabHTML() {
  const done = Object.keys(S.sv.done).length, pct = Math.round(100 * done / DATA.length);
  const dk = dayKey(), ids = dailyIds(dk), got = S.sv.daily && S.sv.daily.day === dk ? S.sv.daily.got : [];
  let h = `<div class="ms-tab"><div class="ms-daily"><div><small>Daily challenge · ${esc(dk)}</small><b>Win all three today</b>
    <ol>${ids.map(id => `<li class="${got.includes(id) ? 'got' : ''}">${esc(find(id).name)}${got.includes(id) ? ' (done)' : ''}</li>`).join('')}</ol></div>
    <div class="ms-streak"><b>${streak()}</b><small>day streak</small></div></div>
    <div class="head"><div><h2>Missions</h2><p>${esc(rank(S.pts))} · ${S.pts} points</p></div>
    <div class="act"><span class="ms-pct">${done} of ${DATA.length} done</span></div></div><div class="ms-bar"><i style="width:${pct}%"></i></div>`;
  CHAPTERS.forEach((c, ci) => {
    const list = DATA.filter(m => chapterOf(m) === ci), cdone = list.filter(m => S.sv.done[m.id]).length;
    if (!list.length) return;
    const op = c.open;
    h += `<section class="ms-chap"><header><span class="ms-cn">${ci + 1}</span><div><h3>${esc(c.name)}</h3><small>${cdone} of ${list.length} done</small></div></header>
      <div class="ms-open"><img src="${faceURL(op[0])}" alt=""><p><b>${esc(CAST[op[0]].name)}</b> ${esc(op[1])}</p></div><div class="ms-cards">`;
    for (const m of list) {
      const why = reason(m, true), dn = S.sv.done[m.id];
      const medal = dn ? MEDAL_NAME[Object.keys(MEDAL).find(k => MEDAL[k] === dn.rank)] : '';
      h += `<div class="ms-tab-card${dn ? ' done' : ''}"><img src="${faceURL(m.who)}" alt=""><div class="ms-tc-body"><b>${esc(m.name)}</b>
        <small>${esc(CAST[m.who].name)} · <span class="ms-medal-t" style="color:${dn ? MEDAL_COL[dn.rank] : '#737373'}">${esc(medal || 'New')}</span>${dn ? ' · best ' + fmtT(dn.t) : ''}</small>
        ${why ? `<small class="no">${esc(why)}</small>` : `<button data-ms="go:${m.id}">Take me there</button>`}</div></div>`;
    }
    h += '</div></section>';
  });
  return h + '</div>';
}
MOD.add({
  name: 'missions',
  html: tabHTML,
  data: DATA, // read by the test script
  get state() { return S; },
  init() {
    const g = this.g; S.g = g;
    S.sv = Object.assign({ done: {}, pts: 0, days: [] }, g.store.get('missions', {}));
    S.pts = S.sv.pts || 0;
    wire();
    document.addEventListener('click', e => {
      const b = e.target.closest('.ms-tab [data-ms]'); if (!b) return;
      const [a, id] = b.dataset.ms.split(':');
      if (a === 'go') { g.touch.begin(); takeMeThere(find(id), true); }
    });
    const el = h => { const d = document.createElement('div'); d.innerHTML = h.trim(); return d.firstElementChild; };
    S.ui = {
      say: el(`<div id="ms-say" class="ms-say" hidden><canvas class="ms-face" width="192" height="192"></canvas>
        <div class="ms-body"><div class="ms-name"></div><div class="ms-text"></div><div class="ms-hint">Enter or tap to skip</div></div></div>`),
      obj: el(`<div id="ms-obj" class="ms-obj" hidden><svg class="ms-arrow" viewBox="0 0 24 24"><path d="M12 2 L21 20 L12 16 L3 20 Z"/></svg><span class="ms-otext"></span><span class="ms-dist"></span></div>`),
      prompt: el(`<button id="ms-prompt" class="ms-prompt" hidden></button>`),
      panel: el(`<div id="ms-panel" class="ms-panel" hidden></div>`),
    };
    const u = S.ui;
    u.face = u.say.querySelector('canvas'); u.name = u.say.querySelector('.ms-name'); u.text = u.say.querySelector('.ms-text');
    u.otext = u.obj.querySelector('.ms-otext'); u.dist = u.obj.querySelector('.ms-dist'); u.arrow = u.obj.querySelector('.ms-arrow');
    document.body.append(u.say, u.obj, u.prompt, u.panel);
    u.say.addEventListener('click', advance);
    u.prompt.addEventListener('click', () => { if (S.prompt) startIntro(S.prompt.m); });
    u.panel.addEventListener('click', e => {
      const b = e.target.closest('[data-ms]'); if (!b) return;
      const [a, id] = b.dataset.ms.split(':');
      if (a === 'close') closePanel();
      else if (a === 'list') openList();
      else if (a === 'go') takeMeThere(find(id));
      else if (a === 'again') { const m = find(id); closePanel(); S.run = null; exitStep(); placeAtStart(m); startIntro(m); }
    });
    g.touch.add('ms', 'Missions', 'KeyI');
  },
  load() {
    const g = S.g, T = g.T;
    S.root = new THREE.Group(); g.W.scene.add(S.root); S.starts = [];
    if (S.fwPending && T.def.id === 'island') { S.fwPending = false; fireworks(S.root, 130, -60); }
    if (!GEO) makeShared();
    hookToys();
    const list = DATA.filter(m => m.track === T.def.id);
    if (!list.length) return;
    const beams = new THREE.InstancedMesh(GEO.beam, MAT.beam, list.length), rings = new THREE.InstancedMesh(GEO.ring, MAT.ring, list.length);
    list.forEach((m, i) => {
      const p = startAt(T, m), h = groundY(T, p.x, p.z), why = reason(m);
      SCR.q.identity();
      SCR.v.set(p.x, h + 15, p.z); SCR.m.compose(SCR.v, SCR.q, SCR.one); beams.setMatrixAt(i, SCR.m);
      SCR.v.set(p.x, h + .15, p.z); SCR.m.compose(SCR.v, SCR.q, SCR.big); rings.setMatrixAt(i, SCR.m);
      const ic = icon(m.icon, why ? 0x777777 : 0xffffff); ic.position.set(p.x, h + 33, p.z); S.root.add(ic);
      S.starts.push({ m, x: p.x, z: p.z, ic });
    });
    beams.instanceMatrix.needsUpdate = true; rings.instanceMatrix.needsUpdate = true;
    beams.frustumCulled = rings.frustumCulled = false;
    S.root.add(beams, rings);
  },
  unload() {
    if (S.run) lose('Mission ended when you left the map.');
    S.run = null; S.st = null; S.prompt = null; D.cur = null; D.q = []; P = null;
    if (S.root) S.g.W.scene.remove(S.root);
    S.root = null; S.starts = [];
    if (S.ui) { S.ui.prompt.hidden = true; S.ui.obj.hidden = true; S.ui.say.hidden = true; }
  },
  begin(mode) {
    if (!S.pending || mode !== 'free') return false;
    const m = find(S.pending); S.pending = null;
    if (!m) return false;
    placeAtStart(m);
    return true;
  },
  start() { S.run = null; exitStep(); D.cur = null; D.q = []; S.ui.say.hidden = true; S.ui.obj.hidden = true; S.panel = false; S.ui.panel.hidden = true; P = null; // a restart or another mode ends the mission
    S.opening = S.g.cfg.track === 'island' && S.g.G.mode === 'free' && !S.sv.opened ? { t: 0, i: 0, lineAt: 0 } : null;
    if (S.opening) { S.sv.opened = 1; S.g.store.set('missions', S.sv); } // seen once: never again, even if left early
  },
  stop() {
    S.run = null; exitStep(); D.cur = null; D.q = []; S.panel = false;
    S.ui.prompt.hidden = true; S.ui.obj.hidden = true; S.ui.say.hidden = true; S.ui.panel.hidden = true;
  },
  act(k) {
    const g = S.g;
    if (g.G.state !== 'drive') return false;
    if (S.prompt && (k === 'Enter' || k === 'NumpadEnter')) { startIntro(S.prompt.m); return true; }
    if (S.opening && (k === 'Enter' || k === 'NumpadEnter')) { endOpening(); return true; }
    if (k === 'KeyI') { if (S.panel) closePanel(); else openList(); return true; }
    if (k === 'Escape' && S.panel) { closePanel(); return true; }
    // Enter starts a mission from its column. Y is left to the walk plug-in (get out), except that it skips a line.
    if (k === 'Enter' || k === 'NumpadEnter') {
      if (S.prompt) { startIntro(S.prompt.m); return true; } // a start beats a line still typing
      if (D.cur) { advance(); return true; }
    }
    return false;
  },
  drive(I) { return S.panel ? FROZEN : I; },
  tick(dt) {
    const g = S.g, me = g.me, T = g.T;
    if (!T || g.G.state !== 'drive') return;
    if (S.opening && me.y > 800) endOpening(); // driving lessons are no use in the sky
    if (S.opening) {
      // One line at a time, 3 s each, and only when no other line is showing
      const o = S.opening; o.t += dt;
      if (D.cur && D.cur.opening && o.t - o.lineAt >= 3) { D.q.length = 0; advance(); }
      if (o.i < OPENING.length && o.t >= OPENING[o.i][0] && !D.cur) { talk([OPENING[o.i][1]]); D.cur.opening = true; o.lineAt = o.t; o.i++; }
      if (o.i >= OPENING.length && !D.cur) endOpening();
    }
    const fx = Math.sin(me.yaw), fz = Math.cos(me.yaw);
    const wx = fx*me.vx + fz*me.vy, wz = fz*me.vx - fx*me.vy; // world-space velocity
    if (!P) P = { air: !!me.air, wx, wz, x: me.x, z: me.z, f: me.flips, r: me.rolls, at: 0, vh: 0 };
    if (Math.hypot(me.x - P.x, me.z - P.z) > 25) { // a reset or a teleport: the run cannot go on
      if (S.run) lose('You were moved. Mission cancelled.');
      P = null; return;
    }
    const free = g.G.mode === 'free';
    C.x = me.x; C.z = me.z; C.v = Math.hypot(me.vx, me.vy); C.h = me.hgt || 0; C.air = !!me.air;
    C.landed = !C.air && P.air; C.wall = !!me.wall;
    C.g += ((Math.hypot(wx - P.wx, wz - P.wz) / dt / 9.81) - C.g) * .2;
    if (C.landed && S.run) S.run.vh = P.vh;
    if (C.air) P.vh = me.vh;
    if (C.landed && S.run && S.run.tx !== undefined) S.run.jump = Math.hypot(me.x - S.run.tx, me.z - S.run.tz);
    if (C.air && !P.air && S.run) { S.run.tx = me.x; S.run.tz = me.z; }
    // Stunts, air and near misses score in free drive
    if (free) {
      const df = me.flips - P.f, dr = me.rolls - P.r;
      if (df || dr) addPts(df * 120 + dr * 60);
      if (C.landed && P.at > 1) addPts(Math.round(P.at * 20));
      P.at = C.air ? P.at + dt : 0;
      const edge = T.wall - Math.abs(me.surf.d || 0);
      if (edge < 2.5 && C.v > 25 && !S.nearPrev) { addPts(40); S.nearPrev = true; }
      if (edge > 4) S.nearPrev = false;
    }
    P.wx = wx; P.wz = wz; P.air = C.air; P.f = me.flips; P.r = me.rolls; P.x = me.x; P.z = me.z;
    if (S.run && S.run.wait) { if (D.cur && Math.hypot(me.x - S.run.wait.x, me.z - S.run.wait.z) < 6) { prompt(null); return; } S.run.wait = null; }
    if (S.run) {
      const st = S.st;
      if (st) {
        if (st.d.t === 'drone') followKevin(T, st, dt);
        if (st.d.t === 'race') st.gi = (st.gfrom + st.glen * Math.min(1, st.t / st.d.secs)) % T.N;
        if (st.d.t === 'park') { const a = st.t * st.d.w; st.pad.x = st.c.x + st.d.R * Math.cos(a); st.pad.z = st.c.z + st.d.R * Math.sin(a); }
        const r = stepUpdate(st, dt);
        if (r === 'done') nextStep();
        else if (r.startsWith('fail:')) { lose(r.slice(5)); return; }
      }
      if (S.run) S.run.t += dt;
    }
    const wk = MOD.by.walk, far = wk && wk.on && Math.hypot(wk.pos.x - me.x, wk.pos.z - me.z) > 10; // on foot, only next to the car
    prompt(S.run || far ? null : nearStart(me));
  },
  event(name) {
    if (S.run && S.st && S.st.d.event === name && !(name === 'selfie' && !(MOD.by.space && MOD.by.space.active))) nextStep();
  },
  frame(dt) {
    fireworksTick(dt);
    if (!S.ui) return; document.body.classList.toggle('saying', !S.ui.say.hidden && S.g.G.state === 'drive');
    typeDialog(dt);
    // Icons far away are not drawn: each one is a draw call
    const me = S.g.me;
    for (const s of S.starts) s.ic.visible = (s.x - me.x) ** 2 + (s.z - me.z) ** 2 < 350 * 350;
    if (MAT) MAT.beam.opacity = .18 + .06 * Math.sin(performance.now() / 300);
    const st = S.st;
    if (!st) return;
    const T = S.g.T;
    if (st.kev) { st.kev.obj.position.set(st.kev.x, st.kev.y, st.kev.z); for (const p of st.kev.obj.userData.props) p.rotation.y += dt * 40; }
    if (st.gobj) {
      const i = ((Math.floor(st.gi) % T.N) + T.N) % T.N;
      st.gobj.position.set(T.X[i], groundY(T, T.X[i], T.Z[i]) + .6, T.Z[i]);
      st.gobj.rotation.y = Math.atan2(T.TX[i], T.TZ[i]);
    }
    if (st.pad && st.obj) st.obj.position.set(st.pad.x, groundY(T, st.pad.x, st.pad.z) + .15, st.pad.z);
  },
  hud() {
    const u = S.ui, st = S.st, run = S.run;
    if (!u) return;
    if (!run || !st) { u.obj.hidden = true; return; }
    u.obj.hidden = false;
    u.otext.textContent = `${run.m.name}: ${st.d.label}`;
    if (st.p) {
      const dx = st.p.x - C.x, dz = st.p.z - C.z, rel = Math.atan2(dx, dz) - S.g.me.yaw;
      u.arrow.style.display = ''; u.arrow.style.transform = `rotate(${-rel * 180 / Math.PI}deg)`;
      u.dist.textContent = `${Math.hypot(dx, dz).toFixed(0)} m` + (st.d.t === 'deliver' ? `  ·  Coffee ${(100 - run.spill).toFixed(0)}%  ·  ${Math.max(0, st.d.secs - st.t).toFixed(0)} s` : '');
    } else {
      u.arrow.style.display = 'none';
      u.dist.textContent = run.spill > 0 ? `Coffee ${(100 - run.spill).toFixed(0)}%` : '';
    }
  },
});
})();
