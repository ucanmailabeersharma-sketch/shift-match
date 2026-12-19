# How Shift Match works

Plain-words notes, so Abeer can explain every part to a judge. Built 2026-12-15, inside the Syntax Hacks window.

## The whole idea in four sentences

1. The page asks a **store** for an event and says "tell me every time it changes."
2. The store hands over the data, and the page draws it.
3. When someone signs up, the page doesn't change the sheet itself. It asks the store to save the name.
4. The store saves it and tells every open page, which all draw again.

So the page that made the change and the page that didn't both update the same way. That's why live updates don't need special code.

## What each file does

| File | Job |
| --- | --- |
| `logic.js` | The rules: counting spots, checking names, sorting times. Touches nothing else |
| `views.js` | Turns data into HTML text |
| `app.js` | Reads clicks and forms, asks the store, draws the result |
| `store-local.js` | Saves in this browser |
| `store-firebase.js` | Saves in Firestore (not tested for real yet) |
| `firestore.rules` | What the database allows (not tested for real yet) |
| `demo.js` | The made-up demo event |
| `main.js` | Starts everything with the real browser parts |

## Two stores, one set of functions

Both stores have `subscribe`, `createEvent`, `addShift`, `claimSlot` and `releaseSlot`. Programmers call this an **interface**. It's like a wall outlet: a lamp works in any outlet with the right shape, and doesn't care which power plant is behind it.

That's how the app could be built and tested before the Firebase project existed. Turning on Firebase changes which store gets plugged in, not the page.

## How two tabs stay in sync

`localStorage` is a small box of text that all tabs of one site in one browser share. But a tab isn't told right away what the others do, so after saving, `store-local.js` sends the event's id on a **BroadcastChannel**, which is like a walkie-talkie between tabs. The others hear it and read the box again.

It also listens for the browser's own `storage` event. The walkie-talkie can be so fast that the new text isn't readable in the other tab yet. The `storage` event comes once it is.

## How it counts coverage

For each shift, open spots = spots minus names, but never below 0. Then it adds up the open spots.

Why not just do "all spots minus all names"? Say shift A has 1 spot and somehow 2 names, and shift B has 1 spot and 0 names. All spots minus all names is 2 - 2 = 0, which says everything is covered. But B is empty. Counting each shift first gives the right answer: 1 open.

## How it matches people to shifts

`matchShifts()` in `logic.js` starts with every shift and keeps filtering:

1. Keep shifts that fit completely inside your free time.
2. Drop the full ones, and the ones you're already on.
3. Drop the ones that overlap a shift you already have.
4. Put the shift with the most open spots first. If two are tied, the earlier one goes first.

Why most open spots first? The club's problem is the emptiest shift, so that's where one more person helps most. It counts spots, not percentages: a shift needing 4 of 5 people comes before one needing 1 of 1.

The clash check is the same overlap test used in a different place. When you sign up, the store looks at your other shifts and refuses one that overlaps. Before this, one person could sign up for three shifts at the same time, and the sheet said "covered" when it wasn't.

## Who can change what

Every event saves the id of whoever made it. Before editing a shift, deleting it or removing a name, the store compares that id with yours. Hiding the buttons from members is only for tidiness. The check in the store is what stops them, and in shared mode `firestore.rules` checks again on Google's side.

## How it stops two people taking the last spot

In shared mode, two phones could both see "1 open" and both tap Sign up.

`store-firebase.js` uses a **transaction**: read the shift, check it, and write the name as one step. If somebody else changed the shift in between, Firestore runs the step again with the new data. The second person then sees that it just filled up.

But anyone can change the JavaScript in their own browser, so a check there isn't enough. `firestore.rules` runs on Google's side and checks again. That works because all the names for a shift are stored **inside that shift**:

    claims: { person1: { name: "Maya" }, person2: { name: "Theo" } }

The rule can compare `claims.size()` with `slots`. If each name were its own document, a rule would have no way to count them.

The label on each entry is the person's id, and a map can only have each label once. So one person can't be on the same shift twice.

## Who are you, without an account?

Local mode makes a random id and keeps it in the browser. Two tabs in one browser are the same person. Shared mode uses Firebase's anonymous sign-in, which does the same job, but Google's server checks it. Organizers sign in with Google, so the rules know who owns the event.

## Why typed text can't break the page

`views.js` builds HTML out of text people typed. If someone named an event `<script>...</script>`, the browser could run it. That attack is called **XSS** (cross-site scripting). The `esc()` function turns `<` into `&lt;`, which the browser shows as a plain `<` and never runs. A test posts an event with that kind of name to check.

## Why the link has a #

Everything after `#` in a link stays in the browser and isn't sent to the server. GitHub Pages can only serve files, so it couldn't make a page for each event. With `#/event/ID`, there's one page, and the JavaScript reads the id and shows the right sheet.

## Accessibility

- Drawing the sheet again removes the button you were on, which would throw a keyboard user back to the top. `draw()` in `app.js` remembers the button's id and puts focus back.
- The message bar is a live region: a screen reader reads "Maya signed up for Welcome table" by itself.
- Gold is never the only sign that a spot is open. The row also says "needs 3 more" in words.
- The ink effect on new names is off for people who ask their device for less motion.

## Questions a judge might ask

**Is it really live?** Between tabs in one browser, yes, and you can try it in the demo. Between phones it needs the Firebase project. Check README.md for whether that's on and tested yet.

**Why not a Google Form or a spreadsheet?** A form doesn't show people which spots are left. A spreadsheet does, but anyone who can edit it can erase someone else's name, and nothing stops a fifth name on a four-person shift.

**Can someone cheat?** They can type a fake name, or sign up twice from two browsers, because members don't have accounts. That was a choice: no accounts means fewer steps and less personal data to keep. The organizer can take off a fake name.

**What does "Match" mean?** You say when you're free, and it offers the open shift that needs people most and doesn't clash with yours.

**How do you know it works?** `node --test` runs 128 checks. Claude also put five bugs in a copy on purpose, such as no escaping and no "full" check, and the tests caught all five. It did the same with eight bugs in the second round.

## Try it yourself: write overlaps()

This is the small piece of math behind the clash check. Write your own before you look at the one in `logic.js`.

Make a file called `my-overlaps.js` somewhere outside this project, and paste this in:

```js
// Return true if the two shifts share any time.
// Times are text like "09:30". You can compare them with < and >, because they're
// always 5 characters long.
function overlaps(a, b) {
  // your code here
}

const welcome = { start: "09:30", end: "12:30" };
const early = { start: "10:00", end: "11:15" };
const late = { start: "11:15", end: "12:30" };

console.log(overlaps(welcome, early) === true);  // early is inside welcome
console.log(overlaps(early, welcome) === true);  // the order shouldn't matter
console.log(overlaps(welcome, late) === true);
console.log(overlaps(early, late) === false);    // back to back
console.log(overlaps(late, early) === false);
```

Run it with `node my-overlaps.js`. You're done when it prints `true` five times.

Hint: it's easier to ask the opposite question first. When do two shifts **not** overlap? Draw them as two bars on a timeline. There are only two ways they can miss each other.

When it works, compare it with `logic.js`. If you swap yours in and `node --test` still passes, that part is your code, and you can say so in AI-USE.md.

## What was built when

| Date | What |
| --- | --- |
| 2026-12-14 | SPEC.md and setup files. No code |
| 2026-12-15 | Tests for the rules, then the rules. Both stores, the page, the demo, draft Firestore rules, the other tests. From the Nice list: arranging by team, and copying the "still needed" text |
| 2026-12-15, round 2 | After a mock judging: organizer fixes, matching, the clash check, closed events, the shared demo code (off), a new demo event |
| 2026-12-19 | New design: the day line and a large thin serif. The home page became one painting you travel through, with strings, and the sheet got a strip of the same painting |

## The day line (2026-12-19)

The thin lines down the sheet are the hours of the day, so you can see when a shift is without reading the times.

1. `dayRange(shifts)` finds the whole hours that hold every shift. Shifts from 9:00 to 1:15 give a line from 9 AM to 2 PM, which is 300 minutes.
2. `placeInDay(start, end, range)` turns times into percentages. A shift from 10:00 to 11:15 starts 60 minutes in, and 60 / 300 = 20%, so `left: 20%`. It lasts 75 minutes, and 75 / 300 = 25%, so `width: 25%`.
3. CSS does the rest. Percentages mean the same row fits a phone and a laptop.

The same function places the shaded "when you're free" block. If your free time starts before 9 AM, the part off the line is cut off instead of sticking out.

The look is in the spirit of pear.no, which Abeer picked. None of its art, words, logo or fonts are used.

## The painting that moves (2026-12-19)

The home page is one painting that fills the screen. Three files run it: `stage.js` decides where to look, `painting.js` brings the painting to life, and `threads.js` moves the strings the words hang on.

### Where to look

1. **The trick is `position: sticky`.** The section is 36 screens tall, but the painting sticks to the window while you scroll past it. So scrolling moves nothing on its own. It only changes a number.
2. **That number is `progress`**, from 0 to 16, one for each of the 17 places the camera stops. At 4 it is on the people cutting wheat. At 7.5 it is following the pear down.
3. **`shotAt` picks the place and the zoom** by mixing the two nearest scenes. `ease` makes it hold still, move, and slow down, instead of sliding at one speed.
4. **`placePainting` turns that into pixels.** It also stops the camera at the painting's edges, so you never see past them.
5. **The camera glides.** Each frame it moves part of the way to where the scroll bar is, so it feels heavy and smooth instead of jerky.

### How the words hang on strings

Scroll fast and the strings bow, and the words go with them. That's a **spring**, the same math as a mass on a real one:

1. Each string remembers two numbers: how far it is bent, and how fast it is moving.
2. Every frame, scrolling pulls on it. The further it is bent, the harder it pulls itself back. A little friction slows it down, so it swings and then settles.
3. `bend(place)` says how far the string is from straight at one spot. It is zero at the ends and most in the middle, like a guitar string.
4. Every word asks the string next to it how far to move. Words further away ask about a moment earlier, so the movement travels along the line like a wave along a rope.

The loose string runs from the words to the thing they talk about: the man's jug, the church tower, the pear. It stops at a ring, so it never covers it. Each paper tag hangs from it at a spot in the painting picked by hand (`tag` in `STOPS`), where there is only straw, wheat, leaves or sky.

Some screen readers would stop at every cut-out word. So each sentence is on the page twice: once whole, for them, and once in pieces, for the eyes.

### How words move under the mouse

`hover.js` uses the same spring as the strings. Each word has two: one for sideways, one for up and down.

1. When the mouse crosses a word, the word gets a push in the direction the mouse is going.
2. Its neighbors get part of it: half for the next word, about a fifth for the one after. `REACH` in the file is that list.
3. The springs pull everything back. Once nothing moves, the code stops running, so it costs nothing while you read.

### How the sliding selector works

Light, Dark and Match my device look like one slider, but underneath they are three radio buttons. That way the keyboard and screen readers already know what to do, and `slider.js` only has to move the glass thumb.

1. It measures where each choice sits and how wide it is.
2. Place 0 is the first choice, 1 the second, and 0.5 is halfway. `thumbAt` turns a place into pixels by mixing the two nearest choices, so the thumb gets wider on its way to a longer word.
3. A spring pulls the thumb to the choice you picked. While you drag, it pulls to your finger instead, and when you let go, to the nearest choice.

When the theme or the page changes, the browser takes a picture of the old page and fades it into the new one. That's called a **view transition**. Browsers that don't have it just switch.

### How the glass works

The "Post an event" pages put a see-through panel over the painting. The fields, selectors and pop-up windows are glass too. `backdrop-filter: blur(20px)` blurs whatever is behind it, and a half-dark tint keeps the words readable. The light spot follows the mouse because `hover.js` writes the mouse's place into `--x` and `--y`, and the CSS gradient is drawn there. A test works out the worst case, pale wheat behind pale words or a dark tree behind dark ones, and checks that the words still stand out.

### How the painting ends up inside itself

At the last stop the painting shrinks until all of it fits on the screen. So what goes around it? The painting again, zoomed in and darker, with a gold frame drawn in between.

The shader does it with one question per pixel: is this spot inside the small painting, on the frame, or outside? Inside shows the small one. On the frame it mixes golds, lighter on the edge that faces the light. Outside shows the big dark one.

### How the people move

Nobody is cut out of the painting, because that would leave holes behind them.

- The graphics chip draws every pixel about 60 times a second by asking: "which spot of the painting belongs here?" That small program is called a **shader**.
- For the man with the scythe, the answer is turned a little around his feet. The turn is strongest in his middle and fades to nothing at the edge of an oval, so he bends and the wheat around him stays put.
- The turn follows `sin(time)`, which goes smoothly back and forth. Everyone has their own speed and starting point, so they don't move in step.
- The sleeper grows and shrinks 5% instead of turning. That looks like breathing.
- Wind is the same idea: waves slide across the wheat, and a band of light moves with them.

`FIGURES` in `painting.js` lists everyone who moves. Change a `turn` or an `every` and reload to see what it does.

### Who can't or shouldn't see it move

- Some people get dizzy from movement and set their device to show less. `stage.js` asks `prefers-reduced-motion` first, and shows a normal picture with text.
- If a device has no WebGL (the way a web page talks to the graphics chip), the still painting moves with the scroll, but the people don't.
